import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { schema as s } from '@khel/db';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
let dso: Awaited<ReturnType<Harness['tokenFor']>>;
let otherDso: Awaited<ReturnType<Harness['tokenFor']>>;
let coach: Awaited<ReturnType<Harness['tokenFor']>>;

type Athlete = { id: string; institutionId: string; districtId: string };
const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const athletesIn = (where: ReturnType<typeof sql>, n: number) =>
  rows<Athlete>(sql`
    select a.id, a.primary_institution_id "institutionId", i.district_id "districtId"
    from athletes a join institutions i on i.id = a.primary_institution_id
    where a.status = 'active' and ${where} order by a.human_id limit ${n}`);

/** A case resolved `days` after it opened, with one intervention of `typeCode` carried out. */
async function resolvedCase(a: Athlete, typeCode: string, outcome: string, days: number, done = true) {
  const opened = new Date('2026-09-01T05:00:00Z');
  const [c] = await h.handle.db
    .insert(s.cases)
    .values({
      alertId: a.id,
      type: 'what_works_test',
      subjectType: 'athlete',
      subjectId: a.id,
      athleteId: a.id,
      institutionId: a.institutionId,
      districtId: a.districtId,
      severity: 'watch',
      ownerRole: 'coach',
      state: 'resolved',
      outcomeCode: outcome,
      deadlineAt: opened,
      closedAt: new Date(opened.getTime() + days * 86_400_000),
      createdAt: opened,
    })
    .returning({ id: s.cases.id });
  await h.handle.db
    .insert(s.interventions)
    .values({ caseId: c!.id, typeCode, status: done ? 'done' : 'cancelled' });
}

const total = (body: { cells: { typeCode: string; cases: number }[] }, typeCode: string) =>
  body.cells.filter((c) => c.typeCode === typeCode).reduce((n, c) => n + c.cases, 0);
const get = (token: string, q = '') => h.inject('GET', `/api/v1/alerts/what-works${q}`, { token });

beforeAll(async () => {
  h = await createHarness();
  dso = await h.tokenFor('district_officer');
  otherDso = await h.tokenFor('district_officer', sql`scope_id <> ${dso.scopeId}`);
  coach = await h.tokenFor('coach');
  const mine = await athletesIn(sql`i.district_id = ${dso.scopeId}`, 6);
  const theirs = await athletesIn(sql`i.district_id = ${otherDso.scopeId}`, 2);
  const [coached] = await athletesIn(
    sql`a.id in (select e.athlete_id from enrolments e
      join squad_coaches sc on sc.squad_id = e.squad_id and sc.valid_to is null
      join coaches co on co.id = sc.coach_id
      where e.status = 'active' and co.user_id = ${coach.userId})`,
    1,
  );
  for (const [k, a] of mine.entries())
    await resolvedCase(a, 'technique', k < 4 ? 'improved' : 'no_change', 10 + k);
  for (const a of theirs) await resolvedCase(a, 'technique', 'recovered', 5);
  await resolvedCase(mine[0]!, 'technique', 'improved', 3, false); // cancelled: not counted
  await resolvedCase(coached!, 'extra_coaching', 'improved', 7);
}, 240_000);
afterAll(() => h?.close());

describe('what works (FR-ANL-12, P21-T09)', () => {
  it("counts only the cases in the officer's district", async () => {
    const res = await get(dso.token);
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({ minCases: 5, lookbackDays: 730 });
    const coachedHere = (
      await rows<{ n: number }>(sql`
        select count(*)::int n from cases c join interventions i on i.case_id = c.id
        where c.type = 'what_works_test' and i.type_code = 'extra_coaching' and c.district_id = ${dso.scopeId}`)
    )[0]!.n;
    expect(total(body, 'technique')).toBe(6);
    expect(total(body, 'extra_coaching')).toBe(coachedHere);
    expect(total((await get(otherDso.token)).json(), 'technique')).toBe(2);
  });

  it("shows a coach only their own squads' cases", async () => {
    const body = (await get(coach.token)).json();
    expect(total(body, 'extra_coaching')).toBe(1);
    expect(total(body, 'technique')).toBeLessThanOrEqual(1);
  });

  it('hides the shares of groups smaller than the minimum', async () => {
    const body = (await get(otherDso.token)).json();
    for (const c of body.cells)
      if (c.cases < 5) expect(c).toMatchObject({ suppressed: true, improvedShare: null });
  });

  it('is closed to roles without case management', async () => {
    const auditor = await h.tokenFor('auditor');
    expect((await get(auditor.token)).statusCode).toBe(403);
  });
});
