import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createHarness, type Harness } from '../../test/harness';

/** The demo seed's "today", so statuses do not age. */
const AS_OF = '2026-12-01';

let h: Harness;
let asha: string;
let other: string;
let coach: string;
let otherCoach: string;
let athlete: string;
let scientist: string;
let auditor: string;

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;

beforeAll(async () => {
  h = await createHarness();
  await h.app.services.analyticsRunner.runAll({ asOf: AS_OF });
  asha = (await rows<{ id: string }>(sql`select id from athletes where name_en = 'Asha Verma'`))[0]!.id;
  const coaches = await rows<{ positionId: string; squadId: string }>(sql`
    select p.id "positionId", sc.squad_id "squadId"
    from enrolments e
    join squad_coaches sc on sc.squad_id = e.squad_id and sc.deleted_at is null
    join coaches c on c.id = sc.coach_id
    join positions p on p.holder_user_id = c.user_id and p.role = 'coach' and p.is_active
    where e.athlete_id = ${asha} and e.status = 'active' and e.deleted_at is null
    limit 1`);
  coach = await h.tokenForPosition(coaches[0]!.positionId);
  const outsider = await rows<{ positionId: string }>(sql`
    select p.id "positionId" from positions p
    join coaches c on c.user_id = p.holder_user_id
    where p.role = 'coach' and p.is_active and not exists (
      select 1 from squad_coaches sc join enrolments e on e.squad_id = sc.squad_id
      where sc.coach_id = c.id and e.athlete_id = ${asha})
    limit 1`);
  otherCoach = await h.tokenForPosition(outsider[0]!.positionId);
  other = (
    await rows<{ id: string }>(sql`
      select e.athlete_id id from enrolments e where e.squad_id = ${coaches[0]!.squadId}
        and e.athlete_id <> ${asha} and e.status = 'active' limit 1`)
  )[0]!.id;
  athlete = (await h.tokenFor('athlete')).token;
  scientist = (await h.tokenFor('sports_scientist')).token;
  auditor = (await h.tokenFor('auditor')).token;
}, 300_000);
afterAll(async () => h.close());

describe('athlete dashboard', () => {
  it("shows Asha's story in one call: header, stalled status, four metrics, trajectory and training", async () => {
    const res = await h.inject('GET', `/api/v1/athletes/${asha}/dashboard`, { token: coach });
    expect(res.statusCode).toBe(200);
    const d = res.json();
    expect(d.header).toMatchObject({ id: asha, nameEn: 'Asha Verma' });
    expect(d.header.humanId).toMatch(/^UP/);
    expect(d.header.coach).not.toBeNull();
    expect(d.header.qrPayload).toBeTruthy();
    expect(d.status).toMatchObject({ status: 'stalled', reason: 'composite_low' });
    expect(d.analytics.metrics).toHaveLength(4);
    expect(d.trajectory.points.length).toBeGreaterThan(2);
    expect(d.trajectory.expected).toEqual({ watchBelow: -0.5, stalledBelow: -1 });
    expect(d.training.weeklyLoad.length).toBeGreaterThan(0);
    expect(d.cases).toEqual({ open: 0, items: [] });
    expect(d.gamification).toEqual({ recentAwards: [], personalRecords: 0 });
    expect(d.goals).toEqual({ active: 0, proposed: 0, next: null });
  });

  it('never carries contact details, and leaves out blocks the caller may not see', async () => {
    const d = (await h.inject('GET', `/api/v1/athletes/${asha}/dashboard`, { token: auditor })).json();
    expect(JSON.stringify(d.header)).not.toMatch(/phone|guardian|address/i);
    expect(d.analytics).not.toBeNull();
    expect(d.cases).toBeNull();
    expect(d.gamification).toBeNull();
  });

  it("is in scope: the athlete sees only herself, and another squad's coach gets 404", async () => {
    expect((await h.inject('GET', `/api/v1/athletes/${asha}/dashboard`, { token: athlete })).statusCode).toBe(
      200,
    );
    expect(
      (await h.inject('GET', `/api/v1/athletes/${other}/dashboard`, { token: athlete })).statusCode,
    ).toBe(404);
    expect(
      (await h.inject('GET', `/api/v1/athletes/${asha}/dashboard`, { token: otherCoach })).statusCode,
    ).toBe(404);
  });
});

describe('history', () => {
  it('lists every current result per test with percentiles, oldest first', async () => {
    const res = await h.inject('GET', `/api/v1/athletes/${asha}/history/assessments?testCode=SPRINT_50M`, {
      token: scientist,
    });
    expect(res.statusCode).toBe(200);
    const [t] = res.json();
    expect(t.testCode).toBe('SPRINT_50M');
    expect(t.points.length).toBeGreaterThan(2);
    const dates = t.points.map((p: { measuredOn: string }) => p.measuredOn);
    expect([...dates].sort()).toEqual(dates);
    expect(t.points.every((p: { percentile: number | null }) => typeof p.percentile === 'number')).toBe(true);
  });

  it('lists training sessions with attendance and load, in a date range', async () => {
    const res = await h.inject(
      'GET',
      `/api/v1/athletes/${asha}/history/training?from=2026-09-01&to=2026-11-30&limit=20`,
      { token: coach },
    );
    expect(res.statusCode).toBe(200);
    const list = res.json() as { sessionDate: string; status: string; load: number }[];
    expect(list.length).toBeGreaterThan(0);
    expect(list.length).toBeLessThanOrEqual(20);
    expect(list.every((x) => x.sessionDate >= '2026-09-01' && x.sessionDate <= '2026-11-30')).toBe(true);
    expect(list.filter((x) => x.status !== 'present').every((x) => x.load === 0)).toBe(true);
  });
});

describe('goals and roadmap', () => {
  let goalId: string;

  it('previews a sprint goal with its baseline and milestones from the benchmark ladder', async () => {
    const res = await h.inject('POST', `/api/v1/athletes/${asha}/goals/preview`, {
      token: coach,
      body: {
        kind: 'test',
        titleEn: 'Faster 50 m',
        testCode: 'SPRINT_50M',
        targetValue: 6.9,
        targetDate: '2027-12-01',
        startOn: AS_OF,
      },
    });
    expect(res.statusCode).toBe(200);
    const p = res.json();
    expect(p).toMatchObject({ unit: 's', direction: 'lower' });
    expect(p.baselineValue).toBeGreaterThan(6.9);
    expect(p.milestones.at(-1)).toMatchObject({ level: 'target', targetValue: 6.9, dueOn: '2027-12-01' });
    for (const m of p.milestones.slice(0, -1)) {
      expect(m.targetValue).toBeLessThan(p.baselineValue);
      expect(m.titleEn).toMatch(/^Reach .* level$/);
      expect(m.titleHi).toBeTruthy();
    }
  });

  it('a coach sets a goal: active, with progress and a roadmap timeline', async () => {
    const res = await h.inject('POST', `/api/v1/athletes/${asha}/goals`, {
      token: coach,
      body: {
        kind: 'test',
        titleEn: 'Faster 50 m',
        testCode: 'SPRINT_50M',
        targetValue: 6.9,
        targetDate: '2027-12-01',
        startOn: AS_OF,
      },
    });
    expect(res.statusCode).toBe(201);
    const g = res.json();
    goalId = g.id;
    expect(g).toMatchObject({ status: 'active', proposedByAthlete: false, unit: 's' });
    expect(g.progress.percent).toBe(0);
    const list = (await h.inject('GET', `/api/v1/athletes/${asha}/goals`, { token: athlete })).json();
    expect(list.goals).toHaveLength(1);
    expect(list.timeline.length).toBe(g.milestones.length);
    const audit = await rows<{ n: number }>(
      sql`select count(*)::int n from audit_events where object_id = ${goalId}`,
    );
    expect(audit[0]!.n).toBe(1);
  });

  it('the athlete may only propose, and cannot accept or close a goal', async () => {
    const res = await h.inject('POST', `/api/v1/athletes/${asha}/goals`, {
      token: athlete,
      body: {
        kind: 'metric',
        titleEn: 'Speed to 60',
        metricCode: 'speed',
        targetValue: 60,
        targetDate: '2027-06-30',
      },
    });
    expect(res.statusCode).toBe(201);
    const p = res.json();
    expect(p).toMatchObject({
      status: 'proposed',
      proposedByAthlete: true,
      unit: 'points',
      direction: 'higher',
    });
    const accept = await h.inject('PATCH', `/api/v1/goals/${p.id}`, {
      token: athlete,
      body: { version: p.version, status: 'active' },
    });
    expect(accept.statusCode).toBe(422);
    const close = await h.inject('PATCH', `/api/v1/goals/${goalId}`, {
      token: athlete,
      body: { version: 1, status: 'cancelled' },
    });
    expect(close.statusCode).toBe(422);
    const ok = await h.inject('PATCH', `/api/v1/goals/${p.id}`, {
      token: coach,
      body: { version: p.version, status: 'active' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().status).toBe('active');
    const stale = await h.inject('PATCH', `/api/v1/goals/${p.id}`, {
      token: coach,
      body: { version: p.version, status: 'missed' },
    });
    expect(stale.statusCode).toBe(412);
  });

  it('refuses a goal without a target, and goals out of scope', async () => {
    const res = await h.inject('POST', `/api/v1/athletes/${asha}/goals`, {
      token: coach,
      body: { kind: 'test', titleEn: 'x', testCode: 'SPRINT_50M', targetDate: '2027-06-30' },
    });
    expect(res.statusCode).toBe(422);
    expect(
      (
        await h.inject('POST', `/api/v1/athletes/${asha}/goals`, {
          token: otherCoach,
          body: { kind: 'custom', titleEn: 'x', targetDate: '2027-06-30' },
        })
      ).statusCode,
    ).toBe(404);
    expect((await h.inject('GET', `/api/v1/athletes/${asha}/goals`, { token: otherCoach })).statusCode).toBe(
      404,
    );
  });

  it("syncs goals to the coach's phone, without the coach's notes", async () => {
    let cursor: string | undefined;
    const goals: { data: Record<string, unknown> | null }[] = [];
    for (let i = 0; i < 100; i++) {
      const q = new URLSearchParams({ limit: '1000', ...(cursor ? { cursor } : {}) });
      const res = await h.inject('GET', `/api/v1/sync/pull?${q}`, { token: coach });
      expect(res.statusCode).toBe(200);
      const page = res.json() as {
        changes: { entity: string; data: Record<string, unknown> | null }[];
        cursor: string;
        hasMore: boolean;
      };
      goals.push(...page.changes.filter((c) => c.entity === 'goals'));
      cursor = page.cursor;
      if (!page.hasMore) break;
    }
    expect(goals.map((g) => g.data?.id ?? null)).toContain(goalId);
    expect(goals[0]!.data).not.toHaveProperty('notes');
  });

  it('shows the goal summary on the dashboard', async () => {
    const d = (await h.inject('GET', `/api/v1/athletes/${asha}/dashboard`, { token: coach })).json();
    expect(d.goals.active).toBe(2);
    expect(d.goals.next).not.toBeNull();
  });
});
