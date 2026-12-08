import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import { istToday, periodOf, previousPeriod, uuidv7 } from '@khel/core';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
let state: { token: string };
let district: { token: string; scopeId: string };
let otherDistrict: { token: string; scopeId: string | null };
let head: { token: string; scopeId: string };
let coach: { token: string; userId: string };
let athlete: { token: string };
let home: { districtId: string; divisionId: string };

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const inject = (method: string, url: string, token: string, body?: unknown) =>
  h.inject(method as 'GET', `/api/v1${url}`, { token, body });

type Summary = {
  node: { level: string; id: string | null };
  path: { level: string; id: string | null; name: string }[];
  childLevel: string;
  period: { key: string; from: string; to: string };
  previousPeriod: { key: string };
  kpis: {
    code: string;
    value: number | null;
    previous: number | null;
    definitionEn: string;
    definitionHi: string;
  }[];
  children: {
    id: string;
    athletes: number;
    tested: number;
    withStatus: number;
    stalled: number;
    attendanceRate: number | null;
  }[];
  statusMix: Record<string, number>;
  trends: { period: string; attendanceRate: number | null }[];
  relativeAge: Record<string, number>;
  map: { districts: { id: string; athletes: number }[]; breaks: { testCoverage: number[] } } | null;
  institution: { untested: number; facilities: { items: number } } | null;
};
const summary = async (token: string, qs = '') => {
  const res = await inject('GET', `/dashboards/summary${qs}`, token);
  expect(res.statusCode, res.body).toBe(200);
  return res.json() as Summary;
};
const kpi = (s: Summary, code: string) => s.kpis.find((k) => k.code === code)?.value;

/** Athletes enrolled on a day, counted independently of the dashboard code. */
const enrolledOn = async (on: string, where = sql`true`) => {
  const [r] = await rows<{ n: number }>(sql`
    select count(distinct e.athlete_id)::int n from enrolments e
    join athletes a on a.id = e.athlete_id and a.deleted_at is null
    join institutions i on i.id = e.institution_id
    join districts d on d.id = i.district_id
    where e.deleted_at is null and e.start_on <= ${on}::date and (e.end_on is null or e.end_on >= ${on}::date)
      and ${where}`);
  return r!.n;
};

beforeAll(async () => {
  h = await createHarness();
  await h.app.services.analyticsRunner.runAll({ asOf: istToday() });
  state = await h.tokenFor('directorate');
  const hd = await h.tokenFor('institution_head');
  head = { token: hd.token, scopeId: hd.scopeId! };
  const [x] = await rows<{ districtId: string; divisionId: string }>(sql`
    select i.district_id "districtId", d.division_id "divisionId" from institutions i
    join districts d on d.id = i.district_id where i.id = ${head.scopeId}`);
  home = x!;
  const d = await h.tokenFor('district_officer', sql`scope_id = ${home.districtId}`);
  district = { token: d.token, scopeId: d.scopeId! };
  otherDistrict = await h.tokenFor('district_officer', sql`scope_id <> ${home.districtId}`);
  const [c] = await rows<{ positionId: string; userId: string }>(sql`
    select p.id "positionId", c.user_id "userId" from coaches c
    join positions p on p.holder_user_id = c.user_id and p.role = 'coach' and p.is_active
    join squad_coaches sc on sc.coach_id = c.id and sc.deleted_at is null and sc.valid_to is null
    where c.active limit 1`);
  coach = { token: await h.tokenForPosition(c!.positionId), userId: c!.userId };
  athlete = await h.tokenFor('athlete');
}, 240_000);
afterAll(() => h?.close());

describe('aggregation (P17-T01)', () => {
  it('state totals reconcile with athlete counts, and children add up to the total', async () => {
    const t0 = Date.now();
    const s = await summary(state.token);
    expect(Date.now() - t0).toBeLessThan(20_000);
    expect(s.node.level).toBe('state');
    expect(s.childLevel).toBe('division');
    expect(s.path).toHaveLength(1);
    const today = istToday();
    expect(s.period.key).toBe(periodOf('month', today).key);
    expect(s.period.to).toBe(today);
    expect(kpi(s, 'athletes_active')).toBe(await enrolledOn(today));
    expect(s.children.reduce((a, c) => a + c.athletes, 0)).toBe(kpi(s, 'athletes_active'));
    expect(Object.values(s.statusMix).reduce((a, b) => a + b, 0)).toBe(kpi(s, 'athletes_active'));
    expect(Object.values(s.relativeAge).reduce((a, b) => a + b, 0)).toBe(kpi(s, 'athletes_active'));
    const tested = s.children.reduce((a, c) => a + c.tested, 0);
    expect(tested).toBeGreaterThan(0);
    expect(kpi(s, 'test_coverage')).toBeCloseTo(tested / kpi(s, 'athletes_active')!, 6);
    const withStatus = s.children.reduce((a, c) => a + c.withStatus, 0);
    const stalled = s.children.reduce((a, c) => a + c.stalled, 0);
    expect(withStatus).toBeGreaterThan(0);
    // The test demo's sessions end before this month: last month's attendance is the one with marks.
    expect(s.kpis.find((k) => k.code === 'attendance_rate')!.previous).toBeGreaterThan(0);
    expect(kpi(s, 'dq_score')).not.toBeNull();
    if (withStatus) expect(kpi(s, 'stalled_rate')).toBeCloseTo(stalled / withStatus, 6);
    expect(s.trends).toHaveLength(6);
    expect(s.trends.at(-1)!.period).toBe(s.period.key);
    expect(s.map!.districts.reduce((a, d) => a + d.athletes, 0)).toBe(kpi(s, 'athletes_active'));
    expect(s.map!.breaks.testCoverage.length).toBeLessThanOrEqual(4);
  }, 60_000);

  it('KPI tiles carry bilingual definitions with settings filled in, and the previous period', async () => {
    const s = await summary(state.token, '?period=2026-Q3');
    expect(s.period).toMatchObject({ key: '2026-Q3', from: '2026-07-01', to: '2026-09-30' });
    expect(s.previousPeriod.key).toBe('2026-Q2');
    const cov = s.kpis.find((k) => k.code === 'test_coverage')!;
    expect(cov.definitionEn).toContain('120 days');
    expect(cov.definitionHi).toContain('120');
    expect(cov.definitionEn).not.toContain('{{');
    const prior = await summary(state.token, '?period=2026-Q2');
    expect(s.kpis.find((k) => k.code === 'athletes_active')!.previous).toBe(kpi(prior, 'athletes_active'));
    expect(kpi(s, 'athletes_active')).toBe(await enrolledOn('2026-09-30'));
  }, 60_000);

  it('serves the state view from memory for the configured seconds, and recomputes after', async () => {
    const svc = h.app.services.dashboards;
    const build = vi.spyOn(svc, 'build');
    const t0 = new Date();
    const later = (s: number) => new Date(t0.getTime() + s * 1000);
    const { cacheSeconds } = await svc.settings();
    expect(cacheSeconds).toBeGreaterThan(0);
    // Start past anything earlier tests cached through the routes.
    const b = cacheSeconds! * 2 + 5;
    const me = (await h.app.services.tokens.verify(state.token))!;
    try {
      const first = await svc.summary(me, { level: 'state' }, later(b));
      const again = await svc.summary(me, { level: 'state' }, later(b + cacheSeconds! - 1));
      expect(again).toBe(first);
      expect(build).toHaveBeenCalledTimes(1);
      await svc.summary(me, { level: 'state' }, later(b + cacheSeconds! + 1));
      expect(build).toHaveBeenCalledTimes(2);
      // A district view is always computed live.
      await svc.summary(me, { level: 'district', id: home.districtId }, later(b));
      await svc.summary(me, { level: 'district', id: home.districtId }, later(b + 1));
      expect(build).toHaveBeenCalledTimes(4);
    } finally {
      build.mockRestore();
    }
  }, 120_000);

  it('rejects malformed and future periods', async () => {
    for (const p of ['2026-13', 'Q3-2026', '2027-01'])
      expect((await inject('GET', `/dashboards/summary?period=${p}`, state.token)).statusCode, p).toBe(422);
  });
});

describe('district, institution and squad views and scope (P17-T02, T03)', () => {
  it('reflects a changed attendance mark immediately in the district quarter, its trend and the right institution', async () => {
    const [mark] = await rows<{ id: string; institution: string; day: string }>(sql`
      select at.id, q.institution_id institution, ts.session_date::text as "day"
      from attendance at join training_sessions ts on ts.id = at.session_id
      join squads q on q.id = ts.squad_id join institutions i on i.id = q.institution_id
      where i.district_id = ${district.scopeId} and at.status = 'present'
        and at.deleted_at is null and ts.deleted_at is null and ts.session_date <= current_date
      order by ts.session_date desc limit 1`);
    expect(mark).toBeDefined();
    const period = periodOf('quarter', mark!.day).key;
    const read = () => summary(district.token, '?period=' + period);
    const before = await read();
    try {
      await h.handle.db.execute(sql`update attendance set status = 'absent' where id = ${mark!.id}`);
      const after = await read();
      const rate = kpi(after, 'attendance_rate');
      expect(rate).toBeLessThan(kpi(before, 'attendance_rate')!);
      expect(after.trends.at(-1)?.attendanceRate).toBe(rate);
      for (const row of after.children) {
        const previous = before.children.find((x) => x.id === row.id)!.attendanceRate;
        if (row.id === mark!.institution) expect(row.attendanceRate).toBeLessThan(previous!);
        else expect(row.attendanceRate).toBe(previous);
      }
    } finally {
      await h.handle.db.execute(sql`update attendance set status = 'present' where id = ${mark!.id}`);
    }
  }, 60_000);

  it('a district officer lands on their district; institutions add up to it', async () => {
    const s = await summary(district.token);
    expect(s.node).toMatchObject({ level: 'district', id: district.scopeId });
    expect(s.path.map((p) => p.level)).toEqual(['state', 'division', 'district']);
    expect(s.childLevel).toBe('institution');
    const total = await enrolledOn(istToday(), sql`i.district_id = ${district.scopeId}`);
    expect(kpi(s, 'athletes_active')).toBe(total);
    expect(s.children.reduce((a, c) => a + c.athletes, 0)).toBe(total);
    expect(s.map).toBeNull();
  }, 60_000);

  it('the division view adds its districts up and shows them on the map', async () => {
    const s = await summary(state.token, `?level=division&id=${home.divisionId}`);
    expect(s.childLevel).toBe('district');
    const total = await enrolledOn(istToday(), sql`d.division_id = ${home.divisionId}`);
    expect(kpi(s, 'athletes_active')).toBe(total);
    expect(s.children.reduce((a, c) => a + c.athletes, 0)).toBe(total);
    expect(s.map!.districts.length).toBe(s.children.length);
  }, 60_000);

  it('nothing outside scope: another district, its institutions, the state view', async () => {
    expect(
      (await inject('GET', `/dashboards/summary?level=district&id=${home.districtId}`, otherDistrict.token))
        .statusCode,
    ).toBe(403);
    expect(
      (await inject('GET', `/dashboards/summary?level=institution&id=${head.scopeId}`, otherDistrict.token))
        .statusCode,
    ).toBe(404);
    expect((await inject('GET', '/dashboards/summary?level=state', district.token)).statusCode).toBe(403);
    expect(
      (await inject('GET', `/dashboards/summary?level=division&id=${home.divisionId}`, district.token))
        .statusCode,
    ).toBe(403);
    expect((await inject('GET', '/dashboards/summary', athlete.token)).statusCode).toBe(403);
    expect((await inject('GET', '/dashboards/summary?level=district', state.token)).statusCode).toBe(422);
  });

  it('an institution head sees squads, untested athletes and facility status', async () => {
    const s = await summary(head.token);
    expect(s.node).toMatchObject({ level: 'institution', id: head.scopeId });
    expect(s.childLevel).toBe('squad');
    expect(s.institution).not.toBeNull();
    const total = kpi(s, 'athletes_active')!;
    expect(s.children.reduce((a, c) => a + c.athletes, 0)).toBeLessThanOrEqual(total);
    const tested = s.kpis.find((k) => k.code === 'test_coverage')!.value;
    if (total) expect(s.institution!.untested).toBe(Math.round(total * (1 - tested!)));
    expect(s.kpis.map((k) => k.code)).toContain('facility_index');
  }, 60_000);

  it('lists a coming test day planned without a name under its squad or institution name', async () => {
    const today = istToday();
    const [sq] = await rows<{ id: string; name: string }>(
      sql`select id, name from squads where institution_id = ${head.scopeId} limit 1`,
    );
    const [inst] = await rows<{ name: string }>(
      sql`select name from institutions where id = ${head.scopeId}`,
    );
    const [bySquad] = await rows<{ id: string }>(sql`
      insert into assessment_events (id, institution_id, squad_id, scheduled_on)
      values (${uuidv7()}, ${head.scopeId}, ${sq!.id}, ${today}::date) returning id`);
    const [whole] = await rows<{ id: string }>(sql`
      insert into assessment_events (id, institution_id, scheduled_on)
      values (${uuidv7()}, ${head.scopeId}, ${today}::date) returning id`);
    try {
      const res = await inject('GET', '/dashboards/summary', head.token);
      expect(res.statusCode, res.body).toBe(200);
      const events = (res.json() as { institution: { upcomingEvents: { id: string; name: string }[] } })
        .institution.upcomingEvents;
      expect(events.find((e) => e.id === bySquad!.id)?.name).toBe(sq!.name);
      expect(events.find((e) => e.id === whole!.id)?.name).toBe(inst!.name);
    } finally {
      await h.handle.db.execute(
        sql`delete from assessment_events where id in (${bySquad!.id}, ${whole!.id})`,
      );
    }
  }, 60_000);

  it('a coach sees only their own squads, athlete by athlete', async () => {
    const s = await summary(coach.token);
    expect(s.node.level).toBe('squad');
    expect(s.childLevel).toBe('athlete');
    expect(s.children.every((c) => c.athletes === 1)).toBe(true);
    expect(s.kpis.map((k) => k.code)).not.toContain('facility_index');
    const [foreign] = await rows<{ id: string }>(sql`
      select q.id from squads q where q.deleted_at is null and q.id not in (
        select sc.squad_id from squad_coaches sc join coaches c on c.id = sc.coach_id where c.user_id = ${coach.userId})
      limit 1`);
    expect(
      (await inject('GET', `/dashboards/summary?level=squad&id=${foreign!.id}`, coach.token)).statusCode,
    ).toBe(404);
    expect(
      (await inject('GET', `/dashboards/summary?level=institution&id=${head.scopeId}`, coach.token))
        .statusCode,
    ).toBe(403);
  }, 60_000);

  it('the previous period is the month before', () => {
    expect(previousPeriod(periodOf('month', '2026-01-15')).key).toBe('2025-12');
  });
});

describe('saved views (P17-T08)', () => {
  it('saves, lists with the default first, and deletes only your own', async () => {
    const a = await inject('POST', '/saved-views', district.token, {
      name: 'Coverage',
      path: '/dashboard',
      filters: { period: '2026-Q3' },
    });
    expect(a.statusCode).toBe(201);
    const b = await inject('POST', '/saved-views', district.token, {
      name: 'Athletics',
      path: '/dashboard',
      isDefault: true,
    });
    const list = (await inject('GET', '/saved-views', district.token)).json() as {
      id: string;
      isDefault: boolean;
    }[];
    expect(list[0]).toMatchObject({ id: b.json().id, isDefault: true });
    expect(list).toHaveLength(2);
    expect((await inject('DELETE', `/saved-views/${a.json().id}`, otherDistrict.token)).statusCode).toBe(404);
    expect((await inject('DELETE', `/saved-views/${a.json().id}`, district.token)).statusCode).toBe(200);
    expect((await inject('GET', '/saved-views', otherDistrict.token)).json()).toEqual([]);
    expect(
      (await inject('POST', '/saved-views', district.token, { name: 'x', path: 'http://evil' })).statusCode,
    ).toBe(400);
  });
});
