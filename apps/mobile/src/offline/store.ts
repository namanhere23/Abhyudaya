import {
  SYNC_WRITE_TABLE,
  uuidv7,
  type SyncChange,
  type SyncPushRecord,
  type SyncPushResult,
  type SyncReadEntity,
  type SyncWriteEntity,
} from '@khel/core';
import { LOCAL_SCHEMA } from './schema';
import { Mutex, type SqlDriver } from './sql';

export type OutboxState = 'pending' | 'rejected' | 'conflict';

export interface OutboxEntry {
  clientId: string;
  entity: SyncWriteEntity;
  recordTable: SyncReadEntity;
  recordId: string;
  payload: Record<string, unknown>;
  baseVersion: number | null;
  deviceTime: string;
  state: OutboxState;
  attempts: number;
  code: string | null;
  message: string | null;
  errors: { path: string; message: string }[] | null;
}

export interface OutboxCounts {
  pending: number;
  rejected: number;
  conflict: number;
}

/** Sync state of one local record, for the per-record badge. */
export type RecordSyncState = 'synced' | 'pending' | 'rejected';

interface OutboxRow {
  client_id: string;
  entity: string;
  record_table: string;
  record_id: string;
  payload: string;
  base_version: number | null;
  device_time: string;
  state: string;
  attempts: number;
  code: string | null;
  message: string | null;
  errors: string | null;
}

const toEntry = (r: OutboxRow): OutboxEntry => ({
  clientId: r.client_id,
  entity: r.entity as SyncWriteEntity,
  recordTable: r.record_table as SyncReadEntity,
  recordId: r.record_id,
  payload: JSON.parse(r.payload) as Record<string, unknown>,
  baseVersion: r.base_version,
  deviceTime: r.device_time,
  state: r.state as OutboxState,
  attempts: r.attempts,
  code: r.code,
  message: r.message,
  errors: r.errors ? (JSON.parse(r.errors) as OutboxEntry['errors']) : null,
});

/** Outbox states that mean "this record has a local change the server does not have yet". */
const UNSENT = `('pending', 'rejected')`;

/**
 * The device's copy of the user's scope plus the queue of unsent writes. Every method is serialised: a
 * pulled page and a coach's tap never interleave, and each runs in one SQLite transaction.
 */
export class OfflineStore {
  private readonly lock = new Mutex();
  private listeners = new Set<() => void>();

  constructor(
    private readonly sql: SqlDriver,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async init(): Promise<void> {
    await this.sql.exec(LOCAL_SCHEMA);
  }

  /** Screens re-read when anything changes. */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    for (const fn of this.listeners) fn();
  }

  private tx<T>(fn: () => Promise<T>, notify = true): Promise<T> {
    return this.lock.run(async () => {
      const out = await this.sql.transaction(fn);
      if (notify) this.emit();
      return out;
    });
  }

  /* ------------------------------ local writes ------------------------------ */

  /**
   * Records a write made on the device: the local row changes at once (the screen shows it) and an outbox
   * entry is queued to send. Returns the record as stored.
   */
  write(entity: SyncWriteEntity, payload: Record<string, unknown> & { id: string }) {
    return this.tx(async () => {
      const table = SYNC_WRITE_TABLE[entity];
      let id = payload.id;
      if (entity === 'attendance') {
        // One mark per (session, athlete): reuse the id already on the device so re-marking replaces it.
        const [same] = await this.sql.all<{ id: string }>(
          `select id from records where entity = 'attendance'
             and json_extract(data, '$.sessionId') = ? and json_extract(data, '$.athleteId') = ?`,
          [payload.sessionId as string, payload.athleteId as string],
        );
        if (same) id = same.id;
      }
      const record = { ...payload, id };
      const [existing] = await this.sql.all<{ data: string; version: number | null }>(
        'select data, version from records where entity = ? and id = ?',
        [table, id],
      );
      const merged = { ...(existing ? (JSON.parse(existing.data) as object) : {}), ...record };
      await this.sql.run(
        `insert into records (entity, id, data, version, seq) values (?, ?, ?, ?, null)
         on conflict (entity, id) do update set data = excluded.data`,
        [table, id, JSON.stringify(merged), existing?.version ?? null],
      );
      const clientId = uuidv7();
      await this.sql.run(
        `insert into outbox (client_id, entity, record_table, record_id, payload, base_version, device_time)
         values (?, ?, ?, ?, ?, ?, ?)`,
        [clientId, entity, table, id, JSON.stringify(record), existing?.version ?? null, this.now().toISOString()],
      );
      return { clientId, record: merged as Record<string, unknown> };
    });
  }

  /* -------------------------------- outbox -------------------------------- */

  async pending(limit: number): Promise<OutboxEntry[]> {
    const rows = await this.sql.all<OutboxRow>(
      `select * from outbox where state = 'pending' order by ord limit ?`,
      [limit],
    );
    return rows.map(toEntry);
  }

  async problems(): Promise<OutboxEntry[]> {
    const rows = await this.sql.all<OutboxRow>(
      `select * from outbox where state in ('rejected', 'conflict') order by ord`,
    );
    return rows.map(toEntry);
  }

  async counts(): Promise<OutboxCounts> {
    const rows = await this.sql.all<{ state: OutboxState; n: number }>(
      'select state, count(*) as n from outbox group by state',
    );
    const c: OutboxCounts = { pending: 0, rejected: 0, conflict: 0 };
    for (const r of rows) c[r.state] = Number(r.n);
    return c;
  }

  /** Applies the server's answers to a pushed batch. */
  applyPushResults(sent: OutboxEntry[], results: SyncPushResult[]) {
    return this.tx(async () => {
      const byId = new Map(sent.map((e) => [e.clientId, e]));
      const at = this.now().toISOString();
      for (const r of results) {
        const entry = byId.get(r.clientId);
        if (!entry) continue;
        if (r.status === 'accepted') {
          await this.sql.run('delete from outbox where client_id = ?', [r.clientId]);
          if (r.version != null)
            await this.sql.run('update records set version = ? where entity = ? and id = ?', [
              r.version,
              entry.recordTable,
              entry.recordId,
            ]);
        } else if (r.status === 'conflict') {
          // Master data is server-wins (ADR-0002): take the server copy and tell the user what changed.
          if (r.server)
            await this.sql.run(
              `insert into records (entity, id, data, version, seq) values (?, ?, ?, ?, null)
               on conflict (entity, id) do update set data = excluded.data, version = excluded.version`,
              [entry.recordTable, entry.recordId, JSON.stringify(r.server), r.version ?? null],
            );
          await this.markProblem(r, 'conflict', at);
        } else {
          await this.markProblem(r, 'rejected', at);
        }
      }
    });
  }

  private async markProblem(r: SyncPushResult, state: OutboxState, at: string) {
    await this.sql.run(
      `update outbox set state = ?, attempts = attempts + 1, code = ?, message = ?, errors = ?, last_tried_at = ?
       where client_id = ?`,
      [state, r.code ?? null, r.message ?? null, r.errors ? JSON.stringify(r.errors) : null, at, r.clientId],
    );
  }

  /** Sends a rejected write again (after the user fixed what it depended on). */
  retry(clientId: string) {
    return this.tx(async () => {
      await this.sql.run(`update outbox set state = 'pending' where client_id = ? and state = 'rejected'`, [clientId]);
    });
  }

  /**
   * Drops a write the user gave up on. The record goes back to the server's copy: a record the server never
   * had is removed, and the next pull starts over so a changed one is restored.
   */
  discard(clientId: string) {
    return this.tx(async () => {
      const [row] = await this.sql.all<OutboxRow>('select * from outbox where client_id = ?', [clientId]);
      if (!row) return;
      await this.sql.run('delete from outbox where client_id = ?', [clientId]);
      const [others] = await this.sql.all<{ n: number }>(
        `select count(*) as n from outbox where record_table = ? and record_id = ? and state in ${UNSENT}`,
        [row.record_table, row.record_id],
      );
      if (Number(others?.n ?? 0) === 0) {
        await this.sql.run('delete from records where entity = ? and id = ? and version is null', [
          row.record_table,
          row.record_id,
        ]);
        await this.sql.run(`delete from meta where key = 'cursor'`);
      }
    });
  }

  /** Clears a conflict notice once the user has read it. */
  dismiss(clientId: string) {
    return this.tx(async () => {
      await this.sql.run(`delete from outbox where client_id = ? and state = 'conflict'`, [clientId]);
    });
  }

  /* --------------------------------- pull --------------------------------- */

  /**
   * Applies one pulled page and stores its cursor in the same transaction, so an interrupted sync resumes
   * from the last whole page. A local record with an unsent change keeps the local value until it is sent.
   */
  applyPull(changes: SyncChange[], cursor: string, reset: boolean) {
    return this.tx(async () => {
      // A scope change: drop every pulled row except those with a change the server does not have yet.
      if (reset)
        await this.sql.run(
          `delete from records where not exists (select 1 from outbox o
             where o.record_table = records.entity and o.record_id = records.id and o.state in ${UNSENT})`,
        );
      for (const c of changes) {
        if (c.op === 'delete') {
          await this.sql.run('delete from records where entity = ? and id = ?', [c.entity, c.id]);
          continue;
        }
        const [unsent] = await this.sql.all<{ n: number }>(
          `select count(*) as n from outbox where record_table = ? and record_id = ? and state in ${UNSENT}`,
          [c.entity, c.id],
        );
        if (Number(unsent?.n ?? 0) > 0) continue;
        if (c.entity === 'attendance') {
          // The server keeps one mark per (session, athlete); drop a synced local copy under another id.
          await this.sql.run(
            `delete from records where entity = 'attendance' and id <> ? and version is not null
               and json_extract(data, '$.sessionId') = ? and json_extract(data, '$.athleteId') = ?`,
            [c.id, c.data!.sessionId as string, c.data!.athleteId as string],
          );
        }
        await this.sql.run(
          `insert into records (entity, id, data, version, seq) values (?, ?, ?, ?, ?)
           on conflict (entity, id) do update set data = excluded.data, version = excluded.version, seq = excluded.seq`,
          [c.entity, c.id, JSON.stringify(c.data), (c.data!.version as number | undefined) ?? null, c.seq],
        );
      }
      await this.setMetaRaw('cursor', cursor);
    }, changes.length > 0 || reset);
  }

  /* ---------------------------------- meta ---------------------------------- */

  async getMeta(key: string): Promise<string | null> {
    const [row] = await this.sql.all<{ value: string }>('select value from meta where key = ?', [key]);
    return row?.value ?? null;
  }
  async metaEntries(prefix: string) {
    return this.sql.all<{ key: string; value: string }>(
      'select key, value from meta where substr(key, 1, length(?)) = ? order by key desc',
      [prefix, prefix],
    );
  }
  replaceMeta(key: string, previous: string, value: string) {
    return this.tx(() => this.sql.run('update meta set value = ? where key = ? and value = ?', [value, key, previous]));
  }
  setMeta(key: string, value: string | null) {
    return this.tx(() => this.setMetaRaw(key, value));
  }
  clearMetaIfEqual(key:string,value:string){
    return this.tx(async()=>{await this.sql.run('delete from meta where key = ? and value = ?',[key,value]);});
  }
  private async setMetaRaw(key: string, value: string | null) {
    if (value === null) await this.sql.run('delete from meta where key = ?', [key]);
    else
      await this.sql.run(
        'insert into meta (key, value) values (?, ?) on conflict (key) do update set value = excluded.value',
        [key, value],
      );
  }

  /* ------------------------------- reading ------------------------------- */

  async list<T = Record<string, unknown>>(entity: SyncReadEntity, where?: { field: string; equals: string }) {
    const rows = where
      ? await this.sql.all<{ data: string }>(
          `select data from records where entity = ? and json_extract(data, '$.' || ?) = ?`,
          [entity, where.field, where.equals],
        )
      : await this.sql.all<{ data: string }>('select data from records where entity = ?', [entity]);
    return rows.map((r) => JSON.parse(r.data) as T);
  }

  async get<T = Record<string, unknown>>(entity: SyncReadEntity, id: string): Promise<T | null> {
    const [row] = await this.sql.all<{ data: string }>('select data from records where entity = ? and id = ?', [
      entity,
      id,
    ]);
    return row ? (JSON.parse(row.data) as T) : null;
  }

  async syncStateOf(entity: SyncReadEntity, id: string): Promise<RecordSyncState> {
    const rows = await this.sql.all<{ state: string }>(
      `select state from outbox where record_table = ? and record_id = ? and state in ${UNSENT}`,
      [entity, id],
    );
    if (rows.some((r) => r.state === 'rejected')) return 'rejected';
    return rows.length ? 'pending' : 'synced';
  }

  /** Removes everything (sign-out or a different user on this phone). */
  wipe() {
    return this.tx(async () => {
      await this.sql.run('delete from records');
      await this.sql.run('delete from outbox');
      await this.sql.run('delete from meta');
    });
  }
}

/** The push form of an outbox entry. */
export const toPushRecord = (e: OutboxEntry): SyncPushRecord => ({
  clientId: e.clientId,
  entity: e.entity,
  op: 'upsert',
  payload: e.payload,
  baseVersion: e.baseVersion,
  deviceTime: e.deviceTime,
});
