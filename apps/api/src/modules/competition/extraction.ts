import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import { matchRow, uuidv7, type MatchCandidate, type MatchConfig, type SheetRow } from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';

type ExtractedRow = s.ExtractedRow;
import { ExtractionError, type SheetExtractor } from '../../adapters/sheet-extractor';
import type { FileStorage } from '../../adapters/storage';
import { NotFoundError, RuleViolationError, ValidationError } from '../../lib/errors';
import { storeUpload, type Upload } from '../../lib/files';
import type { AuditService } from '../../plugins/audit';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';
import type { CompetitionResults } from './results';

const j = s.extractionJobs;
type Job = typeof j.$inferSelect;

export interface SheetUpload extends Upload {
  eventId?: string | null;
  ageCategory?: string | null;
}

export interface RowReview {
  status: ExtractedRow['status'];
  athleteId?: string | null;
  eventId?: string | null;
  performance?: number | null;
  rank?: number | null;
  medal?: 'gold' | 'silver' | 'bronze' | null;
}

/** Lower-case letters and digits only (Devanagari kept), for comparing event names. */
const norm = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/**
 * AI-assisted result extraction (FR-CMP-04): a sheet is read into rows, each row gets a suggested athlete,
 * and a reviewer confirms, corrects or rejects every row. Results are created only when the reviewer
 * completes the job, never at upload.
 */
export class ResultExtraction {
  constructor(
    private readonly db: DbOrTx,
    private readonly policy: PolicyService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
    private readonly storage: FileStorage,
    private readonly extractor: SheetExtractor,
    private readonly results: CompetitionResults,
  ) {}

  async upload(user: AuthUser, competitionId: string, up: SheetUpload) {
    await this.policy.require(user, 'competitions.manage');
    const comp = await this.competition(competitionId);
    const events = await this.events(comp.sportId);
    if (up.eventId && !events.some((e) => e.id === up.eventId))
      throw new ValidationError('This event is not part of the competition’s sport', [
        { path: 'eventId', message: 'Choose an event of the competition’s sport' },
      ]);
    const { id: fileId, bytes } = await storeUpload(this.storage, user.userId, 'result_sheet', up, this.db);
    let rows: ExtractedRow[] = [];
    let error: string | null = null;
    try {
      const read = await this.extractor.extract({ fileName: up.fileName, mimeType: up.mimeType, bytes });
      rows = await this.prepare(user, read, comp.sportId, events, up);
    } catch (err) {
      if (!(err instanceof ExtractionError)) throw err;
      error = err.message;
    }
    const [job] = await this.db
      .insert(j)
      .values({
        competitionId,
        fileId,
        fileName: up.fileName,
        status: error ? 'failed' : 'reviewing',
        extractor: this.extractor.name,
        rows,
        error,
        createdBy: user.userId,
      })
      .returning();
    return this.view(job!, events);
  }

  async list(user: AuthUser, competitionId: string) {
    await this.policy.require(user, 'competitions.manage');
    return this.db
      .select({
        id: j.id,
        fileName: j.fileName,
        status: j.status,
        extractor: j.extractor,
        error: j.error,
        createdAt: j.createdAt,
        completedAt: j.completedAt,
      })
      .from(j)
      .where(and(eq(j.competitionId, competitionId), eq(j.createdBy, user.userId)))
      .orderBy(desc(j.createdAt));
  }

  async get(user: AuthUser, id: string) {
    const job = await this.job(user, id);
    const comp = await this.competition(job.competitionId);
    return this.view(job, await this.events(comp.sportId));
  }

  async review(user: AuthUser, id: string, rowNo: number, rv: RowReview) {
    const job = await this.job(user, id);
    if (job.status !== 'reviewing')
      throw new RuleViolationError('not_reviewing', 'This sheet is no longer being reviewed');
    const rows = job.rows.map((x) => ({ ...x }));
    const row = rows.find((x) => x.rowNo === rowNo);
    if (!row) throw new NotFoundError('Row');
    const corrected = { ...(row.corrected ?? {}) };
    for (const key of ['athleteId', 'eventId', 'performance', 'rank', 'medal'] as const)
      if (rv[key] !== undefined) corrected[key] = rv[key];
    if (rv.status === 'confirmed') {
      const athleteId = (corrected.athleteId as string | null | undefined) ?? row.match?.athleteId;
      const eventId = corrected.eventId as string | null | undefined;
      if (!athleteId || !eventId)
        throw new ValidationError('Choose the athlete and the event before confirming', [
          ...(athleteId ? [] : [{ path: 'athleteId', message: 'Required' }]),
          ...(eventId ? [] : [{ path: 'eventId', message: 'Required' }]),
        ]);
      await this.policy.assertAthlete(user, 'competitions.manage', athleteId);
      corrected.athleteId = athleteId;
    }
    row.corrected = corrected;
    row.status = rv.status;
    const [saved] = await this.db
      .update(j)
      .set({ rows, updatedAt: new Date() })
      .where(eq(j.id, id))
      .returning();
    const comp = await this.competition(job.competitionId);
    return this.view(saved!, await this.events(comp.sportId));
  }

  /** Creates a result for every confirmed row, in one transaction. Every row must be decided first. */
  async complete(user: AuthUser, id: string) {
    const job = await this.job(user, id);
    if (job.status !== 'reviewing')
      throw new RuleViolationError('not_reviewing', 'This sheet is no longer being reviewed');
    const pending = job.rows.filter((x) => x.status === 'pending').length;
    if (pending)
      throw new RuleViolationError('rows_pending', `Confirm or reject the ${pending} remaining row(s) first`);
    const confirmed = job.rows.filter((x) => x.status === 'confirmed');
    const seen = new Set<string>();
    for (const x of confirmed) {
      const key = `${String(x.corrected?.athleteId)}|${String(x.corrected?.eventId)}`;
      if (seen.has(key))
        throw new RuleViolationError(
          'duplicate_athlete',
          `Row ${x.rowNo}: this athlete is confirmed twice for the same event`,
        );
      seen.add(key);
    }
    return this.db.transaction(async (tx) => {
      const ids: string[] = [];
      for (const x of confirmed) {
        const c = x.corrected ?? {};
        const { row } = await this.results
          .record(
            {
              id: uuidv7(),
              competitionId: job.competitionId,
              athleteId: c.athleteId as string,
              eventId: c.eventId as string,
              ageCategory: (c.ageCategory as string | null | undefined) ?? null,
              round: 'final',
              performance: (c.performance as number | null | undefined) ?? x.performance ?? null,
              rank: (c.rank as number | null | undefined) ?? x.rank ?? null,
              medal: ((c.medal as string | null | undefined) ?? x.medal ?? null) as
                'gold' | 'silver' | 'bronze' | null,
            },
            { user, tx },
            'extraction',
          )
          .catch((err: unknown) => {
            throw err instanceof RuleViolationError
              ? new RuleViolationError(err.code, `Row ${x.rowNo}: ${err.message}`)
              : err;
          });
        ids.push(row.id);
      }
      await tx
        .update(j)
        .set({
          status: 'completed',
          completedBy: user.userId,
          completedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(j.id, id));
      await this.audit.append(
        {
          actorUserId: user.userId,
          actorRole: user.role,
          action: 'extraction.complete',
          objectType: 'extraction_job',
          objectId: id,
          details: { created: ids.length, rejected: job.rows.length - confirmed.length },
        },
        tx,
      );
      return { created: ids.length, ids };
    });
  }

  /** Adds the suggested athlete and event to each row; the reviewer sees them, nothing is saved as a result. */
  private async prepare(
    user: AuthUser,
    read: SheetRow[],
    sportId: string,
    events: { id: string; code: string; name: string; nameHi: string }[],
    up: SheetUpload,
  ): Promise<ExtractedRow[]> {
    const cfg = await this.config.get<MatchConfig>('competitions.matching');
    const scope = await this.policy.athleteFilter(user, 'competitions.manage');
    const a = s.athletes;
    const all = await this.db
      .select({
        id: a.id,
        humanId: a.humanId,
        nameEn: a.nameEn,
        nameHi: a.nameHi,
        dateOfBirth: a.dateOfBirth,
        sportId: a.primarySportId,
        institutionName: s.institutions.name,
      })
      .from(a)
      .leftJoin(s.institutions, eq(s.institutions.id, a.primaryInstitutionId))
      .where(and(scope, isNull(a.deletedAt), eq(a.status, 'active')));
    const sameSport = all.filter((x) => x.sportId === sportId);
    const candidates: MatchCandidate[] = sameSport.length ? sameSport : all;
    const eventFor = (text: string | null) => {
      if (up.eventId) return up.eventId;
      if (!text) return events.length === 1 ? events[0]!.id : null;
      const t = norm(text);
      return events.find((e) => [e.code, e.name, e.nameHi].some((n) => norm(n) === t))?.id ?? null;
    };
    return read.map((x) => ({
      ...x,
      match: matchRow(x, candidates, cfg),
      status: 'pending' as const,
      corrected: { eventId: eventFor(x.event), ageCategory: up.ageCategory ?? null },
    }));
  }

  private view(job: Job, events: { id: string; code: string; name: string; nameHi: string; unit: string }[]) {
    return { ...job, events };
  }

  private async job(user: AuthUser, id: string) {
    await this.policy.require(user, 'competitions.manage');
    const [job] = await this.db
      .select()
      .from(j)
      .where(and(eq(j.id, id), eq(j.createdBy, user.userId)));
    if (!job) throw new NotFoundError('Extraction');
    return job;
  }

  private async competition(id: string) {
    const [comp] = await this.db.select().from(s.competitions).where(eq(s.competitions.id, id));
    if (!comp || comp.deletedAt) throw new NotFoundError('Competition');
    if (comp.status !== 'approved')
      throw new RuleViolationError(
        'competition_not_approved',
        'Results can be entered once the competition is approved',
      );
    return comp;
  }

  private events(sportId: string) {
    const e = s.sportEvents;
    return this.db
      .select({ id: e.id, code: e.code, name: e.name, nameHi: e.nameHi, unit: e.unit })
      .from(e)
      .where(inArray(e.sportId, [sportId]))
      .orderBy(asc(e.name));
  }
}
