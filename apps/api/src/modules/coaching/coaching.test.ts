import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { addDays, istToday } from '@khel/core';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
const PERIOD = '2026-09-30';
let coachA: { id: string; token: string; userId: string; districtId: string };
let coachB: { token: string };
let district: { token: string; userId: string };
let otherDistrict: { token: string };
let head: { token: string };
let athlete: { token: string };
let scientist: { token: string };

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const inject = (method: string, url: string, token: string, body?: unknown) =>
  h.inject(method as 'GET', `/api/v1${url}`, { token, body });
const inApp = async (userId: string, template: string) =>
  (
    await rows<{ n: number }>(
      sql`select count(*)::int n from notifications where user_id = ${userId} and template = ${template} and channel = 'in_app'`,
    )
  )[0]!.n;
const thresholds = (minAthletes: number, minExposureMonths: number) =>
  h.app.services.config.set(
    'coaching.thresholds',
    { minAthletes, minExposureMonths, interval: 0.8, probabilityThreshold: 0.9, modelVersion: 'cdi-eb-v1' },
    'test',
    null,
  );

beforeAll(async () => {
  h = await createHarness();
  await h.app.services.analyticsRunner.runAll({ asOf: istToday() });
  const [a] = await rows<{ id: string; userId: string; positionId: string; districtId: string }>(sql`
    select c.id, c.user_id "userId", p.id "positionId", i.district_id "districtId"
    from athletes ath
    join enrolments e on e.athlete_id = ath.id and e.status = 'active'
    join squad_coaches sc on sc.squad_id = e.squad_id and (sc.valid_to is null or sc.valid_to >= current_date)
    join coaches c on c.id = sc.coach_id
    join institutions i on i.id = c.primary_institution_id
    join positions p on p.holder_user_id = c.user_id and p.role = 'coach' and p.is_active
    where ath.name_en = 'Asha Verma' limit 1`);
  coachA = { ...a!, token: await h.tokenForPosition(a!.positionId) };
  const [b] = await rows<{ positionId: string }>(sql`
    select p.id "positionId" from coaches c
    join institutions i on i.id = c.primary_institution_id
    join positions p on p.holder_user_id = c.user_id and p.role = 'coach' and p.is_active
    where i.district_id = ${coachA.districtId} and c.id <> ${coachA.id} limit 1`);
  coachB = { token: await h.tokenForPosition(b!.positionId) };
  district = await h.tokenFor('district_officer', sql`scope_id = ${coachA.districtId}`);
  otherDistrict = await h.tokenFor('district_officer', sql`scope_id <> ${coachA.districtId}`);
  head = await h.tokenFor('institution_head');
  athlete = await h.tokenFor('athlete');
  scientist = await h.tokenFor('sports_scientist');
}, 180_000);
afterAll(() => h?.close());

describe('coach summaries and the Coach Development Index (FR-ANL-07, FR-ANL-11)', () => {
  it('computes a summary and an index row per coach and sport, withheld below the thresholds', async () => {
    const res = await inject('POST', `/coaching/run?periodEnd=${PERIOD}`, scientist.token);
    expect(res.statusCode).toBe(200);
    const [run] = res.json();
    expect(run.periodEnd).toBe(PERIOD);
    expect(run.windowStart).toBe('2025-09-30');
    expect(run.units).toBeGreaterThan(20);
    // Demo squads have about three athletes: below the minimum of 8, every coach is "insufficient".
    expect(run.categories.insufficient).toBe(run.units);
    expect(run.model.converged).toBe(true);
    const [count] = await rows<{ n: number; kinds: number }>(
      sql`select count(*)::int n, count(distinct kind)::int kinds from coach_summaries where period_end = ${PERIOD}`,
    );
    expect(count).toEqual({ n: run.units * 2, kinds: 2 });
    expect(await inApp(coachA.userId, 'coach_review_ready')).toBe(1);

    const own = (await inject('GET', `/coaching/coaches/${coachA.id}/review`, coachA.token)).json();
    expect(own.own).toBe(true);
    const p = own.periods[0];
    expect(p).toMatchObject({
      periodEnd: PERIOD,
      shown: false,
      insufficientReasons: ['few_athletes'],
      shared: false,
    });
    expect(p.descriptive.estimate).toBeNull();
    expect(p.index.category).toBe('insufficient');
  });

  it('gives categories once there is enough data, keeping the date each review is shared', async () => {
    const [before] = await rows<{ shared_at: Date }>(
      sql`select shared_at from coach_summaries where coach_id = ${coachA.id} and period_end = ${PERIOD} limit 1`,
    );
    await thresholds(2, 1);
    const [run] = (await inject('POST', `/coaching/run?periodEnd=${PERIOD}`, scientist.token)).json();
    expect(run.categories.insufficient).toBeLessThan(run.units);
    const [after] = await rows<{ shared_at: Date }>(
      sql`select shared_at from coach_summaries where coach_id = ${coachA.id} and period_end = ${PERIOD} limit 1`,
    );
    expect(after!.shared_at).toEqual(before!.shared_at);
    expect(await inApp(coachA.userId, 'coach_review_ready')).toBe(1);
    const review = (await inject('GET', `/coaching/coaches/${coachA.id}/review`, coachA.token)).json();
    const p = review.periods[0];
    expect(p.shown).toBe(true);
    expect(p.descriptive.estimate).not.toBeNull();
    expect(p.descriptive.lower).toBeLessThan(p.descriptive.upper);
    expect(p.index.lower).toBeLessThanOrEqual(p.index.estimate);
    expect(['above', 'as_expected', 'below']).toContain(p.index.category);
    expect(p.context.athletes).toBeGreaterThan(0);
  });

  it('runs every due period on the daily tick, and notifies only for the current one', async () => {
    const runs = await h.app.services.coachReviewRunner.tick(new Date('2026-12-07T06:00:00Z'));
    expect(runs.map((r) => r.periodEnd)).toEqual(['2025-12-31', '2026-03-31', '2026-06-30']);
    expect(await h.app.services.coachReviewRunner.due(new Date('2026-12-07T06:00:00Z'))).toEqual([]);
    expect(await inApp(coachA.userId, 'coach_review_ready')).toBe(1);
  });
});

describe('who sees a review (FR-COA-02, FR-COA-03)', () => {
  it('keeps the review with the coach during the notes window, then shares it upward', async () => {
    const before = (await inject('GET', `/coaching/coaches/${coachA.id}/review`, district.token)).json();
    expect(before.own).toBe(false);
    expect(before.periods).toEqual([]);
    const note = await inject('POST', `/coaching/coaches/${coachA.id}/notes`, coachA.token, {
      text: 'Track closed for resurfacing in August',
      periodEnd: PERIOD,
    });
    expect(note.statusCode).toBe(201);
    const shared = await inject(
      'POST',
      `/coaching/coaches/${coachA.id}/reviews/${PERIOD}/share`,
      coachA.token,
    );
    expect(shared.json().shared).toBe(2);
    const after = (await inject('GET', `/coaching/coaches/${coachA.id}/review`, district.token)).json();
    expect(after.periods.map((p: { periodEnd: string }) => p.periodEnd)).toEqual([PERIOD]);
    expect(after.notes[0].text).toBe('Track closed for resurfacing in August');
    const [audit] = await rows<{ n: number }>(
      sql`select count(*)::int n from audit_events where action = 'coach_dev.review' and object_id = ${coachA.id}`,
    );
    expect(audit!.n).toBeGreaterThan(0);
  });

  it('never shows one coach another coach’s review, and keeps it inside the official’s scope', async () => {
    expect((await inject('GET', `/coaching/coaches/${coachA.id}/review`, coachB.token)).statusCode).toBe(403);
    expect((await inject('GET', `/coaching/coaches/${coachA.id}/history`, coachB.token)).statusCode).toBe(
      403,
    );
    expect((await inject('GET', `/coaching/coaches/${coachA.id}/review`, head.token)).statusCode).toBe(403);
    expect(
      (await inject('GET', `/coaching/coaches/${coachA.id}/review`, otherDistrict.token)).statusCode,
    ).toBe(404);
    expect(
      (await inject('POST', `/coaching/coaches/${coachA.id}/notes`, district.token, { text: 'A note' }))
        .statusCode,
    ).toBe(403);
  });

  it('shows officials a funnel plot ordered by squad size, and a coach only their own position', async () => {
    const res = await inject('GET', `/coaching/funnel?periodEnd=${PERIOD}`, district.token);
    expect(res.statusCode).toBe(200);
    const f = res.json();
    expect(f.points.length).toBeGreaterThan(0);
    expect(f.points.every((p: { category: string }) => p.category !== 'insufficient')).toBe(true);
    const ns = f.points.map((p: { n: number }) => p.n);
    expect(ns).toEqual([...ns].sort((a, b) => a - b));
    expect(f.limits[0].bands.map((b: { level: number }) => b.level)).toEqual([0.8, 0.95]);
    const [districtCount] = await rows<{ n: number }>(sql`
      select count(*)::int n from coach_summaries cs join coaches c on c.id = cs.coach_id
      join institutions i on i.id = c.primary_institution_id
      where cs.period_end = ${PERIOD} and cs.kind = 'index' and i.district_id = ${coachA.districtId}
        and cs.shared_at <= now()`);
    const inDistrict = districtCount!.n;
    expect(f.points.length + f.counts.insufficient).toBe(inDistrict);
    expect((await inject('GET', '/coaching/funnel', coachA.token)).statusCode).toBe(403);

    const pos = (await inject('GET', `/coaching/coaches/${coachA.id}/position`, coachA.token)).json();
    expect(pos.periodEnd).toBe(PERIOD);
    expect(pos.own.length).toBeGreaterThan(0);
    expect(pos.others.length).toBeGreaterThan(5);
    for (const o of pos.others) expect(Object.keys(o).sort()).toEqual(['n', 'y']);
  });

  it('lets officials filter coach search by category; coaches cannot', async () => {
    const res = await inject('GET', '/coaches?category=as_expected&limit=100', district.token);
    expect(res.statusCode).toBe(200);
    const ids = new Set(res.json().items.map((c: { id: string }) => c.id));
    const expected = await rows<{ id: string }>(sql`
      select distinct cs.coach_id id from coach_summaries cs join coaches c on c.id = cs.coach_id
      join institutions i on i.id = c.primary_institution_id
      where cs.period_end = ${PERIOD} and cs.kind = 'index' and cs.category = 'as_expected'
        and cs.shared_at <= now() and i.district_id = ${coachA.districtId}`);
    expect(ids).toEqual(new Set(expected.map((e) => e.id)));
    expect((await inject('GET', '/coaches?category=above', coachA.token)).statusCode).toBe(403);
  });

  it('shows history: the index over periods and the athletes’ mean metric scores', async () => {
    const res = (await inject('GET', `/coaching/coaches/${coachA.id}/history`, coachA.token)).json();
    expect(res.index.map((x: { periodEnd: string }) => x.periodEnd)).toEqual([
      '2025-12-31',
      '2026-03-31',
      '2026-06-30',
      PERIOD,
    ]);
    expect(res.metrics.length).toBeGreaterThan(0);
    expect(res.metrics[0]).toMatchObject({ code: expect.any(String), mean: expect.any(Number) });
  });
});

describe('profile, plans and requests (FR-COA-01, 04, 06)', () => {
  it('aggregates the coach profile', async () => {
    const res = await inject('GET', `/coaching/coaches/${coachA.id}/profile`, coachA.token);
    expect(res.statusCode).toBe(200);
    const p = res.json();
    expect(p.coach.id).toBe(coachA.id);
    expect(p.squads.length).toBeGreaterThan(0);
    expect(p.athletes).toBeGreaterThan(0);
    expect(p.logging.rate).toBeGreaterThan(0);
    expect(p.logging.rate).toBeLessThanOrEqual(1);
    expect(p.attendance.rate).toBeGreaterThan(0);
    expect(p.testCoverage.rate).toBeGreaterThanOrEqual(0);
    expect(Object.keys(p.statusMix).length).toBeGreaterThan(0);
    expect(p.metrics.length).toBeGreaterThan(0);
    expect((await inject('GET', `/coaching/coaches/${coachA.id}/profile`, coachB.token)).statusCode).toBe(
      404,
    );
  });

  it('records a plan, lists its overdue actions for the district and closes them', async () => {
    const yesterday = addDays(istToday(), -1).toISOString().slice(0, 10);
    const res = await inject('POST', `/coaching/coaches/${coachA.id}/plans`, district.token, {
      reviewPeriodEnd: PERIOD,
      actions: [{ type: 'course', description: 'NIS level 1 refresher', dueOn: yesterday }],
    });
    expect(res.statusCode).toBe(201);
    expect(await inApp(coachA.userId, 'coach_plan_new')).toBe(1);
    expect(
      (
        await inject('POST', `/coaching/coaches/${coachA.id}/plans`, coachA.token, {
          reviewPeriodEnd: PERIOD,
          actions: [{ type: 'course', description: 'Self-made plan', dueOn: yesterday }],
        })
      ).statusCode,
    ).toBe(403);
    const overdue = (await inject('GET', '/coaching/plan-actions/overdue', district.token)).json();
    const action = overdue.find((a: { coachId: string }) => a.coachId === coachA.id);
    expect(action).toMatchObject({ type: 'course', dueOn: yesterday });
    expect(
      (await inject('GET', '/coaching/plan-actions/overdue', otherDistrict.token))
        .json()
        .some((a: { coachId: string }) => a.coachId === coachA.id),
    ).toBe(false);
    expect(
      (await inject('PATCH', `/coaching/plan-actions/${action.id}`, coachB.token, { status: 'done' }))
        .statusCode,
    ).toBe(403);
    const done = await inject('PATCH', `/coaching/plan-actions/${action.id}`, coachA.token, {
      status: 'done',
    });
    expect(done.json()).toMatchObject({ status: 'done', planCompleted: true });
    expect(
      (await inject('GET', '/coaching/plan-actions/overdue', district.token))
        .json()
        .some((a: { id: string }) => a.id === action.id),
    ).toBe(false);
    const plans = (await inject('GET', `/coaching/coaches/${coachA.id}/plans`, coachA.token)).json();
    expect(plans[0]).toMatchObject({ status: 'completed', actions: [{ status: 'done', overdue: false }] });
  });

  it('routes a request to the district officer, who decides it with a reason', async () => {
    const res = await inject('POST', `/coaching/coaches/${coachA.id}/requests`, coachA.token, {
      type: 'equipment',
      justification: 'Two sets of hurdles for the under-14 squad',
    });
    expect(res.statusCode).toBe(201);
    const id = res.json().id;
    expect(await inApp(district.userId, 'coach_request_new')).toBe(1);
    const list = (await inject('GET', '/coaching/requests?status=submitted', district.token)).json();
    const mine = list.find((x: { id: string }) => x.id === id);
    expect(new Date(mine.dueAt).getTime() - new Date(mine.createdAt).getTime()).toBe(14 * 86_400_000);
    expect(
      (await inject('GET', '/coaching/requests', coachB.token))
        .json()
        .some((x: { id: string }) => x.id === id),
    ).toBe(false);
    expect(
      (
        await inject('POST', `/coaching/requests/${id}/decision`, district.token, {
          decision: 'approved',
          reason: '',
        })
      ).statusCode,
    ).toBe(400);
    const ok = await inject('POST', `/coaching/requests/${id}/decision`, district.token, {
      decision: 'approved',
      reason: 'Budget available this quarter',
    });
    expect(ok.json()).toEqual({ id, status: 'approved' });
    expect(await inApp(coachA.userId, 'coach_request_decided')).toBe(1);
    expect(
      (
        await inject('POST', `/coaching/requests/${id}/decision`, district.token, {
          decision: 'rejected',
          reason: 'Changed my mind',
        })
      ).statusCode,
    ).toBe(409);
  });
});

describe('anonymous athlete feedback survey (FR-COA-08)', () => {
  let surveyId: string;
  const scores = { explains: 4, respect: 5, feedback: 4, safe: 5, enjoy: 3 };

  it('opens for coaches in scope and reaches the athlete of that coach', async () => {
    const today = istToday();
    const res = await inject('POST', '/coaching/surveys', district.token, {
      term: '2026 term 2',
      opensOn: today,
      closesOn: addDays(today, 21).toISOString().slice(0, 10),
      coachIds: [coachA.id],
    });
    expect(res.json()).toEqual({ opened: 1, skipped: 0 });
    const mine = (await inject('GET', '/coaching/surveys/mine', athlete.token)).json();
    expect(mine.items.map((i: { code: string }) => i.code)).toEqual(Object.keys(scores));
    surveyId = mine.surveys.find((x: { coachId: string }) => x.coachId === coachA.id).id;
  });

  it('takes one answer per athlete, with fixed items only, and stores no athlete id with it', async () => {
    expect(
      (
        await inject('POST', `/coaching/surveys/${surveyId}/responses`, athlete.token, {
          scores: { explains: 4 },
        })
      ).statusCode,
    ).toBe(422);
    expect(
      (
        await inject('POST', `/coaching/surveys/${surveyId}/responses`, athlete.token, {
          scores,
          comment: 'x',
        })
      ).statusCode,
    ).toBe(400);
    const ok = await inject('POST', `/coaching/surveys/${surveyId}/responses`, athlete.token, { scores });
    expect(ok.statusCode).toBe(201);
    expect(
      (await inject('POST', `/coaching/surveys/${surveyId}/responses`, athlete.token, { scores })).statusCode,
    ).toBe(409);
    expect((await inject('GET', '/coaching/surveys/mine', athlete.token)).json().surveys).toEqual([]);
    const cols = await rows<{ column_name: string }>(
      sql`select column_name from information_schema.columns where table_name = 'feedback_responses'`,
    );
    expect(cols.map((c) => c.column_name)).not.toContain('athlete_id');
    const [resp] = await rows<{ created: string; opens: string }>(sql`
      select r.created_at::date::text created, f.opens_on::text opens from feedback_responses r
      join feedback_surveys f on f.id = r.survey_id where r.survey_id = ${surveyId}`);
    expect(resp!.created).toBe(resp!.opens);
    const [audit] = await rows<{ n: number }>(
      sql`select count(*)::int n from audit_events where object_id = ${surveyId}`,
    );
    expect(audit!.n).toBe(0);
  });

  it('shows results only as aggregates of at least five answers', async () => {
    const hidden = (await inject('GET', `/coaching/coaches/${coachA.id}/feedback`, coachA.token)).json();
    const s1 = hidden.surveys.find((x: { id: string }) => x.id === surveyId);
    expect(s1).toMatchObject({ n: 1, hidden: true, items: [] });
    for (let i = 0; i < 4; i++)
      await h.handle.db.execute(
        sql`insert into feedback_responses (id, survey_id, scores) values (gen_random_uuid(), ${surveyId}, ${JSON.stringify({ ...scores, explains: 2 + i })}::jsonb)`,
      );
    const shown = (await inject('GET', `/coaching/coaches/${coachA.id}/feedback`, district.token)).json();
    const s5 = shown.surveys.find((x: { id: string }) => x.id === surveyId);
    expect(s5.n).toBe(5);
    expect(s5.hidden).toBe(false);
    expect(s5.items.find((x: { code: string }) => x.code === 'explains').mean).toBeCloseTo(
      (4 + 2 + 3 + 4 + 5) / 5,
      10,
    );
    expect((await inject('GET', `/coaching/coaches/${coachA.id}/feedback`, coachB.token)).statusCode).toBe(
      403,
    );
  });
});
