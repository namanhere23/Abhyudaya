import { describe, expect, it } from 'vitest';
import { openDB } from 'idb';
import { ApiClient, MemoryTokenStore } from '@khel/api-client';
import { meFor } from '../test/fake-api';
import { OfflineQueue, queueOwner } from './offline-queue';

let n = 0;
const me = meFor('coach', { 'training.record': 'own' });
const OWNER = queueOwner(me);
const OTHER = queueOwner({ ...me, position: { ...me.position, id: 'other-position' } });
const freshQueue = () => new OfflineQueue(`test-queue-${++n}`);
const write = (path = '/attendance') => ({
  method: 'POST' as const,
  path,
  body: { n: 1 },
  label: 'Attendance',
});
function server() {
  const state = {
    online: true,
    identity: me,
    received: [] as { path: string; key: string | null; auth: string }[],
    statuses: new Map<string, number>(),
    beforeWrite: null as null | (() => Promise<void>),
  };
  const store = new MemoryTokenStore();
  void store.set({ accessToken: 'mutable-A', refreshToken: 'refresh-A' });
  const client = new ApiClient({
    baseUrl: 'http://x.local',
    store,
    fetch: (async (input, init) => {
      if (!state.online) throw new TypeError('Failed to fetch');
      const path = new URL(String(input)).pathname.replace('/api/v1', '');
      const headers = init?.headers as Record<string, string>;
      if (path === '/me') return new Response(JSON.stringify(state.identity));
      await state.beforeWrite?.();
      if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const status = state.statuses.get(path) ?? 201;
      if (status >= 400)
        return new Response(JSON.stringify({ title: 'Rejected', status, type: '/problem' }), { status });
      state.received.push({ path, key: headers['idempotency-key'] ?? null, auth: headers.authorization! });
      return new Response(JSON.stringify({ ok: true }), { status });
    }) as typeof fetch,
  });
  return { state, client, store };
}

describe('OfflineQueue authority isolation', () => {
  it('persists scoped writes and replays in order with stable idempotency keys', async () => {
    const q = freshQueue(),
      s = server();
    await q.enqueue(write('/one'), OWNER);
    await q.enqueue(write('/two'), OWNER);
    s.state.online = false;
    expect(await q.flush(s.client, OWNER, 'fixed-A')).toMatchObject({ sent: 0, offline: true, remaining: 2 });
    const before = await q.pending(OWNER);
    s.state.online = true;
    expect(await q.flush(s.client, OWNER, 'fixed-A')).toMatchObject({ sent: 2, remaining: 0 });
    expect(s.state.received.map((x) => x.path)).toEqual(['/one', '/two']);
    expect(s.state.received.map((x) => x.key)).toEqual(before.map((x) => x.idempotencyKey));
  });
  it('never lists, discards, retries or sends another authority’s records', async () => {
    const q = freshQueue(),
      s = server();
    const a = await q.enqueue(write(), OWNER);
    expect(await q.counts(OTHER)).toEqual({ pending: 0, failed: 0 });
    await q.discard(a.id!, OTHER);
    expect(await q.pending(OWNER)).toHaveLength(1);
    expect(await q.flush(s.client, OTHER, 'fixed-A')).toMatchObject({ paused: true, sent: 0 });
    expect(s.state.received).toHaveLength(0);
  });
  it('quarantines legacy unowned records without deleting or sending them', async () => {
    const name = `legacy-${++n}`,
      q = new OfflineQueue(name),
      s = server();
    await q.counts(OWNER);
    const db = await openDB(name);
    await db.add('pending', { ...write(), idempotencyKey: 'legacy-key', createdAt: '', attempts: 0 });
    expect(await q.counts(OWNER)).toEqual({ pending: 0, failed: 0 });
    await q.flush(s.client, OWNER, 'fixed-A');
    expect(await db.count('pending')).toBe(1);
    expect(s.state.received).toHaveLength(0);
    db.close();
  });
  it('uses frozen bearer credentials even if the mutable token store changes during replay', async () => {
    const q = freshQueue(),
      s = server();
    await q.enqueue(write('/one'), OWNER);
    await q.enqueue(write('/two'), OWNER);
    s.state.beforeWrite = async () => {
      await s.store.set({ accessToken: 'mutable-B', refreshToken: 'refresh-B' });
    };
    await q.flush(s.client, OWNER, 'fixed-A');
    expect(s.state.received.map((r) => r.auth)).toEqual(['Bearer fixed-A', 'Bearer fixed-A']);
  });
  it('pauses and retains an interrupted request for idempotent retry', async () => {
    const q = freshQueue(),
      s = server();
    const item = await q.enqueue(write(), OWNER);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    s.state.beforeWrite = async () => {
      entered();
      await gate;
    };
    const running = q.flush(s.client, OWNER, 'fixed-A');
    await started;
    const paused = q.pause();
    release();
    await paused;
    expect(await running).toMatchObject({ paused: true, sent: 0, remaining: 1 });
    expect((await q.pending(OWNER))[0]?.idempotencyKey).toBe(item.idempotencyKey);
  });
  it('keeps auth-expired work pending, and preserves permission/conflict failures for correction', async () => {
    const q = freshQueue(),
      s = server();
    await q.enqueue(write('/expired'), OWNER);
    s.state.statuses.set('/expired', 401);
    expect(await q.flush(s.client, OWNER, 'fixed-A')).toMatchObject({
      paused: true,
      failed: 0,
      remaining: 1,
    });
    s.state.statuses.set('/expired', 403);
    await q.enqueue(write('/conflict'), OWNER);
    s.state.statuses.set('/conflict', 409);
    await q.flush(s.client, OWNER, 'fixed-A');
    const failed = await q.failed(OWNER);
    expect(failed.map((r) => r.status)).toEqual([403, 409]);
    await q.retry(failed[1]!.id!, OWNER);
    expect(await q.pending(OWNER)).toHaveLength(0);
    await q.discardFailed(failed[0]!.id!, OTHER);
    expect(await q.failed(OWNER)).toHaveLength(2);
  });
  it('retries transient failures with the same request key and supports explicit discard', async () => {
    const q = freshQueue(),
      s = server();
    const item = await q.enqueue(write('/busy'), OWNER);
    s.state.statuses.set('/busy', 503);
    await q.flush(s.client, OWNER, 'fixed-A');
    const failed = (await q.failed(OWNER))[0]!;
    await q.retry(failed.id!, OWNER);
    expect((await q.pending(OWNER))[0]?.idempotencyKey).toBe(item.idempotencyKey);
    s.state.statuses.delete('/busy');
    await q.flush(s.client, OWNER, 'fixed-A');
    expect(s.state.received[0]?.key).toBe(item.idempotencyKey);
    const discard = await q.enqueue(write(), OWNER);
    await q.discard(discard.id!, OWNER);
    expect(await q.counts(OWNER)).toEqual({ pending: 0, failed: 0 });
  });
  it('survives reload and serializes concurrent flush calls', async () => {
    const name = `reload-${++n}`,
      q = new OfflineQueue(name),
      s = server();
    await q.enqueue(write(), OWNER);
    expect(await new OfflineQueue(name).counts(OWNER)).toEqual({ pending: 1, failed: 0 });
    const [a, b] = await Promise.all([
      q.flush(s.client, OWNER, 'fixed-A'),
      q.flush(s.client, OWNER, 'fixed-A'),
    ]);
    expect(a).toBe(b);
    expect(s.state.received).toHaveLength(1);
  });
});
