import {
  SYNC_PAYLOAD_SCHEMAS,
  SYNC_WRITE_TABLE,
  type SyncChange,
  type SyncPullResponse,
  type SyncPushRecord,
  type SyncPushResult,
  type SyncReadEntity,
} from '@khel/core';
import type { SyncTransport } from '../sync/engine';

export class FakeOffline extends Error {
  constructor() {
    super('Cannot reach the server');
    this.name = 'NetworkError';
  }
}

interface Row {
  entity: SyncReadEntity;
  id: string;
  data: Record<string, unknown> & { version: number };
  seq: number;
  deleted: boolean;
}

/**
 * An in-memory stand-in for the sync API with the same rules (ADR-0002): idempotent receipts, LWW
 * attendance per (session, athlete), append-only results, server-wins versions, paged pull with tombstones.
 */
export class FakeServer implements SyncTransport {
  rows = new Map<string, Row>();
  receipts = new Map<string, SyncPushResult>();
  seq = 0;
  pageSize = 50;
  offline = false;
  /** Fail the next pull after this many pages (simulates a dropped connection mid-sync). */
  dropPullAfterPages: number | null = null;
  /** Accept a push on the server, then lose the response (the device never hears back). */
  loseNextPushResponse = false;
  resetNextPull = false;
  pushLog: string[] = [];
  pullCursors: (string | undefined)[] = [];

  private key = (entity: string, id: string) => `${entity}:${id}`;

  put(entity: SyncReadEntity, data: Record<string, unknown> & { id: string }) {
    const k = this.key(entity, data.id);
    const prev = this.rows.get(k);
    const row: Row = {
      entity,
      id: data.id,
      data: { ...prev?.data, ...data, version: (prev?.data.version ?? 0) + 1 },
      seq: ++this.seq,
      deleted: false,
    };
    this.rows.set(k, row);
    return row;
  }

  remove(entity: SyncReadEntity, id: string) {
    const row = this.rows.get(this.key(entity, id))!;
    row.deleted = true;
    row.seq = ++this.seq;
  }

  live(entity: SyncReadEntity) {
    return [...this.rows.values()].filter((r) => r.entity === entity && !r.deleted).map((r) => r.data);
  }

  async push(batch: SyncPushRecord[]): Promise<SyncPushResult[]> {
    if (this.offline) throw new FakeOffline();
    const out = batch.map((rec) => this.pushOne(rec));
    if (this.loseNextPushResponse) {
      this.loseNextPushResponse = false;
      throw new FakeOffline();
    }
    return out;
  }

  private pushOne(rec: SyncPushRecord): SyncPushResult {
    this.pushLog.push(rec.clientId);
    const seen = this.receipts.get(rec.clientId);
    if (seen) return { ...seen, replay: true };
    const parsed = SYNC_PAYLOAD_SCHEMAS[rec.entity].safeParse(rec.payload);
    if (!parsed.success)
      return {
        clientId: rec.clientId,
        status: 'rejected',
        code: 'invalid',
        errors: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      };
    const p = parsed.data as Record<string, unknown> & { id: string };
    const table = SYNC_WRITE_TABLE[rec.entity];
    let row: Row;
    if (rec.entity === 'attendance') {
      const same = this.live('attendance').find((a) => a.sessionId === p.sessionId && a.athleteId === p.athleteId);
      row = this.put('attendance', { ...p, id: (same?.id as string | undefined) ?? p.id });
    } else if (rec.entity === 'result') {
      if (this.rows.has(this.key('results', p.id))) row = this.rows.get(this.key('results', p.id))!;
      else row = this.put('results', p);
    } else {
      const current = this.rows.get(this.key(table, p.id));
      if (current && rec.baseVersion != null && rec.baseVersion !== current.data.version)
        return {
          clientId: rec.clientId,
          status: 'conflict',
          code: 'version_mismatch',
          server: current.data,
          version: current.data.version,
        };
      row = this.put(table, p);
    }
    const result: SyncPushResult = { clientId: rec.clientId, status: 'accepted', version: row.data.version };
    this.receipts.set(rec.clientId, result);
    return result;
  }

  async pull(cursor: string | undefined): Promise<SyncPullResponse> {
    if (this.offline) throw new FakeOffline();
    this.pullCursors.push(cursor);
    if (this.dropPullAfterPages !== null) {
      if (this.dropPullAfterPages === 0) {
        this.dropPullAfterPages = null;
        throw new FakeOffline();
      }
      this.dropPullAfterPages--;
    }
    const reset = this.resetNextPull;
    this.resetNextPull = false;
    const after = reset || !cursor ? 0 : Number(cursor);
    const all = [...this.rows.values()].filter((r) => r.seq > after).sort((a, b) => a.seq - b.seq);
    const page = all.slice(0, this.pageSize);
    const changes: SyncChange[] = page.map((r) =>
      r.deleted
        ? { entity: r.entity, id: r.id, seq: r.seq, op: 'delete' }
        : { entity: r.entity, id: r.id, seq: r.seq, op: 'upsert', data: r.data },
    );
    return {
      changes,
      cursor: String(page.at(-1)?.seq ?? after),
      hasMore: all.length > page.length,
      reset,
      serverTime: new Date().toISOString(),
    };
  }
}
