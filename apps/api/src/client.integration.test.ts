import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ApiClient, ApiError, MemoryTokenStore } from '@khel/api-client';
import { createHarness, type Harness } from './test/harness';

/** The shared client (used by web and mobile) against the real API, through Fastify's inject. */
let h: Harness;
beforeAll(async () => (h = await createHarness()));
afterAll(() => h.close());

const injectFetch = (app: Harness['app']): typeof fetch =>
  (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const res = await app.inject({
      method: (init?.method ?? 'GET') as 'GET',
      url: url.pathname + url.search,
      headers: init?.headers as Record<string, string>,
      payload: init?.body as string | undefined,
    });
    return new Response(res.statusCode === 204 || res.statusCode === 304 ? null : res.body, {
      status: res.statusCode,
      headers: res.headers as Record<string, string>,
    });
  }) as typeof fetch;

describe('api-client ↔ API contract', () => {
  it('signs in with OTP, renews an expired access token transparently and signs out', async () => {
    const store = new MemoryTokenStore();
    const client = new ApiClient({ baseUrl: 'http://localhost', store, fetch: injectFetch(h.app) });
    const sent = await client.auth.requestOtp('9000000001');
    const session = await client.auth.verifyOtp({ phone: '9000000001', code: sent.demoCode! });
    expect(session.position.role).toBe('coach');

    store.set({ accessToken: 'expired.or.garbage', refreshToken: session.refreshToken });
    const me = await client.auth.me();
    expect(me.user.displayName).toBe('Sunita Yadav');
    expect(store.get()!.refreshToken).not.toBe(session.refreshToken);

    await client.auth.logout();
    expect(store.get()).toBeNull();
    const err = await client.auth.me().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(401);
  });

  it('demo persona sign-in works through the client', async () => {
    const client = new ApiClient({
      baseUrl: 'http://localhost',
      store: new MemoryTokenStore(),
      fetch: injectFetch(h.app),
    });
    const personas = await client.auth.demoPersonas();
    const officer = personas.find((p) => p.role === 'directorate')!;
    await client.auth.demoLogin(officer.positionId);
    expect((await client.auth.me()).position.role).toBe('directorate');
  });
});
