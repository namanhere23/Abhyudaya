import { beforeAll, afterAll, it, expect } from 'vitest';
import { schema as s } from '@khel/db';
import { eq } from 'drizzle-orm';
import { istToday } from '@khel/core';
import { comparableRetest } from '../assessment/strategy-evidence';
import { createHarness, type Harness } from '../../test/harness';
import type { StrategyRevision, StrategyAnalysis } from '@khel/api-client';
let h: Harness, token: string, base: StrategyRevision;
beforeAll(async () => {
  h = await createHarness({ demoToday: istToday() });
  token = (await h.tokenFor('directorate')).token;
  const list = await h.inject('GET', '/api/v1/strategy/revisions', { token });
  expect(list.statusCode).toBe(200);
  base = list.json<StrategyRevision[]>()[0]!;
});
afterAll(async () => h?.close());
it('computes a scoped report, replays a baseline with a closure, and saves a revision', async () => {
  const evaluate = async (slots: number) => {
    const r = await h.inject('POST', '/api/v1/strategy/analyse', {
      token,
      body: { objective: { ...base.objective, preparationSlots: slots } },
    });
    expect(r.statusCode, r.body).toBe(200);
    return r.json<StrategyAnalysis>();
  };
  const open = await evaluate(2),
    closed = await evaluate(0);
  expect(open.explanation.mode).toBe('template');
  expect(open.report.allocated).toBeGreaterThan(0);
  expect(closed.report).toMatchObject({ allocated: 0, ceiling: open.report.ceiling });
  const body = { label: 'Closure', parentId: base.id, objective: { ...base.objective, preparationSlots: 0 } };
  const saved = await h.inject('POST', '/api/v1/strategy/revisions', { token, body });
  expect(saved.statusCode, saved.body).toBe(201);
  const frozen = await h.inject('GET', '/api/v1/strategy/revisions/' + saved.json().id + '/baseline', {
    token,
  });
  expect(frozen.statusCode, frozen.body).toBe(200);
  expect(frozen.json().report).toEqual(closed.report);
  const runPath = '/api/v1/strategy/revisions/' + saved.json().id + '/runs',
    requestId = crypto.randomUUID();
  for (let i = 0; i < 2; i++)
    expect((await h.inject('POST', runPath, { token, body: { requestId } })).statusCode).toBe(202);
  await expect
    .poll(async () =>
      (await h.inject('GET', runPath, { token })).json().map((x: { state: string }) => x.state),
    )
    .toEqual(['ready']);
  const persisted = await h.inject('GET', '/api/v1/strategy/runs/' + requestId + '/report', { token });
  expect(persisted.statusCode, persisted.body).toBe(200);
  expect(persisted.json().report).toEqual(closed.report);
  expect((await h.inject('POST', '/api/v1/strategy/revisions', { token, body })).statusCode).toBe(409);
});
it('uses the acting coach institution for the planning menu and the planning API', async () => {
  const coach = await h.tokenFor('coach', eq(s.positions.scopeLevel, 'institution'));
  const admin = await h.tokenFor('mis_admin');
  const path = `/api/v1/admin/flags/strategy/institutions/${coach.scopeId}`;
  const toggle = (value: boolean | null) =>
    h.inject('PUT', path, { token: admin.token, body: { value, reason: 'Institution pilot' } });
  try {
    expect((await toggle(false)).statusCode).toBe(200);
    expect(
      (await h.inject('GET', '/api/v1/me', { token: coach.token })).json().capabilities['strategy.plan'],
    ).toBeUndefined();
    expect((await h.inject('GET', '/api/v1/strategy/revisions', { token: coach.token })).statusCode).toBe(
      404,
    );
    expect((await h.inject('GET', '/api/v1/strategy/revisions', { token })).statusCode).toBe(200);
    expect((await toggle(true)).statusCode).toBe(200);
    expect((await h.inject('GET', '/api/v1/strategy/revisions', { token: coach.token })).statusCode).toBe(
      200,
    );
    const { config } = h.app.services;
    const positions = await config.get<string[]>('strategy.pilot_positions');
    const demo = h.env.DEMO_MODE;
    try {
      h.env.DEMO_MODE = false;
      await config.set('strategy.pilot_positions', [], 'Empty pilot', null);
      expect((await h.inject('GET', '/api/v1/strategy/revisions', { token: coach.token })).statusCode).toBe(
        404,
      );
      await config.set('strategy.pilot_positions', [coach.positionId], 'Coach pilot', null);
      expect((await h.inject('GET', '/api/v1/strategy/revisions', { token: coach.token })).statusCode).toBe(
        200,
      );
    } finally {
      h.env.DEMO_MODE = demo;
      await config.set('strategy.pilot_positions', positions, 'Restore pilot', null);
    }
  } finally {
    await toggle(null);
  }
});

it('guards anonymous callers and revision ownership', async () => {
  expect((await h.inject('GET', '/api/v1/strategy/revisions')).statusCode).toBe(401);
  const other = (await h.tokenFor('coach')).token;
  expect(
    (
      await h.inject('POST', '/api/v1/strategy/revisions', {
        token: other,
        body: { label: 'Other', objective: base.objective, parentId: base.id },
      })
    ).statusCode,
  ).toBe(404);
});
it('requires independent approval, exports the approved facts and rechecks a changed source', async () => {
  const [origin] = await h.handle.db
    .select()
    .from(s.competitions)
    .where(eq(s.competitions.id, base.objective.competitionId));
  const officer = (await h.tokenFor('district_officer', eq(s.positions.scopeId, origin!.districtId!))).token;
  const revisions = (await h.inject('GET', '/api/v1/strategy/revisions', { token: officer })).json<
    StrategyRevision[]
  >();
  const submit = await h.inject('POST', '/api/v1/strategy/revisions/' + revisions[0]!.id + '/submit', {
    token: officer,
    body: { dueOn: istToday() },
  });
  expect(submit.statusCode, submit.body).toBe(200);
  const path = '/api/v1/strategy/reviews/' + submit.json().id;
  const body = { approve: true, reason: 'Verified event evidence and dates' };
  expect((await h.inject('POST', path + '/decision', { token: officer, body })).statusCode).toBe(403);
  expect((await h.inject('GET', path + '/pdf?lang=hi', { token })).statusCode).toBe(409);
  const approved = await h.inject('POST', path + '/decision', { token, body });
  expect(approved.statusCode, approved.body).toBe(200);
  expect((await h.inject('POST', path + '/decision', { token, body })).statusCode).toBe(409);
  const pdf = await h.inject('GET', path + '/pdf?lang=hi', { token });
  expect(pdf.statusCode, pdf.body.slice(0, 120)).toBe(200);
  expect(pdf.rawPayload.subarray(0, 4).toString()).toBe('%PDF');
  const items = await h.inject('GET', '/api/v1/strategy/tasks', { token });
  expect(items.statusCode, items.body).toBe(200);
  const report = (await h.inject('GET', path, { token })).json<StrategyAnalysis>().report;
  expect(items.json().length).toBe(report.allocated);
  const row = report.categories.flatMap((c) => c.rows).find((x) => x.allocated);
  expect(row).toBeDefined();
  if (!row) throw new Error('Missing seeded opportunity');
  {
    const task = items.json()[0],
      url = '/api/v1/strategy/tasks/' + task.id + '/complete';
    expect((await h.inject('POST', url, { token, body: {} })).statusCode).toBe(409);
    const db = h.handle.db;
    const [source] = await db
      .select()
      .from(s.competitionResults)
      .where(eq(s.competitionResults.id, row.resultId));
    const [original] = await db
      .select()
      .from(s.competitions)
      .where(eq(s.competitions.id, source!.competitionId));
    const [meet] = await db
      .insert(s.competitions)
      .values({
        name: 'Follow-up meet',
        sportId: original!.sportId,
        level: original!.level,
        stream: original!.stream,
        startOn: istToday(),
        endOn: istToday(),
      })
      .returning();
    await db.insert(s.competitionResults).values({
      competitionId: meet!.id,
      athleteId: source!.athleteId,
      eventId: source!.eventId,
      unit: source!.unit,
      ageCategory: source!.ageCategory,
      performance: row.value,
      verification: 'verified',
    });
    const follow = (await h.inject('GET', '/api/v1/strategy/tasks', { token }))
      .json()
      .find((t: { followup: unknown }) => t.followup);
    expect(follow?.followup.improvement).toBe(0);
    expect(
      (await h.inject('POST', '/api/v1/strategy/tasks/' + follow.id + '/complete', { token, body: {} }))
        .statusCode,
    ).toBe(200);
    await db
      .update(s.competitionResults)
      .set({ superseded: 1 })
      .where(eq(s.competitionResults.id, row.resultId));
    expect((await h.inject('GET', path, { token })).json().stale).toBe(true);
    expect((await h.inject('GET', path + '/pdf', { token })).statusCode).toBe(409);
  }
});

it('compares verified retests only within the same protocol and date range', async () => {
  const db = h.handle.db;
  const [sample] = await db.select().from(s.results).limit(1);
  const basis = {
    athleteId: sample!.athleteId,
    testVersionId: sample!.testVersionId,
    testCode: sample!.testCode,
    unit: sample!.unit,
    method: sample!.method,
    verification: 'verified' as const,
  };
  const [origin] = await db
    .insert(s.results)
    .values({ ...basis, value: 5, measuredOn: '2027-01-10' })
    .returning();
  await db
    .update(s.athletes)
    .set({ status: 'active', consentPurposes: ['development_monitoring'] })
    .where(eq(s.athletes.id, basis.athleteId));
  await db
    .insert(s.results)
    .values({ ...basis, value: 7, verification: 'unverified', measuredOn: '2027-01-12' });
  expect(await comparableRetest(db, origin!.id, '2027-01-11', '2027-01-15', [], null)).toBeNull();
  const [follow] = await db
    .insert(s.results)
    .values({ ...basis, value: 6, measuredOn: '2027-01-13' })
    .returning();
  expect(await comparableRetest(db, origin!.id, '2027-01-11', '2027-01-15', [], follow!.id)).toMatchObject({
    completed: true,
    baseline: 5,
    followup: { value: 6 },
  });
  await db.update(s.results).set({ superseded: true }).where(eq(s.results.id, follow!.id));
  expect(await comparableRetest(db, origin!.id, '2027-01-11', '2027-01-15', [], null)).toBeNull();
});
it('closes the planner outside the demo until the position is enrolled', async () => {
  const was = h.env.DEMO_MODE;
  try {
    h.env.DEMO_MODE = false;
    expect((await h.inject('GET', '/api/v1/strategy/revisions', { token })).statusCode).toBe(404);
    expect((await h.inject('GET', '/api/v1/me', { token })).statusCode).toBe(200);
  } finally {
    h.env.DEMO_MODE = was;
  }
});
