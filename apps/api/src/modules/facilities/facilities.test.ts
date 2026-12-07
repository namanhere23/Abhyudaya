import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { istToday } from '@khel/core';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
let district: { token: string; scopeId: string };
let otherHead: { token: string };
let head: { token: string; scopeId: string };
let coach: { token: string };

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const inject = (method: string, url: string, token: string, body?: unknown) =>
  h.inject(method as 'GET', `/api/v1${url}`, { token, body });

type Overview = {
  summary: { institutions: number; items: number; poor: number; inspectionsDue: number };
  trend: { period: string; meanIndex: number | null }[];
  institutions: {
    id: string;
    districtId: string;
    poor: number;
    inspectionsDue: number;
    items: { id: string; condition: string; lastInspectedOn: string | null; inspectionDue: boolean }[];
  }[];
};

beforeAll(async () => {
  h = await createHarness();
  const hd = await h.tokenFor('institution_head');
  head = { token: hd.token, scopeId: hd.scopeId! };
  const [x] = await rows<{ districtId: string }>(
    sql`select district_id "districtId" from institutions where id = ${head.scopeId}`,
  );
  const d = await h.tokenFor('district_officer', sql`scope_id = ${x!.districtId}`);
  district = { token: d.token, scopeId: d.scopeId! };
  otherHead = await h.tokenFor(
    'institution_head',
    sql`scope_id in (select id from institutions where district_id <> ${x!.districtId})`,
  );
  coach = await h.tokenFor('coach');
}, 240_000);
afterAll(() => h?.close());

describe('facility monitoring (P17-T04)', () => {
  it('a district sees every active institution in it and nothing else, with consistent totals', async () => {
    const res = await inject('GET', '/facilities/overview', district.token);
    expect(res.statusCode, res.body).toBe(200);
    const o = res.json() as Overview;
    const [n] = await rows<{ n: number }>(
      sql`select count(*)::int n from institutions where district_id = ${district.scopeId} and active`,
    );
    expect(o.summary.institutions).toBe(n!.n);
    expect(o.institutions.every((i) => i.districtId === district.scopeId)).toBe(true);
    expect(o.summary.items).toBe(o.institutions.reduce((a, i) => a + i.items.length, 0));
    expect(o.summary.inspectionsDue).toBe(
      o.institutions.reduce((a, i) => a + i.items.filter((f) => f.inspectionDue).length, 0),
    );
    expect(o.trend).toHaveLength(6);
  });

  it('records inspections: the latest sets the condition, an older one only adds history', async () => {
    const o = (await inject('GET', '/facilities/overview', head.token)).json() as Overview;
    expect(o.institutions.map((i) => i.id)).toEqual([head.scopeId]);
    const item = o.institutions[0]!.items[0]!;
    const today = istToday();
    const res = await inject('POST', `/facilities/${item.id}/inspections`, head.token, {
      inspectedOn: today,
      condition: 'poor',
      notes: 'Track surface cracked',
    });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json().current).toBe(true);
    const old = await inject('POST', `/facilities/${item.id}/inspections`, district.token, {
      inspectedOn: '2020-01-01',
      condition: 'good',
    });
    expect(old.json().current).toBe(false);
    const after = (await inject('GET', '/facilities/overview', head.token)).json() as Overview;
    const now = after.institutions[0]!.items.find((f) => f.id === item.id)!;
    expect(now).toMatchObject({ condition: 'poor', lastInspectedOn: today, inspectionDue: false });
    expect(after.institutions[0]!.poor).toBeGreaterThanOrEqual(1);
    const hist = (await inject('GET', `/facilities/${item.id}/inspections`, head.token)).json() as {
      inspectedOn: string;
    }[];
    expect(hist[0]!.inspectedOn).toBe(today);
    expect(hist.some((x) => x.inspectedOn === '2020-01-01')).toBe(true);
    const [audit] = await rows<{ n: number }>(
      sql`select count(*)::int n from audit_events where action = 'facilities.inspect' and object_id = ${item.id}`,
    );
    expect(audit!.n).toBe(2);
  });

  it('refuses future dates, other institutions and roles without facilities.manage', async () => {
    const o = (await inject('GET', '/facilities/overview', head.token)).json() as Overview;
    const id = o.institutions[0]!.items[0]!.id;
    const body = { inspectedOn: istToday(), condition: 'good' };
    expect(
      (
        await inject('POST', `/facilities/${id}/inspections`, head.token, {
          ...body,
          inspectedOn: '2099-01-01',
        })
      ).statusCode,
    ).toBe(422);
    expect((await inject('POST', `/facilities/${id}/inspections`, otherHead.token, body)).statusCode).toBe(
      404,
    );
    expect((await inject('GET', `/facilities/${id}/inspections`, otherHead.token)).statusCode).toBe(404);
    expect((await inject('POST', `/facilities/${id}/inspections`, coach.token, body)).statusCode).toBe(403);
    const other = (await inject('GET', '/facilities/overview', otherHead.token)).json() as Overview;
    expect(other.institutions.some((i) => i.id === head.scopeId)).toBe(false);
  });
});
