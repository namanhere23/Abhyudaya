import type { SyncPullResponse, SyncPushRecord, SyncPushResult } from '@khel/core';
import { toPushRecord, type OfflineStore, type OutboxCounts } from '../offline/store';

/** How the engine reaches the server; the app's implementation signs pushes with the device key. */
export interface SyncTransport {
  push(batch: SyncPushRecord[]): Promise<SyncPushResult[]>;
  pull(cursor: string | undefined): Promise<SyncPullResponse>;
}

export type SyncPhase = 'idle' | 'syncing' | 'offline' | 'error' | 'signed_out';

export interface SyncStatus {
  phase: SyncPhase;
  counts: OutboxCounts;
  lastSyncedAt: string | null;
  /** Message for the last failure (not for an offline phone, which is normal). */
  error: string | null;
}

export interface SyncReport {
  ok: boolean;
  pushed: number;
  rejected: number;
  conflicts: number;
  pulled: number;
  reset: boolean;
}

export interface EngineOptions {
  /** Records per push (server limit from the reference pack). */
  batchSize: () => number;
  /** True for "cannot reach the server" errors: the engine waits and retries quietly. */
  isOffline: (err: unknown) => boolean;
  /** True when the session is gone (sign in again); syncing stops until then. */
  isSignedOut: (err: unknown) => boolean;
  now?: () => Date;
  /** Safety stop for one run. */
  maxPullPages?: number;
}

const LAST_SYNCED = 'last_synced_at';

/**
 * Offline-first sync (ADR-0002): push the outbox in order, then pull pages until caught up. Platform-free,
 * so it is tested in Node with a real SQLite store and a fake server.
 */
export class SyncEngine {
  private running: Promise<SyncReport> | null = null;
  private status: SyncStatus = {
    phase: 'idle',
    counts: { pending: 0, rejected: 0, conflict: 0 },
    lastSyncedAt: null,
    error: null,
  };
  private listeners = new Set<(s: SyncStatus) => void>();

  constructor(
    private readonly store: OfflineStore,
    private readonly transport: SyncTransport,
    private readonly opts: EngineOptions,
  ) {}

  getStatus(): SyncStatus {
    return this.status;
  }

  subscribe(fn: (s: SyncStatus) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private async set(patch: Partial<SyncStatus>) {
    this.status = {
      ...this.status,
      ...patch,
      counts: await this.store.counts(),
      lastSyncedAt: await this.store.getMeta(LAST_SYNCED),
    };
    for (const fn of this.listeners) fn(this.status);
  }

  /** Refreshes counts after a local write (the banner shows "n changes will sync"). */
  refresh(): Promise<void> {
    return this.set({});
  }

  /** One sync run. Calls made while a run is in progress share it. */
  sync(): Promise<SyncReport> {
    this.running ??= this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(): Promise<SyncReport> {
    const report: SyncReport = { ok: false, pushed: 0, rejected: 0, conflicts: 0, pulled: 0, reset: false };
    await this.set({ phase: 'syncing', error: null });
    try {
      await this.pushAll(report);
      await this.pullAll(report);
      await this.store.setMeta(LAST_SYNCED, (this.opts.now ?? (() => new Date()))().toISOString());
      report.ok = true;
      await this.set({ phase: 'idle' });
    } catch (err) {
      if (this.opts.isOffline(err)) await this.set({ phase: 'offline' });
      else if (this.opts.isSignedOut(err)) await this.set({ phase: 'signed_out' });
      else await this.set({ phase: 'error', error: err instanceof Error ? err.message : String(err) });
      throw err;
    }
    return report;
  }

  private async pushAll(report: SyncReport) {
    for (;;) {
      const batch = await this.store.pending(Math.max(1, this.opts.batchSize()));
      if (!batch.length) return;
      const results = await this.transport.push(batch.map(toPushRecord));
      await this.store.applyPushResults(batch, results);
      for (const r of results) {
        if (r.status === 'accepted') report.pushed++;
        else if (r.status === 'conflict') report.conflicts++;
        else report.rejected++;
      }
      // Every entry leaves 'pending' once answered; stop if the server answered none (defensive).
      if (!results.length) return;
    }
  }

  private async pullAll(report: SyncReport) {
    const max = this.opts.maxPullPages ?? 1000;
    for (let page = 0; page < max; page++) {
      const cursor = (await this.store.getMeta('cursor')) ?? undefined;
      const res = await this.transport.pull(cursor);
      await this.store.applyPull(res.changes, res.cursor, res.reset);
      report.pulled += res.changes.length;
      report.reset ||= res.reset;
      if (!res.hasMore) return;
    }
  }
}
