import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { ApiError, NetworkError, type ApiClient } from '@khel/api-client';
import { uuidv7 } from '@khel/core';

/**
 * IndexedDB write queue for the PWA (PRD §16.4). Writes made offline are stored in order with an
 * idempotency key and replayed when the connection returns; the server deduplicates retries.
 */
export interface QueuedWrite {
  id?: number;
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
}

type Listener = () => void;

export class OfflineQueue {
  private dbp: Promise<IDBPDatabase<QueueDb>> | null = null;
  private listeners = new Set<Listener>();
  private flushing: Promise<FlushResult> | null = null;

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

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    for (const fn of this.listeners) fn();
  }

  async enqueue(
    w: Omit<QueuedWrite, 'id' | 'createdAt' | 'attempts' | 'idempotencyKey'> & { idempotencyKey?: string },
  ): Promise<QueuedWrite> {
    const item: QueuedWrite = {
      ...w,
      idempotencyKey: w.idempotencyKey ?? uuidv7(),
      createdAt: new Date().toISOString(),
      attempts: 0,
    };
    const id = await (await this.db()).add('pending', item);
    this.emit();
    return { ...item, id };
  }

  async pending(): Promise<QueuedWrite[]> {
    return (await this.db()).getAll('pending');
  }
  async failed(): Promise<FailedWrite[]> {
    return (await this.db()).getAll('failed');
  }
  async counts(): Promise<{ pending: number; failed: number }> {
    const db = await this.db();
    return { pending: await db.count('pending'), failed: await db.count('failed') };
  }
  async discardFailed(id: number): Promise<void> {
    await (await this.db()).delete('failed', id);
    this.emit();
  }

  /** Sends queued writes oldest first. Stops at the first network failure to keep order. */
  flush(client: ApiClient): Promise<FlushResult> {
    this.flushing ??= this.doFlush(client).finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private async doFlush(client: ApiClient): Promise<FlushResult> {
    const db = await this.db();
    let sent = 0;
    let failed = 0;
    let offline = false;
    const items = await db.getAll('pending');
    for (const item of items) {
      try {
        await client.request(item.method, item.path, {
          body: item.body,
          idempotencyKey: item.idempotencyKey,
        });
        await db.delete('pending', item.id!);
        sent++;
      } catch (err) {
        if (err instanceof NetworkError) {
          offline = true;
          await db.put('pending', { ...item, attempts: item.attempts + 1 });
          break;
        }
        // The server refused the write (validation, permission): keep it for the user to review.
        const status = err instanceof ApiError ? err.status : 0;
        const tx = db.transaction(['pending', 'failed'], 'readwrite');
        const { id: _pendingId, ...rest } = item;
        await tx.objectStore('failed').add({
          ...rest,
          status,
          problem: err instanceof ApiError ? err.problem : String(err),
          failedAt: new Date().toISOString(),
        });
        await tx.objectStore('pending').delete(item.id!);
        await tx.done;
        failed++;
      }
    }
    this.emit();
    return { sent, failed, remaining: await db.count('pending'), offline };
  }
}

export const offlineQueue = new OfflineQueue();
