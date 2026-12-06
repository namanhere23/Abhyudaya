import { ApiClient, MemoryTokenStore } from '@khel/api-client';
import type { MeResponse } from '@khel/core';

type Handler = (
  body: unknown,
  url: URL,
) => { status: number; body?: unknown } | Promise<{ status: number; body?: unknown }>;

/** A real ApiClient over a scripted fetch, so tests exercise the same client code as the app. */
export function fakeApi(routes: Record<string, Handler>, opts: { signedIn?: boolean } = {}) {
  const store = new MemoryTokenStore();
  if (opts.signedIn) void store.set({ accessToken: 'access', refreshToken: 'refresh-token-0123456789' });
  const calls: { method: string; path: string; body: unknown }[] = [];
  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path, body });
    const h = routes[`${method} ${path}`];
    if (!h)
      return new Response(JSON.stringify({ type: '/problems/not-found', title: 'Not found', status: 404 }), {
        status: 404,
        headers: { 'content-type': 'application/problem+json' },
      });
    const r = await h(body, url);
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  };
  const client = new ApiClient({ baseUrl: 'http://test.local', store, fetch: fetchImpl as typeof fetch });
  return { client, store, calls };
}

export function meFor(
  role: MeResponse['position']['role'],
  capabilities: Record<string, string>,
  demo = false,
): MeResponse {
  const position = {
    id: '0190a000-0000-7000-8000-000000000001',
    title: `Test ${role}`,
    titleHi: null,
    role,
    scopeLevel: 'state' as const,
    scopeId: null,
  };
  return {
    user: {
      id: '0190a000-0000-7000-8000-000000000002',
      displayName: 'Meera Rao',
      displayNameHi: 'मीरा राव',
      phone: null,
      email: null,
      preferredLang: 'en',
    },
    position,
    positions: [position],
    capabilities,
    demo,
  };
}
