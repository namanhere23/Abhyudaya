import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { uuidv7 } from '@khel/core';
import { AUTHENTICATED, PUBLIC } from './policy/types';
import { createHarness, type Harness } from './test/harness';

/**
 * Security sweep (P20-T05): every registered /api/v1 route, not a hand-picked sample, is called as an
 * anonymous caller, as the least-privileged role and with hostile input. New routes are covered as soon
 * as they are registered.
 */
let h: Harness;
const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;

/** Fills every path parameter (`:id`, `:key`, …) with the given value. */
const fill = (url: string, value: string) => url.replace(/:[A-Za-z]+/g, value);
const routes = () => h.app.routeInventory.filter((r) => r.method !== 'OPTIONS');
const WRITE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

beforeAll(async () => (h = await createHarness()), 180_000);
afterAll(() => h?.close());

describe('security sweep over every route (P20-T05)', () => {
  it('knows every route and each one declares a permission', () => {
    expect(routes().length).toBeGreaterThan(200);
    for (const r of routes()) expect(r.permission, `${r.method} ${r.url}`).toBeTruthy();
  });

  it('refuses an anonymous caller on every route that is not public, before reading the input', async () => {
    const leaks: string[] = [];
    for (const r of routes()) {
      if (r.permission === PUBLIC) continue;
      const res = await h.inject(r.method as 'GET', fill(r.url, uuidv7()), {
        body: WRITE.has(r.method) && r.method !== 'DELETE' ? {} : undefined,
      });
      if (res.statusCode !== 401) leaks.push(`${r.method} ${r.url} → ${res.statusCode}`);
    }
    expect(leaks).toEqual([]);
  }, 180_000);

  it('refuses the athlete role every route whose capability it does not hold', async () => {
    const athlete = await h.tokenFor('athlete');
    const policy = h.app.services.policy;
    const leaks: string[] = [];
    let checked = 0;
    for (const r of routes()) {
      if (r.permission === PUBLIC || r.permission === AUTHENTICATED) continue;
      const caps = r.permission.split('|');
      const held = await Promise.all(caps.map((c) => policy.ruleFor('athlete', c)));
      if (held.some(Boolean)) continue;
      checked++;
      const res = await h.inject(r.method as 'GET', fill(r.url, uuidv7()), {
        token: athlete.token,
        body: WRITE.has(r.method) && r.method !== 'DELETE' ? {} : undefined,
      });
      if (res.statusCode !== 403) leaks.push(`${r.method} ${r.url} → ${res.statusCode}`);
    }
    expect(checked).toBeGreaterThan(100);
    expect(leaks).toEqual([]);
  }, 180_000);

  it("never shows another district's athlete on any athlete route", async () => {
    const [a] = await rows<{ id: string; districtId: string }>(sql`
      select a.id, i.district_id "districtId" from athletes a
      join institutions i on i.id = a.primary_institution_id where a.deleted_at is null limit 1`);
    const [m] = await rows<{ code: string }>(sql`select code from metric_definitions limit 1`);
    const outsider = await h.tokenFor('district_officer', sql`scope_id <> ${a!.districtId}`);
    const leaks: string[] = [];
    const athleteRoutes = routes().filter((r) => r.method === 'GET' && /\/athletes\/:id(\/|$)/.test(r.url));
    expect(athleteRoutes.length).toBeGreaterThan(10);
    for (const r of athleteRoutes) {
      // Nested routes (for example a replay file) also need valid resource IDs
      // to exercise the scope check instead of failing parameter validation.
      const url = fill(r.url.replace(':id', a!.id).replace(':code', m!.code), uuidv7());
      const res = await h.inject('GET', url, { token: outsider.token });
      if (![403, 404].includes(res.statusCode)) leaks.push(`${r.url} → ${res.statusCode}`);
    }
    expect(leaks).toEqual([]);
  }, 180_000);

  it('answers hostile input with a 4xx, never a server error, and pollutes no prototype', async () => {
    const admin = await h.tokenFor('mis_admin');
    // Routes that start long jobs, wipe data or end the session are left out of the body fuzzing.
    const skip = /\/auth\/|\/admin\/demo|\/run($|\?)|\/refit|\/analytics\/run/;
    const bodies: unknown[] = [
      [null],
      "' OR 1=1; drop table athletes; --",
      JSON.parse('{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}'),
      { id: 'x'.repeat(10_000), name: { $ne: null }, date: '2026-02-30', n: 1e308 },
    ];
    const params = ["' OR '1'='1", '..%2F..%2Fetc%2Fpasswd', '%00', 'x'.repeat(300)];
    const failures: string[] = [];
    for (const r of routes()) {
      if (skip.test(r.url)) continue;
      if (r.url.includes(':'))
        for (const p of params) {
          const res = await h.inject(r.method as 'GET', fill(r.url, encodeURIComponent(p)), {
            token: admin.token,
            body: WRITE.has(r.method) && r.method !== 'DELETE' ? {} : undefined,
          });
          if (res.statusCode >= 500) failures.push(`${r.method} ${r.url} [${p}] → ${res.statusCode}`);
        }
      if (r.method === 'GET' || r.method === 'DELETE') continue;
      for (const body of bodies) {
        const res = await h.inject(r.method as 'POST', fill(r.url, uuidv7()), { token: admin.token, body });
        if (res.statusCode >= 500)
          failures.push(`${r.method} ${r.url} ${JSON.stringify(body).slice(0, 30)} → ${res.statusCode}`);
      }
    }
    expect(failures).toEqual([]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  }, 600_000);

  it('sends security headers, on errors too', async () => {
    const { token } = await h.tokenFor('coach');
    for (const res of [
      await h.inject('GET', '/api/v1/me', { token }),
      await h.inject('GET', '/api/v1/me'),
      await h.inject('GET', '/api/v1/health'),
    ]) {
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-frame-options']).toBe('DENY');
      expect(res.headers['referrer-policy']).toBe('no-referrer');
      expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
      expect(res.headers['cache-control']).toMatch(/no-store|no-cache/);
      expect(String(res.body)).not.toMatch(/at .+\.ts:\d+/); // no stack traces
    }
  });
});
