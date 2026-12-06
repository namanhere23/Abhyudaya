import { describe, expect, it } from 'vitest';
import { ApiClient, MemoryTokenStore } from '@khel/api-client';
import { OfflineQueue } from './offline-queue';

let n = 0;
const freshQueue = () => new OfflineQueue(`test-queue-${++n}`);

/** A server that can be switched offline and records what it received, in order. */
function server() {
  const state = {
    online: false,
    received: [] as { path: string; body: unknown; key: string | null }[],
    reject: new Set<string>(),
  };
  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!state.online) throw new TypeError('Failed to fetch');
    const path = new URL(String(input)).pathname.replace('/api/v1', '');
    const headers = init?.headers as Record<string, string>;
    if (state.reject.has(path)) {
      return new Response(
        JSON.stringify({
          type: '/problems/validation',
          title: 'Invalid',
          status: 400,
          detail: 'Score out of range',
        }),
        { status: 400 },
      );
    }
    state.received.push({
      path,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      key: headers['idempotency-key'] ?? null,
    });
    return new Response(JSON.stringify({ ok: true }), { status: 201 });
  };
  const store = new MemoryTokenStore();
  store.set({ accessToken: 'a', refreshToken: 'refresh-token-0123456789' });
  return {
    state,
    client: new ApiClient({ baseUrl: 'http://x.local', store, fetch: fetchImpl as typeof fetch }),
  };
}

describe('OfflineQueue', () => {
  it('keeps writes made offline and sends them in order, with idempotency keys, when back online', async () => {
    const q = freshQueue();
    const s = server();
    await q.enqueue({ method: 'POST', path: '/attendance', body: { n: 1 }, label: 'Attendance 1' });
    await q.enqueue({ method: 'POST', path: '/attendance', body: { n: 2 }, label: 'Attendance 2' });
    await q.enqueue({ method: 'PUT', path: '/sessions/9', body: { n: 3 }, label: 'Session 9' });

    const offline = await q.flush(s.client);
    expect(offline).toMatchObject({ sent: 0, offline: true, remaining: 3 });
    expect((await q.pending())[0]!.attempts).toBe(1);

    s.state.online = true;
    const result = await q.flush(s.client);
    expect(result).toMatchObject({ sent: 3, failed: 0, remaining: 0, offline: false });
    expect(s.state.received.map((r) => (r.body as { n: number }).n)).toEqual([1, 2, 3]);
    expect(s.state.received.every((r) => r.key && r.key.length > 20)).toBe(true);
    expect(new Set(s.state.received.map((r) => r.key)).size).toBe(3);
  });

  it('moves a write the server refuses to the failed list and carries on with the rest', async () => {
    const q = freshQueue();
    const s = server();
    s.state.online = true;
    s.state.reject.add('/results');
    await q.enqueue({ method: 'POST', path: '/results', body: { score: 999 }, label: 'Result' });
    await q.enqueue({ method: 'POST', path: '/attendance', body: { n: 1 }, label: 'Attendance' });
    const r = await q.flush(s.client);
    expect(r).toMatchObject({ sent: 1, failed: 1, remaining: 0 });
    const failed = await q.failed();
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({ path: '/results', status: 400, label: 'Result' });
    expect(await q.counts()).toEqual({ pending: 0, failed: 1 });
    await q.discardFailed(failed[0]!.id!);
    expect(await q.counts()).toEqual({ pending: 0, failed: 0 });
  });

  it('runs one flush at a time and notifies subscribers', async () => {
    const q = freshQueue();
    const s = server();
    s.state.online = true;
    let events = 0;
    q.subscribe(() => events++);
    await q.enqueue({ method: 'POST', path: '/attendance', body: { n: 1 }, label: 'A' });
    const [a, b] = await Promise.all([q.flush(s.client), q.flush(s.client)]);
    expect(a).toBe(b);
    expect(s.state.received).toHaveLength(1);
    expect(events).toBeGreaterThanOrEqual(2);
  });

  it('survives a reload: a new queue object over the same database sees the pending writes', async () => {
    const name = `test-queue-persist-${++n}`;
    await new OfflineQueue(name).enqueue({ method: 'POST', path: '/attendance', body: {}, label: 'A' });
    expect(await new OfflineQueue(name).counts()).toEqual({ pending: 1, failed: 0 });
  });
});
