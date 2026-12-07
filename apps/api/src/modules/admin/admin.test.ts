import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { sql } from 'drizzle-orm';
import { istToday } from '@khel/core';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
let admin: { token: string; userId: string };

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const call = (method: string, url: string, token: string, body?: unknown) =>
  h.inject(method as 'GET', `/api/v1${url}`, { token, body });

beforeAll(async () => {
  h = await createHarness();
  admin = await h.tokenFor('mis_admin');
}, 240_000);
afterAll(() => h?.close());

describe('audit viewer (P19-T06)', () => {
  it('filters by action prefix and IST dates, names the actor, and verifies the chain', async () => {
    const change = await call('PUT', '/admin/config/portal.settings', admin.token, {
      value: { wellnessInstitutionTypes: ['coe', 'sports_hostel'], upcomingDays: 45, upcomingLimit: 5 },
      reason: 'Hostels start wellness check-ins',
    });
    expect(change.statusCode, change.body).toBe(200);

    const today = istToday();
    const found = await call('GET', `/admin/audit?action=config.&from=${today}&to=${today}`, admin.token);
    expect(found.statusCode, found.body).toBe(200);
    const events = found.json() as { action: string; objectId: string; actorName: string | null }[];
    expect(events.every((e) => e.action.startsWith('config.'))).toBe(true);
    const mine = events.find((e) => e.objectId === 'portal.settings')!;
    expect(mine.actorName).toBeTruthy();

    const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    expect((await call('GET', `/admin/audit?from=${tomorrow}`, admin.token)).json()).toEqual([]);
    // A wildcard in the filter is matched literally.
    expect((await call('GET', '/admin/audit?action=%25', admin.token)).json()).toEqual([]);

    const auditor = await h.tokenFor('auditor');
    expect((await call('GET', '/admin/audit?limit=5', auditor.token)).statusCode).toBe(200);
    const verify = await call('GET', '/admin/audit/verify', auditor.token);
    expect(verify.json()).toMatchObject({ ok: true, brokenAtSeq: null });
    expect((await call('GET', '/admin/audit', (await h.tokenFor('coach')).token)).statusCode).toBe(403);
  });
});

describe('full export and demo reset (P19-T07)', () => {
  it('zips every table as CSV with a manifest, leaving secrets out', async () => {
    const res = await call('GET', '/admin/export/full', admin.token);
    expect(res.statusCode, res.body.slice(0, 300)).toBe(200);
    expect(res.headers['content-type']).toBe('application/zip');
    expect(String(res.headers['content-disposition'])).toMatch(/khel-pragati-export-\d{8}-\d{6}\.zip/);

    const zip = await JSZip.loadAsync(res.rawPayload);
    const manifest = JSON.parse(await zip.file('manifest.json')!.async('string')) as {
      tables: { name: string; file: string; rows: number; columns: { name: string; type: string }[] }[];
    };
    const names = manifest.tables.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(['athletes', 'results', 'consents', 'audit_events']));
    expect(names).not.toContain('otp_codes');
    expect(names).not.toContain('refresh_tokens');
    for (const t of manifest.tables) expect(zip.file(t.file), t.file).toBeTruthy();

    const users = manifest.tables.find((t) => t.name === 'users')!;
    expect(users.columns.map((c) => c.name)).not.toContain('password_hash');
    const athletes = manifest.tables.find((t) => t.name === 'athletes')!;
    const [{ n }] = (await rows<{ n: number }>(sql`select count(*)::int n from athletes`)) as [{ n: number }];
    expect(athletes.rows).toBe(n);
    const csv = await zip.file('tables/athletes.csv')!.async('string');
    expect(csv.split('\r\n')[0]).toBe(athletes.columns.map((c) => c.name).join(','));
    expect(athletes.columns.find((c) => c.name === 'consent_purposes')?.type).toBe('jsonb');

    const [audit] = await rows<{ details: { tables: number } }>(
      sql`select details from audit_events where action = 'export.full' order by seq desc limit 1`,
    );
    expect(audit!.details.tables).toBe(manifest.tables.length);

    const officer = await h.tokenFor('district_officer');
    expect((await call('GET', '/admin/export/full', officer.token)).statusCode).toBe(403);
  });

  it('resets demo data only in demo mode', async () => {
    const env = h.app.services.env as { DEMO_MODE: boolean };
    env.DEMO_MODE = false;
    try {
      expect((await call('POST', '/admin/demo/reset', admin.token)).statusCode).toBe(404);
    } finally {
      env.DEMO_MODE = true;
    }
    const [{ n: before }] = (await rows<{ n: number }>(
      sql`select count(*)::int n from athletes where is_demo`,
    )) as [{ n: number }];
    const res = await call('POST', '/admin/demo/reset', admin.token);
    expect(res.statusCode, res.body.slice(0, 300)).toBe(200);
    expect(res.json().removed.athletes).toBe(before);
    const [{ n: after }] = (await rows<{ n: number }>(
      sql`select count(*)::int n from athletes where is_demo`,
    )) as [{ n: number }];
    expect(after).toBeGreaterThan(0);
    // Reference data is untouched.
    const [{ n: sports }] = (await rows<{ n: number }>(sql`select count(*)::int n from sports`)) as [
      { n: number },
    ];
    expect(sports).toBeGreaterThan(0);
    expect((await h.inject('GET', '/api/v1/auth/demo/personas')).statusCode).toBe(200);
  }, 240_000);
});
