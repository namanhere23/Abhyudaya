import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { ApiError, NetworkError, type ApiClient } from '@khel/api-client';
import { uuidv7, type MeResponse } from '@khel/core';

/** Identity and authority are both part of ownership: a position transfer cannot inherit old writes. */
export function queueOwner(me: Pick<MeResponse, 'user' | 'position'>): string {
  return [me.user.id, me.position.id, me.position.scopeLevel, me.position.scopeId ?? ''].join(':');
}

export interface QueuedWrite {
  id?: number;
  /** Optional only for legacy records, which are quarantined and never replayed. */
  owner?: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  idempotencyKey: string;
  label: string;
  createdAt: string;
  attempts: number;
}
export interface FailedWrite extends QueuedWrite {
  status: number;
  problem: unknown;
  failedAt: string;
}
interface QueueDb extends DBSchema {
  pending: { key: number; value: QueuedWrite };
  failed: { key: number; value: FailedWrite };
}
export interface FlushResult {
  sent: number;
  failed: number;
  remaining: number;
  offline: boolean;
  paused: boolean;
}
export type QueueInput = Omit<QueuedWrite, 'id' | 'owner' | 'createdAt' | 'attempts' | 'idempotencyKey'> & {
  idempotencyKey?: string;
};

/** The browser stores writes per authority, preserving unowned legacy records without exposing them. */
export class OfflineQueue {
  private dbp: Promise<IDBPDatabase<QueueDb>> | null = null;
  private listeners = new Set<() => void>();
  private flushing: Promise<FlushResult> | null = null;
  private controller: AbortController | null = null;

  constructor(private readonly name = 'khel-pragati-queue') {}

  private db() {
    this.dbp ??= openDB<QueueDb>(this.name, 1, {
      upgrade(db) {
        db.createObjectStore('pending', { keyPath: 'id', autoIncrement: true });
        db.createObjectStore('failed', { keyPath: 'id', autoIncrement: true });
      },
    });
    return this.dbp;
  }
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    for (const fn of this.listeners) fn();
  }
  async enqueue(w: QueueInput, owner: string): Promise<QueuedWrite> {
    if (!owner) throw new Error('A signed-in authority is required to queue work');
    const item: QueuedWrite = {
      ...w,
      owner,
      idempotencyKey: w.idempotencyKey ?? uuidv7(),
      createdAt: new Date().toISOString(),
      attempts: 0,
    };
    const id = await (await this.db()).add('pending', item);
    this.emit();
    return { ...item, id };
  }
  async pending(owner: string): Promise<QueuedWrite[]> {
    return (await (await this.db()).getAll('pending')).filter((w) => !!owner && w.owner === owner);
  }
  async failed(owner: string): Promise<FailedWrite[]> {
    return (await (await this.db()).getAll('failed')).filter((w) => !!owner && w.owner === owner);
  }
  async counts(owner: string): Promise<{ pending: number; failed: number }> {
    const [pending, failed] = await Promise.all([this.pending(owner), this.failed(owner)]);
    return { pending: pending.length, failed: failed.length };
  }
  async discard(id: number, owner: string, failed = false): Promise<void> {
    const db = await this.db();
    const store = failed ? 'failed' : 'pending';
    const item = await db.get(store, id);
    if (!owner || item?.owner !== owner) return;
    await db.delete(store, id);
    this.emit();
  }
  async discardFailed(id: number, owner: string): Promise<void> {
    return this.discard(id, owner, true);
  }
  /** Only transient server failures can be retried unchanged. Conflicts/validation need source correction. */
  async retry(id: number, owner: string): Promise<void> {
    const db = await this.db();
    const item = await db.get('failed', id);
    if (!owner || item?.owner !== owner || (item.status < 500 && item.status !== 429)) return;
    const { id: _id, status: _status, problem: _problem, failedAt: _failedAt, ...write } = item;
    const tx = db.transaction(['pending', 'failed'], 'readwrite');
    await tx.objectStore('pending').add(write);
    await tx.objectStore('failed').delete(id);
    await tx.done;
    this.emit();
  }
  /** Abort and drain before changing credentials. A server-accepted interrupted request replays its same key. */
  async pause(): Promise<void> {
    this.controller?.abort();
    await this.flushing?.catch(() => undefined);
  }
  flush(client: ApiClient, owner: string, accessToken: string): Promise<FlushResult> {
    if (this.flushing) return this.flushing;
    const controller = new AbortController();
    this.controller = controller;
    this.flushing = this.doFlush(client, owner, accessToken, controller.signal).finally(() => {
      this.flushing = null;
      this.controller = null;
    });
    return this.flushing;
  }
  private async doFlush(
    client: ApiClient,
    owner: string,
    token: string,
    signal: AbortSignal,
  ): Promise<FlushResult> {
    const db = await this.db();
    const result: FlushResult = { sent: 0, failed: 0, remaining: 0, offline: false, paused: false };
    // Frozen credentials prevent a switched mutable TokenStore from sending A's payload as B.
    const auth = { auth: false, headers: { authorization: `Bearer ${token}` }, signal };
    try {
      if (!owner || !token) {
        result.paused = true;
        return result;
      }
      const current = await client.get<MeResponse>('/me', undefined, auth);
      if (queueOwner(current) !== owner) {
        result.paused = true;
        return result;
      }
      const items = await this.pending(owner);
      for (const item of items) {
        if (signal.aborted) {
          result.paused = true;
          break;
        }
        try {
          await client.request(item.method, item.path, {
            ...auth,
            body: item.body,
            idempotencyKey: item.idempotencyKey,
          });
          await db.delete('pending', item.id!);
          result.sent++;
        } catch (err) {
          if (signal.aborted || (err instanceof ApiError && err.status === 401)) {
            result.paused = true;
            break;
          }
          if (err instanceof NetworkError) {
            result.offline = true;
            await db.put('pending', { ...item, attempts: item.attempts + 1 });
            break;
          }
          const status = err instanceof ApiError ? err.status : 0;
          const tx = db.transaction(['pending', 'failed'], 'readwrite');
          const { id: _pendingId, ...rest } = item;
          await tx
            .objectStore('failed')
            .add({
              ...rest,
              status,
              problem: err instanceof ApiError ? err.problem : null,
              failedAt: new Date().toISOString(),
            });
          await tx.objectStore('pending').delete(item.id!);
          await tx.done;
          result.failed++;
        }
      }
    } catch (err) {
      result.offline = err instanceof NetworkError;
      result.paused = !result.offline;
    } finally {
      result.remaining = (await this.pending(owner)).length;
      this.emit();
    }
    return result;
  }
}
export const offlineQueue = new OfflineQueue();
