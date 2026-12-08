import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { sql } from 'drizzle-orm';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
let head: { token: string; scopeId: string };
let district: { token: string; scopeId: string; userId: string };
let otherDistrict: { token: string; scopeId: string | null };
let state: { token: string; userId: string };

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const inject = (method: string, url: string, token: string, body?: unknown) =>
  h.inject(method as 'GET', `/api/v1${url}`, { token, body });
const request = (token: string, body: Record<string, unknown>) => inject('POST', '/exports', token, body);
const csvIds = (text: string) =>
  text
    .replace(/^\uFEFF/, '')
    .split('\r\n')
    .slice(2)
    .filter(Boolean)
    .map((l) => l.split(',')[0]!);

/** Athletes the district officer may see: enrolled (or primarily placed) in the district. */
const inDistrict = async (districtId: string) =>
  new Set(
    (
      await rows<{ h: string }>(sql`
        select distinct a.human_id h from athletes a
        left join enrolments e on e.athlete_id = a.id and e.deleted_at is null
        join institutions i on i.id in (a.primary_institution_id, e.institution_id)
        where i.district_id = ${districtId}`)
    ).map((r) => r.h),
  );

beforeAll(async () => {
  h = await createHarness();
  const hd = await h.tokenFor('institution_head');
  head = { token: hd.token, scopeId: hd.scopeId! };
  const [x] = await rows<{ districtId: string }>(
    sql`select district_id "districtId" from institutions where id = ${head.scopeId}`,
  );
  const d = await h.tokenFor('district_officer', sql`scope_id = ${x!.districtId}`);
  district = { token: d.token, scopeId: d.scopeId!, userId: d.userId };
  otherDistrict = await h.tokenFor('district_officer', sql`scope_id <> ${x!.districtId}`);
  const st = await h.tokenFor('directorate');
  state = { token: st.token, userId: st.userId };
}, 240_000);
afterAll(() => h?.close());

describe('exports within scope (P17-T07)', () => {
  it('a CSV export carries the watermark and only athletes in scope', async () => {
    const res = await request(district.token, { dataset: 'athletes', format: 'csv', lang: 'hi' });
    expect(res.statusCode, res.body).toBe(201);
    const ex = res.json() as { id: string; status: string; rowCount: number };
    expect(ex.status).toBe('approved');
    const file = await inject('GET', `/exports/${ex.id}/file`, district.token);
    expect(file.statusCode, file.body).toBe(200);
    expect(file.headers['content-type']).toContain('text/csv');
    const text = file.body;
    const [first, header] = text.replace(/^\uFEFF/, '').split('\r\n');
    expect(first).toMatch(
      new RegExp(`^# Abhyudaya export ${ex.id} by .+ at \\d{2}-\\d{2}-\\d{4} \\d{2}:\\d{2} IST`),
    );
    expect(header).toContain('राज्य खिलाड़ी आईडी');
    const ids = csvIds(text);
    expect(ids.length).toBe(ex.rowCount);
    expect(ids.length).toBeGreaterThan(0);
    const allowed = await inDistrict(district.scopeId);
    for (const id of ids) expect(allowed.has(id), id).toBe(true);
    // Downloading again returns the same stored file.
    expect((await inject('GET', `/exports/${ex.id}/file`, district.token)).body).toBe(text);
    const [audit] = await rows<{ n: number }>(sql`
      select count(*)::int n from audit_events where object_id = ${ex.id}
        and action in ('exports.request', 'exports.download')`);
    expect(audit!.n).toBe(3);
  });

  it('a filter naming another district returns nothing, never its rows', async () => {
    const [foreign] = await rows<{ id: string }>(
      sql`select id from institutions where district_id = ${otherDistrict.scopeId} limit 1`,
    );
    const res = await request(district.token, {
      dataset: 'athletes',
      filters: { institutionId: foreign!.id },
    });
    expect(res.json().rowCount).toBe(0);
    const file = await inject('GET', `/exports/${res.json().id}/file`, district.token);
    expect(csvIds(file.body)).toEqual([]);
    expect((await inject('GET', `/exports/${res.json().id}/file`, otherDistrict.token)).statusCode).toBe(404);
  });

  it('an Excel export of results: watermark row, localised header, rows in scope', async () => {
    const res = await request(head.token, { dataset: 'results', format: 'xlsx' });
    expect(res.statusCode, res.body).toBe(201);
    const file = await inject('GET', `/exports/${res.json().id}/file`, head.token);
    expect(file.statusCode).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(file.rawPayload as unknown as ArrayBuffer);
    const ws = wb.worksheets[0]!;
    expect(String(ws.getRow(1).getCell(1).value)).toContain(`Abhyudaya export ${res.json().id}`);
    expect(ws.getRow(2).getCell(1).value).toBe('State Athlete ID');
    expect(wb.subject).toContain('Restricted');
    const allowed = new Set(
      (
        await rows<{ h: string }>(sql`
          select distinct a.human_id h from athletes a join enrolments e on e.athlete_id = a.id
          where e.institution_id = ${head.scopeId}
          union select human_id from athletes where primary_institution_id = ${head.scopeId}`)
      ).map((r) => r.h),
    );
    expect(ws.rowCount).toBeGreaterThan(2);
    for (let i = 3; i <= ws.rowCount; i++)
      expect(allowed.has(String(ws.getRow(i).getCell(1).value))).toBe(true);
  });

  it('a dashboard table exports the same children as the dashboard', async () => {
    const res = await request(district.token, {
      dataset: 'dashboard',
      filters: { level: 'district', id: district.scopeId },
    });
    const file = await inject('GET', `/exports/${res.json().id}/file`, district.token);
    const dash = (await inject('GET', '/dashboards/summary', district.token)).json() as {
      children: unknown[];
    };
    expect(csvIds(file.body)).toHaveLength(dash.children.length);
    const bad = await request(district.token, { dataset: 'dashboard', filters: { level: 'state' } });
    expect((await inject('GET', `/exports/${bad.json().id}/file`, district.token)).statusCode).toBe(403);
  });
});

describe('Directorate approval above the limit', () => {
  it('a large athlete export waits for approval, notifies, then downloads', async () => {
    const automatic = await request(district.token, { dataset: 'athletes' });
    expect(automatic.json().status).toBe('approved');
    await h.app.services.config.set('privacy.export_max_rows_without_approval', 2, 'test', null);
    expect(await h.app.services.config.get('exports.settings')).toEqual({ approvalRows: 2, maxRows: 50000 });
    try {
      expect((await inject('GET', `/exports/${automatic.json().id}/file`, district.token)).statusCode).toBe(
        422,
      );
      expect((await request(district.token, { dataset: 'athletes' })).statusCode).toBe(422);
      const res = await request(district.token, { dataset: 'athletes', reason: 'District talent census' });
      expect(res.statusCode, res.body).toBe(201);
      const ex = res.json() as { id: string; status: string };
      expect(ex.status).toBe('pending');
      expect((await inject('GET', `/exports/${ex.id}/file`, district.token)).statusCode).toBe(422);
      const [note] = await rows<{ n: number }>(sql`
        select count(*)::int n from notifications where user_id = ${state.userId} and template = 'export_pending'`);
      expect(note!.n).toBeGreaterThanOrEqual(1);
      expect((await inject('GET', '/exports/pending', district.token)).statusCode).toBe(403);
      const pending = (await inject('GET', '/exports/pending', state.token)).json() as { id: string }[];
      expect(pending.map((p) => p.id)).toContain(ex.id);
      expect(
        (await inject('POST', `/exports/${ex.id}/decision`, district.token, { decision: 'approve' }))
          .statusCode,
      ).toBe(403);
      const ok = await inject('POST', `/exports/${ex.id}/decision`, state.token, {
        decision: 'approve',
        note: 'For the census',
      });
      expect(ok.json().status).toBe('approved');
      expect(
        (await inject('POST', `/exports/${ex.id}/decision`, state.token, { decision: 'reject' })).statusCode,
      ).toBe(404);
      expect((await inject('GET', `/exports/${ex.id}/file`, district.token)).statusCode).toBe(200);
      expect((await inject('GET', `/exports/${ex.id}/file`, state.token)).statusCode).toBe(404);
      const [told] = await rows<{ n: number }>(sql`
        select count(*)::int n from notifications where user_id = ${district.userId} and template = 'export_decided'
          and channel = 'in_app'`);
      expect(told!.n).toBe(1);

      const rej = await request(district.token, { dataset: 'results', reason: 'Check' });
      await inject('POST', `/exports/${rej.json().id}/decision`, state.token, {
        decision: 'reject',
        note: 'Too broad',
      });
      expect((await inject('GET', `/exports/${rej.json().id}/file`, district.token)).statusCode).toBe(422);

      // The Directorate's own exports need no approval.
      expect((await request(state.token, { dataset: 'athletes' })).json().status).toBe('approved');
      await h.app.services.config.set('exports.settings', { approvalRows: 2, maxRows: 1 }, 'test', null);
      expect((await request(state.token, { dataset: 'athletes' })).statusCode).toBe(422);
    } finally {
      await h.app.services.config.set(
        'exports.settings',
        { approvalRows: 1000, maxRows: 50000 },
        'test',
        null,
      );
    }
    expect(await h.app.services.config.getNumber('privacy.export_max_rows_without_approval')).toBe(1000);
    const mine = (await inject('GET', '/exports', district.token)).json() as { status: string }[];
    expect(mine.map((m) => m.status)).toContain('rejected');
  });

  it('roles without data.export cannot export', async () => {
    const coachless = await h.tokenFor('athlete');
    expect((await request(coachless.token, { dataset: 'athletes' })).statusCode).toBe(403);
  });
});
