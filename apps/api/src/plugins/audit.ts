import { asc, desc, gt, sql } from 'drizzle-orm';
import { ADVISORY_LOCKS, schema as s, type Db, type DbOrTx } from '@khel/db';
import { canonicalJson, sha256Hex } from '../lib/canonical';

export const GENESIS_HASH = '0'.repeat(64);

export interface AuditInput {
  actorUserId?: string | null;
  actorRole?: string | null;
  action: string;
  objectType: string;
  objectId?: string | null;
  deviceId?: string | null;
  ip?: string | null;
  details?: Record<string, unknown> | null;
  isDemo?: boolean;
}

interface HashedFields {
  prevHash: string;
  at: Date;
  actorUserId: string | null;
  actorRole: string | null;
  action: string;
  objectType: string;
  objectId: string | null;
  deviceId: string | null;
  ip: string | null;
  details: Record<string, unknown> | null;
}

export const auditHash = (f: HashedFields): string =>
  sha256Hex(
    canonicalJson({
      prevHash: f.prevHash,
      at: f.at.toISOString(),
      actorUserId: f.actorUserId,
      actorRole: f.actorRole,
      action: f.action,
      objectType: f.objectType,
      objectId: f.objectId,
      deviceId: f.deviceId,
      ip: f.ip,
      details: f.details,
    }),
  );

export interface AuditVerification {
  ok: boolean;
  checked: number;
  brokenAtSeq: number | null;
  reason: string | null;
}

/**
 * Tamper-evident audit log (FR-ADM-03, PRD §20.5): each event stores hash = sha256(prevHash + event),
 * so editing or deleting any row breaks every later link.
 */
export class AuditService {
  constructor(private readonly db: Db) {}

  async append(e: AuditInput, tx?: DbOrTx): Promise<void> {
    const write = async (t: DbOrTx) => {
      // Fixed lock order (see ADVISORY_LOCKS): a transaction that audits and then writes a synced row
      // must not hold the chain lock while waiting for the sync-sequence lock.
      await t.execute(sql`select pg_advisory_xact_lock(${ADVISORY_LOCKS.syncSeq})`);
      await t.execute(sql`select pg_advisory_xact_lock(${ADVISORY_LOCKS.auditChain})`);
      const [last] = await t
        .select({ hash: s.auditEvents.hash })
        .from(s.auditEvents)
        .orderBy(desc(s.auditEvents.seq))
        .limit(1);
      const fields: HashedFields = {
        prevHash: last?.hash ?? GENESIS_HASH,
        at: new Date(),
        actorUserId: e.actorUserId ?? null,
        actorRole: e.actorRole ?? null,
        action: e.action,
        objectType: e.objectType,
        objectId: e.objectId ?? null,
        deviceId: e.deviceId ?? null,
        ip: e.ip ?? null,
        details: e.details ?? null,
      };
      await t.insert(s.auditEvents).values({ ...fields, hash: auditHash(fields), isDemo: e.isDemo ?? false });
    };
    if (tx) await write(tx);
    else await this.db.transaction(write);
  }

  async verify(batch = 1000): Promise<AuditVerification> {
    let prevHash = GENESIS_HASH;
    let lastSeq = 0;
    let checked = 0;
    for (;;) {
      const rows = await this.db
        .select()
        .from(s.auditEvents)
        .where(gt(s.auditEvents.seq, lastSeq))
        .orderBy(asc(s.auditEvents.seq))
        .limit(batch);
      if (!rows.length) break;
      for (const r of rows) {
        if (r.prevHash !== prevHash)
          return { ok: false, checked, brokenAtSeq: r.seq, reason: 'link to previous event does not match' };
        const expected = auditHash({ ...r, details: (r.details as Record<string, unknown> | null) ?? null });
        if (expected !== r.hash)
          return { ok: false, checked, brokenAtSeq: r.seq, reason: 'event content was changed' };
        prevHash = r.hash;
        lastSeq = r.seq;
        checked++;
      }
    }
    return { ok: true, checked, brokenAtSeq: null, reason: null };
  }
}
