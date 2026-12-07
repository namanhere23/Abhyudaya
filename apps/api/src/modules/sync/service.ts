import { createHash } from 'node:crypto';
import { and, asc, eq, gt, sql } from 'drizzle-orm';
import {
  SYNC_PAYLOAD_SCHEMAS,
  SYNC_WRITE_TABLE,
  type SyncChange,
  type SyncPullResponse,
  type SyncPushRecord,
  type SyncPushResult,
} from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import {
  AppError,
  ConflictError,
  NotFoundError,
  PreconditionFailedError,
  RuleViolationError,
  ValidationError,
} from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { AssessmentService } from '../assessment/service';
import type { ConfigService } from '../config/service';
import type { TrainingService, WriteContext } from '../training/service';
import { BUCKET_SHAPE_VERSION, BUCKETS, type ScopeSets } from './buckets';
import type { CompetitionResults } from '../competition/results';

interface Cursor {
  /** Last server sequence the device has applied. */
  s: number;
  /** Fingerprint of the scope the device's copy was built for. */
  f: string;
}

const encodeCursor = (c: Cursor) => Buffer.from(JSON.stringify(c)).toString('base64url');

function decodeCursor(raw: string | undefined): Cursor | null {
  if (!raw) return null;
  try {
    const c = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as Partial<Cursor>;
    if (Number.isSafeInteger(c.s) && c.s! >= 0 && typeof c.f === 'string') return { s: c.s!, f: c.f };
  } catch {
    /* fall through */
  }
  throw new ValidationError('The sync cursor is not valid. Start a full sync.');
}

/**
 * Offline sync (ADR-0002). Pull hands a device the changed rows of its scope in global sequence order;
 * push applies each record through the owning module's service in its own transaction.
 */
export class SyncService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly training: TrainingService,
    private readonly assessment: AssessmentService,
    private readonly competition: CompetitionResults,
  ) {}

  /* --------------------------------- pull --------------------------------- */

  async scopeSets(user: AuthUser): Promise<ScopeSets> {
    const caps = await this.policy.capabilitiesFor(user.role);
    return {
      athleteWhere: await this.policy.athleteFilter(user, 'athletes.view'),
      squadWhere: await this.policy.squadFilter(user, 'athletes.view'),
      coachWhere: caps['coaches.view'] ? await this.policy.coachFilter(user, 'coaches.view') : null,
    };
  }

  /** Changes when anything that decides the device's row set changes (position, squads, athletes). */
  async fingerprint(user: AuthUser, sets: ScopeSets): Promise<{ value: string; athletes: number }> {
    const res = await this.db.execute(sql`select
      (select count(*)::int from athletes where ${sets.athleteWhere}) as n,
      (select coalesce(md5(string_agg(athletes.id::text, ',' order by athletes.id)), '') from athletes where ${sets.athleteWhere}) as a,
      (select coalesce(md5(string_agg(squads.id::text, ',' order by squads.id)), '') from squads where ${sets.squadWhere}) as q`);
    const row = (res as unknown as { rows: { n: number; a: string; q: string }[] }).rows[0]!;
    const value = createHash('sha256')
      .update(
        [
          BUCKET_SHAPE_VERSION,
          user.positionId,
          user.role,
          user.scopeLevel,
          user.scopeId ?? '',
          row.a,
          row.q,
        ].join('|'),
      )
      .digest('base64url')
      .slice(0, 22);
    return { value, athletes: Number(row.n) };
  }

  async pull(user: AuthUser, rawCursor: string | undefined, limit?: number): Promise<SyncPullResponse> {
    const cursor = decodeCursor(rawCursor);
    const pageSize = Math.min(limit ?? Infinity, await this.config.getNumber('sync.pull_page_size'));
    const maxAthletes = await this.config.getNumber('sync.max_offline_athletes');
    const sets = await this.scopeSets(user);
    const fp = await this.fingerprint(user, sets);
    if (fp.athletes > maxAthletes)
      throw new RuleViolationError(
        'scope_too_large',
        `Your scope has ${fp.athletes} athletes; offline copies are limited to ${maxAthletes}. Use the web console.`,
      );

    const reset = cursor !== null && cursor.f !== fp.value;
    const after = cursor && !reset ? cursor.s : 0;

    const pages = await Promise.all(
      BUCKETS.map(async (b) => {
        const rows = (await this.db
          .select({
            ...b.columns,
            __seq: b.serverSeq,
            __deleted: b.deletedAt,
            ...(b.removed ? { __removed: b.removed } : {}),
          })
          .from(b.table)
          .where(and(gt(b.serverSeq, after), b.where(sets)))
          .orderBy(asc(b.serverSeq))
          .limit(pageSize + 1)) as Record<string, unknown>[];
        return rows.map((r): SyncChange => {
          const { __seq, __deleted, __removed, ...data } = r;
          const gone = __deleted != null || __removed === true;
          return gone
            ? { entity: b.entity, id: data.id as string, seq: Number(__seq), op: 'delete' }
            : { entity: b.entity, id: data.id as string, seq: Number(__seq), op: 'upsert', data };
        });
      }),
    );
    // Taking the globally smallest sequences across tables keeps the cursor gap-free.
    const all = pages.flat().sort((a, b) => a.seq - b.seq);
    const changes = all.slice(0, pageSize);
    const last = changes.at(-1)?.seq ?? after;
    return {
      changes,
      cursor: encodeCursor({ s: last, f: fp.value }),
      hasMore: all.length > pageSize,
      reset,
      serverTime: new Date().toISOString(),
    };
  }

  /* --------------------------------- push --------------------------------- */

  async push(user: AuthUser, batch: SyncPushRecord[], isDemo: boolean): Promise<SyncPushResult[]> {
    const max = await this.config.getNumber('sync.push_batch_max');
    if (batch.length > max) throw new ValidationError(`Send at most ${max} records per push`);
    await this.policy.load(); // warm the grant cache outside the per-record transactions
    const results: SyncPushResult[] = [];
    for (const rec of batch) results.push(await this.pushOne(user, rec, isDemo));
    return results;
  }

  private async pushOne(user: AuthUser, rec: SyncPushRecord, isDemo: boolean): Promise<SyncPushResult> {
    const [receipt] = await this.db
      .select()
      .from(s.syncReceipts)
      .where(eq(s.syncReceipts.clientId, rec.clientId));
    if (receipt) {
      if (receipt.userId !== user.userId)
        return {
          clientId: rec.clientId,
          status: 'rejected',
          code: 'id_reused',
          message: 'This write id was already used',
        };
      return { ...(receipt.response as SyncPushResult), replay: true };
    }

    const parsed = SYNC_PAYLOAD_SCHEMAS[rec.entity].safeParse(rec.payload);
    if (!parsed.success)
      return {
        clientId: rec.clientId,
        status: 'rejected',
        code: 'invalid',
        message: 'Some fields are missing or not valid',
        errors: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      };

    try {
      return await this.db.transaction(async (tx) => {
        const ctx: WriteContext = { user, tx, deviceId: user.deviceId, baseVersion: rec.baseVersion, isDemo };
        const outcome = await this.apply(rec.entity, parsed.data, ctx);
        const result: SyncPushResult = {
          clientId: rec.clientId,
          status: 'accepted',
          version: outcome.version,
        };
        // Only accepted writes get a receipt: a rejected write can be fixed and sent again under the same id.
        await tx.insert(s.syncReceipts).values({
          clientId: rec.clientId,
          userId: user.userId,
          deviceId: user.deviceId,
          entity: rec.entity,
          op: rec.op,
          status: 'accepted',
          response: result,
        });
        return result;
      });
    } catch (err) {
      return this.outcomeForError(rec, parsed.data as { id: string }, err);
    }
  }

  private async apply(entity: SyncPushRecord['entity'], payload: unknown, ctx: WriteContext) {
    switch (entity) {
      case 'training_session': {
        const { row } = await this.training.upsertSession(payload as never, ctx);
        return { version: row.version };
      }
      case 'attendance': {
        const { row } = await this.training.upsertAttendance(payload as never, ctx);
        return { version: row.version };
      }
      case 'result': {
        const { row } = await this.assessment.recordResult(payload as never, ctx);
        return { version: row.version };
      }
      case 'competition_result': {
        const { row } = await this.competition.record(payload as never, ctx);
        return { version: row.version };
      }
    }
  }

  private async outcomeForError(
    rec: SyncPushRecord,
    payload: { id: string },
    err: unknown,
  ): Promise<SyncPushResult> {
    const base = { clientId: rec.clientId };
    if (err instanceof PreconditionFailedError || err instanceof ConflictError) {
      // Master data is server-wins: hand back the server row so the device replaces its copy.
      const server = await this.currentRow(rec.entity, payload.id, this.db);
      return {
        ...base,
        status: 'conflict',
        code: 'version_mismatch',
        message: err.message,
        server,
        version: server?.version as number | undefined,
      };
    }
    if (err instanceof RuleViolationError)
      return { ...base, status: 'rejected', code: err.code, message: err.message, errors: err.errors };
    if (err instanceof ValidationError)
      return { ...base, status: 'rejected', code: 'invalid', message: err.message, errors: err.errors };
    if (err instanceof NotFoundError)
      return { ...base, status: 'rejected', code: 'not_found', message: err.message };
    if (err instanceof AppError && err.status === 403)
      return { ...base, status: 'rejected', code: 'forbidden', message: err.message };
    throw err; // unexpected: fail the request; accepted records already have receipts, so a retry is safe
  }

  private async currentRow(entity: SyncPushRecord['entity'], id: string, ex: DbOrTx) {
    const bucket = BUCKETS.find((b) => b.entity === SYNC_WRITE_TABLE[entity])!;
    const [row] = (await ex
      .select(bucket.columns)
      .from(bucket.table)
      .where(eq(bucket.columns.id!, id))
      .limit(1)) as Record<string, unknown>[];
    return row;
  }
}
