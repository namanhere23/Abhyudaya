import { and, asc, desc, eq, gte, inArray, isNull, ne, sql } from 'drizzle-orm';
import {
  addDays,
  isoDate,
  istToday,
  percentileInGroup,
  type CompetitionResultPayload,
  type Normalised,
} from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';
import type { FileStorage } from '../../adapters/storage';
import { AppError, ForbiddenError, NotFoundError, RuleViolationError } from '../../lib/errors';
import { readStoredFile, storeUpload, type Upload } from '../../lib/files';
import type { AuditService } from '../../plugins/audit';
import type { ConfigService } from '../config/service';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { CaptureGate } from '../registry/consent';
import type { WriteContext, WriteOutcome } from '../training/service';

const r = s.competitionResults;
export type CompetitionResultRow = typeof r.$inferSelect;
type Verification = CompetitionResultRow['verification'];

interface NormalisationSettings {
  windowDays: number;
  minGroup: number;
}

/**
 * Competition results (FR-CMP-02, 03, 05): entered one at a time, in a grid, offline through sync, or from
 * a confirmed sheet extraction. Results are append-only: a correction is a new row that supersedes the
 * old one. Each result carries a cross-event percentile within its event, age category and sex.
 */
export class CompetitionResults {
  constructor(
    private readonly db: DbOrTx,
    private readonly policy: PolicyService,
    private readonly audit: AuditService,
    private readonly consent: CaptureGate,
    private readonly config: ConfigService,
    private readonly storage: FileStorage,
  ) {}

  async record(
    p: CompetitionResultPayload,
    ctx: WriteContext,
    source: CompetitionResultRow['source'] = 'manual',
  ): Promise<WriteOutcome<CompetitionResultRow>> {
    const { user, tx } = ctx;
    const [existing] = await tx.select().from(r).where(eq(r.id, p.id));
    if (existing) {
      if (existing.athleteId !== p.athleteId || existing.competitionId !== p.competitionId)
        throw new RuleViolationError('id_reused', 'This record id already belongs to another result');
      return { row: existing, created: false }; // a replay of the same write
    }
    await this.policy.assertAthlete(user, 'competitions.manage', p.athleteId, tx);
    await this.consent.gate(p.athleteId, 'competition_result', tx);
    const [comp] = await tx.select().from(s.competitions).where(eq(s.competitions.id, p.competitionId));
    if (!comp || comp.deletedAt) throw new NotFoundError('Competition');
    if (comp.status !== 'approved')
      throw new RuleViolationError(
        'competition_not_approved',
        'Results can be entered once the competition is approved',
      );
    const [event] = await tx.select().from(s.sportEvents).where(eq(s.sportEvents.id, p.eventId));
    if (!event) throw new NotFoundError('Event');
    if (event.sportId !== comp.sportId)
      throw new RuleViolationError(
        'event_not_in_sport',
        'This event is not part of the competition’s sport',
        [{ path: 'eventId', message: 'Choose an event of the competition’s sport' }],
      );
    if (p.ageCategory && comp.ageCategories.length && !comp.ageCategories.includes(p.ageCategory))
      throw new RuleViolationError(
        'age_category',
        `Age categories at this competition: ${comp.ageCategories.join(', ')}`,
        [{ path: 'ageCategory', message: 'Not an age category of this competition' }],
      );
    if (p.supersedesId) {
      const [old] = await tx.select().from(r).where(eq(r.id, p.supersedesId));
      if (!old || old.athleteId !== p.athleteId || old.competitionId !== p.competitionId)
        throw new NotFoundError('Result being corrected');
      if (old.superseded)
        throw new RuleViolationError('already_corrected', 'This result has already been corrected');
      await tx.update(r).set({ superseded: 1, updatedAt: new Date() }).where(eq(r.id, old.id));
    }
    const [row] = await tx
      .insert(r)
      .values({
        id: p.id,
        competitionId: p.competitionId,
        athleteId: p.athleteId,
        eventId: p.eventId,
        ageCategory: p.ageCategory ?? null,
        round: p.round,
        performance: p.performance ?? null,
        unit: event.unit,
        rank: p.rank ?? null,
        medal: p.medal ?? null,
        fieldSize: p.fieldSize ?? null,
        wind: p.wind ?? null,
        source,
        enteredBy: user.userId,
        supersedesId: p.supersedesId ?? null,
      })
      .returning();
    await this.normalise(p.eventId, p.ageCategory ?? null, p.athleteId, tx);
    const [fresh] = await tx.select().from(r).where(eq(r.id, p.id));
    return { row: fresh ?? row!, created: true };
  }

  /** A grid of results in one transaction: all are kept or none, and a failure names its row. */
  async recordBatch(user: AuthUser, items: CompetitionResultPayload[], tx: DbOrTx) {
    const ids: string[] = [];
    for (const [i, p] of items.entries()) {
      try {
        const { row } = await this.record(p, { user, tx });
        ids.push(row.id);
      } catch (err) {
        throw rowError(err, i);
      }
    }
    return { created: ids.length, ids };
  }

  /** Results of one competition, limited to athletes the user may see. */
  async forCompetition(user: AuthUser, competitionId: string) {
    const scope = await this.policy.athleteFilter(user, 'competitions.view');
    const weights = await this.weights();
    const rows = await this.rows(and(eq(r.competitionId, competitionId), scope)!).orderBy(
      asc(s.sportEvents.name),
      asc(r.ageCategory),
      sql`${r.rank} asc nulls last`,
    );
    return rows.map((x) => ({ ...x, weight: weights[x.verification] ?? 0 }));
  }

  /** One athlete's competition record, newest first. */
  async forAthlete(user: AuthUser, athleteId: string) {
    await this.policy.assertAthlete(user, 'competitions.view', athleteId);
    const weights = await this.weights();
    const rows = await this.rows(eq(r.athleteId, athleteId)).orderBy(desc(s.competitions.startOn));
    return rows.map((x) => ({ ...x, weight: weights[x.verification] ?? 0 }));
  }

  /** Unverified results waiting for a decision within the user's verification scope, oldest first. */
  async queue(user: AuthUser) {
    const scope = await this.policy.athleteFilter(user, 'results.verify');
    const stateLevels = await this.config.get<string[]>('competitions.state_verified_levels');
    const rule = await this.policy.ruleFor(user.role, 'results.verify');
    const levelOk =
      rule === 'state'
        ? sql`true`
        : sql`${s.competitions.level} not in ${stateLevels.length ? stateLevels : ['']}`;
    const weights = await this.weights();
    const rows = await this.rows(
      and(scope, inArray(r.verification, ['unverified', 'evidence_attached']), levelOk)!,
    )
      .orderBy(asc(s.competitions.startOn), asc(r.createdAt))
      .limit(300);
    return rows.map((x) => ({ ...x, weight: weights[x.verification] ?? 0 }));
  }

  async verify(
    user: AuthUser,
    ids: string[],
    decision: 'verified' | 'rejected',
    note: string | null,
    tx: DbOrTx,
  ) {
    const stateLevels = await this.config.get<string[]>('competitions.state_verified_levels', tx);
    const rule = await this.policy.ruleFor(user.role, 'results.verify', tx);
    const outcome: { id: string; status: 'done' | 'skipped'; reason?: string }[] = [];
    const groups = new Map<string, { eventId: string; ageCategory: string | null; athleteId: string }>();
    for (const id of ids) {
      const [row] = await tx
        .select({ res: r, level: s.competitions.level })
        .from(r)
        .innerJoin(s.competitions, eq(s.competitions.id, r.competitionId))
        .where(eq(r.id, id));
      if (!row) {
        outcome.push({ id, status: 'skipped', reason: 'not_found' });
        continue;
      }
      try {
        await this.policy.assertAthlete(user, 'results.verify', row.res.athleteId, tx);
      } catch {
        outcome.push({ id, status: 'skipped', reason: 'not_found' });
        continue;
      }
      if (stateLevels.includes(row.level) && rule !== 'state') {
        outcome.push({ id, status: 'skipped', reason: 'state_verifier_required' });
        continue;
      }
      if (row.res.superseded || row.res.verification === 'verified' || row.res.verification === 'rejected') {
        outcome.push({ id, status: 'skipped', reason: 'already_decided' });
        continue;
      }
      await tx
        .update(r)
        .set({
          verification: decision,
          verifiedBy: user.userId,
          verifiedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(r.id, id));
      await this.log(user, `competition_result.${decision}`, id, { note }, tx);
      groups.set(`${row.res.eventId}|${row.res.ageCategory}|${row.res.athleteId}`, row.res);
      outcome.push({ id, status: 'done' });
    }
    // Rejected results leave their comparison groups; renormalise each touched group once.
    if (decision === 'rejected')
      for (const g of groups.values()) await this.normalise(g.eventId, g.ageCategory, g.athleteId, tx);
    if (ids.length === 1 && outcome[0]!.status === 'skipped') {
      const reason = outcome[0]!.reason;
      if (reason === 'not_found') throw new NotFoundError('Result');
      if (reason === 'state_verifier_required')
        throw new ForbiddenError('State and higher competitions are verified by the Directorate');
      throw new RuleViolationError(
        'already_decided',
        'This result has already been verified, rejected or corrected',
      );
    }
    return { results: outcome, verified: outcome.filter((o) => o.status === 'done').length };
  }

  async attachEvidence(user: AuthUser, id: string, upload: Upload, tx: DbOrTx) {
    const [row] = await tx.select().from(r).where(eq(r.id, id));
    if (!row) throw new NotFoundError('Result');
    await this.policy.assertAthlete(user, 'competitions.manage', row.athleteId, tx);
    if (row.verification === 'verified' || row.verification === 'rejected')
      throw new RuleViolationError('already_decided', 'This result has already been verified or rejected');
    const { id: fileId } = await storeUpload(this.storage, user.userId, 'competition_evidence', upload, tx);
    await tx
      .update(r)
      .set({ evidenceFileId: fileId, verification: 'evidence_attached', updatedAt: new Date() })
      .where(eq(r.id, id));
    await this.log(user, 'competition_result.evidence', id, { fileId, fileName: upload.fileName }, tx);
    return { fileId };
  }

  async evidence(user: AuthUser, id: string) {
    const [row] = await this.db.select().from(r).where(eq(r.id, id));
    if (!row?.evidenceFileId) throw new NotFoundError('Evidence');
    await this.policy.assertAthlete(user, 'competitions.view', row.athleteId);
    return readStoredFile(this.storage, row.evidenceFileId, this.db);
  }

  /**
   * Recomputes the percentile of every live result in one comparison group: the same event and age
   * category, athletes of the same sex, competitions within the configured window. Only rows whose value
   * changes are written.
   */
  async normalise(eventId: string, ageCategory: string | null, athleteId: string, tx: DbOrTx) {
    const st = await this.config.get<NormalisationSettings>('competitions.normalisation', tx);
    const table = await this.config.get<{ version: string | null }>('competitions.scoring_table', tx);
    const [who] = await tx
      .select({ sex: s.athletes.sex })
      .from(s.athletes)
      .where(eq(s.athletes.id, athleteId));
    const [event] = await tx.select().from(s.sportEvents).where(eq(s.sportEvents.id, eventId));
    if (!who || !event) return;
    const since = isoDate(addDays(istToday(), -st.windowDays));
    const group = await tx
      .select({ id: r.id, performance: r.performance, normalised: r.normalised })
      .from(r)
      .innerJoin(s.athletes, eq(s.athletes.id, r.athleteId))
      .innerJoin(s.competitions, eq(s.competitions.id, r.competitionId))
      .where(
        and(
          eq(r.eventId, eventId),
          ageCategory === null ? isNull(r.ageCategory) : eq(r.ageCategory, ageCategory),
          eq(s.athletes.sex, who.sex),
          eq(r.superseded, 0),
          ne(r.verification, 'rejected'),
          isNull(r.deletedAt),
          gte(s.competitions.startOn, since),
          sql`${r.performance} is not null`,
        ),
      );
    const values = group.map((g) => g.performance!);
    for (const g of group) {
      const next: Normalised = {
        method: 'percentile_in_category',
        groupSize: values.length,
        percentile:
          values.length >= st.minGroup ? percentileInGroup(values, g.performance!, event.direction) : null,
        tableVersion: table.version,
        points: null, // a licensed scoring table plugs in here [C]
      };
      if (JSON.stringify(g.normalised) !== JSON.stringify(next))
        await tx.update(r).set({ normalised: next }).where(eq(r.id, g.id));
    }
  }

  private weights() {
    return this.config.get<Record<Verification, number>>('competitions.verification_weights');
  }

  private rows(where: ReturnType<typeof and>) {
    return this.db
      .select({
        id: r.id,
        competitionId: r.competitionId,
        competitionName: s.competitions.name,
        competitionNameHi: s.competitions.nameHi,
        level: s.competitions.level,
        startOn: s.competitions.startOn,
        athleteId: r.athleteId,
        humanId: s.athletes.humanId,
        nameEn: s.athletes.nameEn,
        nameHi: s.athletes.nameHi,
        sex: s.athletes.sex,
        eventId: r.eventId,
        eventCode: s.sportEvents.code,
        eventName: s.sportEvents.name,
        eventNameHi: s.sportEvents.nameHi,
        ageCategory: r.ageCategory,
        round: r.round,
        performance: r.performance,
        unit: r.unit,
        rank: r.rank,
        medal: r.medal,
        fieldSize: r.fieldSize,
        verification: r.verification,
        hasEvidence: sql<boolean>`${r.evidenceFileId} is not null`,
        normalised: r.normalised,
        source: r.source,
        superseded: r.superseded,
        supersedesId: r.supersedesId,
        version: r.version,
      })
      .from(r)
      .innerJoin(s.competitions, eq(s.competitions.id, r.competitionId))
      .innerJoin(s.athletes, eq(s.athletes.id, r.athleteId))
      .innerJoin(s.sportEvents, eq(s.sportEvents.id, r.eventId))
      .where(and(where, isNull(r.deletedAt), eq(r.superseded, 0)));
  }

  private log(
    user: AuthUser,
    action: string,
    objectId: string,
    details: Record<string, unknown>,
    tx: DbOrTx,
  ) {
    return this.audit.append(
      {
        actorUserId: user.userId,
        actorRole: user.role,
        action,
        objectType: 'competition_result',
        objectId,
        details,
      },
      tx,
    );
  }
}

/** The same error, naming the grid row it came from. */
function rowError(err: unknown, i: number): unknown {
  if (!(err instanceof AppError)) return err;
  const detail = `Row ${i + 1}: ${err.detail ?? err.title}`;
  const errors = err.errors?.map((e) => ({ ...e, path: `results.${i}.${e.path}` }));
  if (err instanceof RuleViolationError) return new RuleViolationError(err.code, detail, errors);
  return new AppError(err.status, err.slug, err.title, detail, errors, err.headers);
}
