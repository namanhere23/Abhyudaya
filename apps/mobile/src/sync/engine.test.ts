import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pushSigningInput, uuidv7 } from '@khel/core';
import { OfflineStore } from '../offline/store';
import { FakeOffline, FakeServer } from '../test/fake-server';
import { nodeSqlite } from '../test/node-sqlite';
import { backoffDelay } from './backoff';
import { SyncEngine } from './engine';
import { SyncScheduler } from './scheduler';
import { signPush } from './signing';

const SQUAD = '01900000-0000-7000-8000-000000000001';
const ATHLETE = '01900000-0000-7000-8000-0000000000a1';
const TEST_VERSION = '01900000-0000-7000-8000-0000000000f1';

let driver: ReturnType<typeof nodeSqlite>;
let store: OfflineStore;
let server: FakeServer;
let engine: SyncEngine;

beforeEach(async () => {
  driver = nodeSqlite();
  store = new OfflineStore(driver);
  await store.init();
  server = new FakeServer();
  engine = new SyncEngine(store, server, {
    batchSize: () => 2,
    isOffline: (e) => e instanceof FakeOffline,
    isSignedOut: () => false,
  });
});
afterEach(() => driver.close());

const session = (over: Record<string, unknown> = {}) => ({
  id: uuidv7(),
  squadId: SQUAD,
  sessionDate: '2026-12-05',
  actualMinutes: 90,
  squadRpe: 6,
  typeTags: [],
  ...over,
});
const mark = (sessionId: string, status: string) => ({ id: uuidv7(), sessionId, athleteId: ATHLETE, status });

describe('sync engine', () => {
  it('shows writes at once, queues them in order and empties the outbox once accepted', async () => {
    const s1 = session();
    const made = [
      await store.write('training_session', s1),
      await store.write('attendance', mark(s1.id, 'present')),
      await store.write('training_session', session()),
    ].map((w) => w.clientId);
    expect(await store.counts()).toEqual({ pending: 3, rejected: 0, conflict: 0 });
    expect(await store.get('training_sessions', s1.id)).toMatchObject({ actualMinutes: 90 });
    expect(await store.syncStateOf('training_sessions', s1.id)).toBe('pending');

    const report = await engine.sync();
    expect(report).toMatchObject({ ok: true, pushed: 3, rejected: 0 });
    expect(server.pushLog).toEqual(made); // in the order they were made, across two batches
    expect(await store.counts()).toEqual({ pending: 0, rejected: 0, conflict: 0 });
    expect(await store.syncStateOf('training_sessions', s1.id)).toBe('synced');
    expect(engine.getStatus()).toMatchObject({ phase: 'idle', lastSyncedAt: expect.any(String) });
  });

  it('keeps everything while offline and sends it when the connection returns', async () => {
    await store.write('training_session', session());
    server.offline = true;
    await expect(engine.sync()).rejects.toBeInstanceOf(FakeOffline);
    expect(engine.getStatus()).toMatchObject({ phase: 'offline', counts: { pending: 1 } });
    server.offline = false;
    await engine.sync();
    expect(server.live('training_sessions')).toHaveLength(1);
    expect(engine.getStatus().counts.pending).toBe(0);
  });

  it('re-sending after a lost response creates no duplicates (idempotent push)', async () => {
    const s1 = session();
    await store.write('training_session', s1);
    await store.write('result', {
      id: uuidv7(),
      athleteId: ATHLETE,
      testVersionId: TEST_VERSION,
      attempts: [5.2],
      method: 'manual',
      measuredOn: '2026-12-05',
    });
    server.loseNextPushResponse = true;
    await expect(engine.sync()).rejects.toBeInstanceOf(FakeOffline);
    expect((await store.counts()).pending).toBe(2); // the device never heard back
    const report = await engine.sync();
    expect(report.pushed).toBe(2);
    expect(server.live('training_sessions')).toHaveLength(1);
    expect(server.live('results')).toHaveLength(1);
    expect(server.pushLog).toHaveLength(4); // same two client ids, twice
  });

  it('attendance is last-writer-wins: re-marking replaces the mark on the device and on the server', async () => {
    const s1 = session();
    await store.write('training_session', s1);
    await store.write('attendance', mark(s1.id, 'present'));
    await store.write('attendance', mark(s1.id, 'sick'));
    const local = await store.list('attendance');
    expect(local).toHaveLength(1);
    expect(local[0]).toMatchObject({ status: 'sick' });
    await engine.sync();
    expect(server.live('attendance')).toEqual([expect.objectContaining({ status: 'sick', version: 2 })]);
    expect(await store.list('attendance')).toEqual([expect.objectContaining({ status: 'sick' })]);
  });

  it('a session logged offline with type tags and a leave reason reaches the server as recorded', async () => {
    server.offline = true;
    const s1 = session({ typeTags: ['speed'], source: 'voice' });
    await store.write('training_session', s1);
    await store.write('attendance', { ...mark(s1.id, 'leave'), reason: 'exams' });
    await expect(engine.sync()).rejects.toBeInstanceOf(FakeOffline);
    expect(server.live('attendance')).toEqual([]);
    server.offline = false;
    await engine.sync();
    expect(server.live('training_sessions')).toEqual([expect.objectContaining({ typeTags: ['speed'], source: 'voice' })]);
    expect(server.live('attendance')).toEqual([expect.objectContaining({ status: 'leave', reason: 'exams' })]);
  });

  it('results are append-only: a correction is a new record and the original stays', async () => {
    const original = {
      id: uuidv7(),
      athleteId: ATHLETE,
      testVersionId: TEST_VERSION,
      attempts: [5.6],
      method: 'manual',
      measuredOn: '2026-12-05',
    };
    await store.write('result', original);
    await store.write('result', { ...original, id: uuidv7(), attempts: [5.5], supersedesId: original.id });
    await engine.sync();
    expect(server.live('results')).toHaveLength(2);
    expect(await store.list('results')).toHaveLength(2);
    expect(await store.get('results', original.id)).toMatchObject({ attempts: [5.6] });
  });

  it('applies server tombstones by deleting the local copy', async () => {
    const s1 = server.put('training_sessions', session());
    await engine.sync();
    expect(await store.get('training_sessions', s1.id)).not.toBeNull();
    server.remove('training_sessions', s1.id);
    const report = await engine.sync();
    expect(report.pulled).toBe(1);
    expect(await store.get('training_sessions', s1.id)).toBeNull();
  });

  it('resumes an interrupted pull from the last whole page', async () => {
    server.pageSize = 3;
    for (let i = 0; i < 8; i++) server.put('training_sessions', session());
    server.dropPullAfterPages = 1; // page 1 arrives, then the connection drops
    await expect(engine.sync()).rejects.toBeInstanceOf(FakeOffline);
    expect(await store.list('training_sessions')).toHaveLength(3);
    expect(await store.getMeta('cursor')).toBe('3');
    await engine.sync();
    expect(server.pullCursors).toEqual([undefined, '3', '3', '6']);
    expect(await store.list('training_sessions')).toHaveLength(8);
  });

  it('a scope reset drops pulled rows but keeps changes not yet sent', async () => {
    const gone = server.put('training_sessions', session());
    await engine.sync();
    const mine = session();
    server.offline = true;
    await store.write('training_session', mine);
    await expect(engine.sync()).rejects.toBeInstanceOf(FakeOffline);
    // The server now says the scope changed and no longer includes `gone`.
    server.rows.delete(`training_sessions:${gone.id}`);
    server.resetNextPull = true;
    server.offline = false;
    const report = await engine.sync();
    expect(report.reset).toBe(true);
    expect(await store.get('training_sessions', gone.id)).toBeNull();
    expect(await store.get('training_sessions', mine.id)).not.toBeNull();
  });

  it('surfaces rejected writes to fix, retry or discard, and never resends them on its own', async () => {
    const bad = session({ squadRpe: 14 });
    await store.write('training_session', bad);
    const report = await engine.sync();
    expect(report.rejected).toBe(1);
    const [problem] = await store.problems();
    expect(problem).toMatchObject({ state: 'rejected', code: 'invalid', errors: [{ path: 'squadRpe' }] });
    expect(await store.syncStateOf('training_sessions', bad.id)).toBe('rejected');
    await engine.sync();
    expect(server.pushLog).toHaveLength(1);

    await store.discard(problem!.clientId);
    expect(await store.get('training_sessions', bad.id)).toBeNull(); // never reached the server
    expect(await store.counts()).toEqual({ pending: 0, rejected: 0, conflict: 0 });
  });

  it('on a version conflict the server copy wins and the user is told', async () => {
    const s1 = session();
    await store.write('training_session', s1);
    await engine.sync();
    server.put('training_sessions', { ...s1, actualMinutes: 60 }); // edited on the web meanwhile
    await store.write('training_session', { ...s1, actualMinutes: 30 });
    const report = await engine.sync();
    expect(report.conflicts).toBe(1);
    expect(await store.get('training_sessions', s1.id)).toMatchObject({ actualMinutes: 60 });
    const [notice] = await store.problems();
    expect(notice!.state).toBe('conflict');
    await store.dismiss(notice!.clientId);
    expect(await store.problems()).toHaveLength(0);
  });

  it('a pulled row never overwrites a local change that is not sent yet', async () => {
    const s1 = server.put('training_sessions', session());
    await engine.sync();
    server.offline = true;
    await store.write('training_session', { ...s1, actualMinutes: 45 });
    server.offline = false;
    server.put('training_sessions', { ...s1, notes: 'server edit' });
    await store.applyPull((await server.pull(undefined)).changes, '99', false);
    expect(await store.get('training_sessions', s1.id)).toMatchObject({ actualMinutes: 45 });
  });

  it('runs one sync at a time', async () => {
    await store.write('training_session', session());
    const [a, b] = await Promise.all([engine.sync(), engine.sync()]);
    expect(a).toBe(b);
    expect(server.pushLog).toHaveLength(1);
  });
});

describe('scheduler', () => {
  it('backs off exponentially with jitter after failures and resets after success', async () => {
    const timers: { fn: () => void; ms: number }[] = [];
    let fail = true;
    const sync = vi.fn(async () => {
      if (fail) throw new FakeOffline();
      return {} as never;
    });
    const scheduler = new SyncScheduler(
      { sync },
      {
        intervalMs: () => 15 * 60_000,
        retryMaxMs: () => 30 * 60_000,
        retryBaseMs: 5_000,
        random: () => 1,
        setTimer: (fn, ms) => timers.push({ fn, ms }),
        clearTimer: () => undefined,
      },
    );
    await scheduler.trigger('start');
    await scheduler.trigger('retry');
    await scheduler.trigger('retry');
    expect(timers.map((t) => t.ms)).toEqual([5_000, 10_000, 20_000]);
    fail = false;
    await scheduler.trigger('reconnect');
    expect(timers.at(-1)!.ms).toBe(15 * 60_000);
    expect(scheduler.consecutiveFailures).toBe(0);
  });

  it('caps the delay and keeps jitter within half to all of it', () => {
    const opts = { baseMs: 5_000, maxMs: 60_000 };
    expect(backoffDelay(20, { ...opts, random: () => 1 })).toBe(60_000);
    expect(backoffDelay(20, { ...opts, random: () => 0 })).toBe(30_000);
    expect(backoffDelay(0, { ...opts, random: () => 0.5 })).toBe(3_750);
  });
});

describe('push signing', () => {
  it('matches the server’s HMAC over the canonical body', () => {
    const body = { batch: [{ clientId: 'c', entity: 'attendance', payload: { b: 1, a: 2 } }] };
    const header = signPush('device-secret', body, 1_700_000_000_000);
    const expected = createHmac('sha256', 'device-secret').update(pushSigningInput(1_700_000_000, body)).digest('hex');
    expect(header).toBe(`t=1700000000,v1=${expected}`);
  });
});
