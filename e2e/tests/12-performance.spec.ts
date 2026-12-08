import { expect, test, type APIRequestContext } from '@playwright/test';

/**
 * API latency (P20-T04, NFR-PERF-02: reads p95 ≤ 400 ms) for the profile, dashboard and search on the
 * full demo state (1,188 athletes, two years of history). One client in sequence on the end-to-end
 * server: a regression gate for the queries, not the 1,000-user load test, which needs the production
 * database and k6.
 */
const API = process.env.E2E_API_URL ?? 'http://localhost:4100/api/v1';
const SAMPLES = 30;
const P95_MS = 400;

async function tokenFor(request: APIRequestContext, role: string): Promise<string> {
  const personas = (await (await request.get(`${API}/auth/demo/personas`)).json()) as {
    role: string;
    positionId: string;
  }[];
  const p = personas.find((x) => x.role === role)!;
  const res = await request.post(`${API}/auth/demo/login`, { data: { positionId: p.positionId } });
  return ((await res.json()) as { accessToken: string }).accessToken;
}

async function p95(request: APIRequestContext, url: string, token: string): Promise<number> {
  const times: number[] = [];
  for (let i = 0; i < SAMPLES + 2; i++) {
    const t0 = performance.now();
    const res = await request.get(`${API}${url}`, { headers: { authorization: `Bearer ${token}` } });
    const ms = performance.now() - t0;
    expect(res.status(), url).toBe(200);
    if (i >= 2) times.push(ms); // the first two warm the caches
  }
  times.sort((a, b) => a - b);
  return times[Math.ceil(0.95 * times.length) - 1]!;
}

test('profile, dashboard and search answer within the p95 budget', async ({ request }) => {
  test.setTimeout(240_000);
  const coach = await tokenFor(request, 'coach');
  const officer = await tokenFor(request, 'district_officer');
  const state = await tokenFor(request, 'directorate');
  const athletes = (await (
    await request.get(`${API}/athletes?limit=1`, { headers: { authorization: `Bearer ${coach}` } })
  ).json()) as { items?: { id: string }[] } | { id: string }[];
  const first = (Array.isArray(athletes) ? athletes : athletes.items!)[0]!.id;

  const results: Record<string, number> = {
    'athlete profile': await p95(request, `/athletes/${first}/dashboard`, coach),
    'district dashboard': await p95(request, '/dashboards/summary', officer),
    'state dashboard': await p95(request, '/dashboards/summary?level=state', state),
    'search by name': await p95(request, '/search?q=sing', state),
    'search by ID': await p95(request, '/search?q=UPA-25', state),
  };
  for (const [name, ms] of Object.entries(results))
    test.info().annotations.push({ type: 'p95', description: `${name}: ${Math.round(ms)} ms` });
  console.log(
    Object.entries(results)
      .map(([k, v]) => `${k} p95 ${Math.round(v)} ms`)
      .join('\n'),
  );
  for (const [name, ms] of Object.entries(results)) expect(ms, name).toBeLessThanOrEqual(P95_MS);
  // The state summary is cached for a configured couple of minutes, so an earlier visit may have warmed it.
  // Its uncached load, for a period nothing has asked for (last quarter), must still fit the state-scope
  // page budget (NFR-PERF-01: ≤ 4 s).
  const [y, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' })
    .format(new Date())
    .split('-')
    .map(Number);
  const q = Math.floor((m! - 1) / 3); // 0-based current quarter
  const lastQuarter = q === 0 ? `${y! - 1}-Q4` : `${y}-Q${q}`;
  const t0 = performance.now();
  const res = await request.get(`${API}/dashboards/summary?level=state&period=${lastQuarter}`, {
    headers: { authorization: `Bearer ${state}` },
  });
  const stateCold = performance.now() - t0;
  expect(res.status()).toBe(200);
  test.info().annotations.push({
    type: 'cold',
    description: `state dashboard uncached (${lastQuarter}): ${Math.round(stateCold)} ms`,
  });
  console.log(`state dashboard uncached (${lastQuarter}) ${Math.round(stateCold)} ms`);
  expect(stateCold).toBeLessThanOrEqual(4_000);
});
