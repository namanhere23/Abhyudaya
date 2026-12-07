import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { factsUsed, istToday, levelFor, validateCriteria, type Criteria } from '@khel/core';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
let athlete: { token: string; userId: string; athleteId: string };
let other: { athleteId: string };
let district: { token: string; scopeId: string };
let otherDistrict: { token: string; scopeId: string | null };
let coach: { id: string; token: string; userId: string };
let scientist: { token: string };
let category: { sportId: string; ageCategory: string; sex: string };

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const inject = (method: string, url: string, token: string, body?: unknown) =>
  h.inject(method as 'GET', `/api/v1${url}`, { token, body });

beforeAll(async () => {
  h = await createHarness();
  await h.app.services.analyticsRunner.runAll({ asOf: istToday() });
  const a = await h.tokenFor('athlete');
  athlete = { token: a.token, userId: a.userId, athleteId: a.scopeId! };
  const [home] = await rows<{ districtId: string; sportId: string; institutionId: string }>(sql`
    select i.district_id "districtId", e.sport_id "sportId", e.institution_id "institutionId"
    from enrolments e join institutions i on i.id = e.institution_id
    where e.athlete_id = ${athlete.athleteId} and e.status = 'active' limit 1`);
  const [o] = await rows<{ id: string }>(sql`
    select a.id from athletes a join institutions i on i.id = a.primary_institution_id
    where i.district_id <> ${home!.districtId} and a.status = 'active' limit 1`);
  other = { athleteId: o!.id };
  const d = await h.tokenFor('district_officer', sql`scope_id = ${home!.districtId}`);
  district = { token: d.token, scopeId: d.scopeId! };
  otherDistrict = await h.tokenFor('district_officer', sql`scope_id <> ${home!.districtId}`);
  const [c] = await rows<{ id: string; userId: string; positionId: string }>(sql`
    select c.id, c.user_id "userId", p.id "positionId" from coaches c
    join institutions i on i.id = c.primary_institution_id
    join positions p on p.holder_user_id = c.user_id and p.role = 'coach' and p.is_active
    where i.district_id = ${home!.districtId} and c.active limit 1`);
  coach = { id: c!.id, userId: c!.userId, token: await h.tokenForPosition(c!.positionId) };
  scientist = await h.tokenFor('sports_scientist');
  const run = await inject('POST', '/gamification/run', scientist.token);
  expect(run.statusCode).toBe(200);
}, 240_000);
afterAll(() => h?.close());

describe('rules and the daily run (P16-T01, T02)', () => {
  it('every seeded badge criterion is valid and reads only facts the engine computes', async () => {
    const defs = await rows<{ code: string; subjectType: string; criteria: Criteria }>(
      sql`select code, subject_type "subjectType", criteria from badge_definitions`,
    );
    expect(defs.length).toBeGreaterThan(30);
    const [snapshot] = await rows<{ facts: Record<string, unknown> }>(
      sql`select context->'facts' facts from awards limit 1`,
    );
    expect(snapshot!.facts).toBeTruthy();
    for (const d of defs) {
      expect(validateCriteria(d.criteria), d.code).toEqual([]);
      for (const f of factsUsed(d.criteria))
        expect(f.startsWith(d.subjectType === 'coach' ? 'coach.' : ''), `${d.code}: ${f}`).toBe(true);
    }
  });

  it('awards badges, records, streaks and XP once: a second run on the same day writes nothing', async () => {
    const [counts] = await rows<{
      awards: number;
      xp: number;
      prs: number;
      streaks: number;
      records: number;
    }>(sql`
      select (select count(*)::int from awards) awards, (select count(*)::int from xp_ledger) xp,
        (select count(*)::int from personal_records) prs, (select count(*)::int from streaks) streaks,
        (select count(*)::int from records where source = 'platform') records`);
    expect(counts!.awards).toBeGreaterThan(100);
    expect(counts!.xp).toBeGreaterThan(1000);
    expect(counts!.prs).toBeGreaterThan(100);
    expect(counts!.streaks).toBeGreaterThan(100);
    expect(counts!.records).toBeGreaterThan(50);
    const again = (await inject('POST', '/gamification/run', scientist.token)).json();
    expect(again.awards).toBe(0);
    expect(again.xpRows).toBe(0);
    expect(again.personalRecords).toEqual({ added: 0, removed: 0 });
    expect(again.records).toBe(counts!.records);
    const [after] = await rows<{ awards: number; xp: number }>(
      sql`select (select count(*)::int from awards) awards, (select count(*)::int from xp_ledger) xp`,
    );
    expect(after).toEqual({ awards: counts!.awards, xp: counts!.xp });
  });

  it('a platform record is the best counted result of its group and needs enough entrants', async () => {
    const [r] = await rows<{ testCode: string; value: number; holder: string; direction: string }>(sql`
      select r.test_code "testCode", r.value, r.holder_athlete_id holder, tv.direction from records r
      join lateral (select direction from test_versions t where t.test_code = r.test_code limit 1) tv on true
      where r.source = 'platform' and r.scope_level = 'state' order by r.test_code limit 1`);
    const [best] = await rows<{ v: number }>(sql`
      select ${r!.direction === 'lower' ? sql`min` : sql`max`}(coalesce(d.adjusted_value, x.value)) v
      from results x left join derived_scores d on d.result_id = x.id
      where x.athlete_id = ${r!.holder} and x.test_code = ${r!.testCode} and x.status = 'valid' and not x.superseded`);
    expect(r!.value).toBeCloseTo(best!.v, 3);
  });

  it('tells the athlete about a new badge once the back-fill has happened', async () => {
    await h.handle.db.execute(
      sql`delete from awards where subject_id = ${athlete.athleteId} and badge_code = 'FIRST_STEPS'`,
    );
    const run = (await inject('POST', '/gamification/run', scientist.token)).json();
    expect(run.awards).toBe(1);
    expect(run.notified).toBeGreaterThanOrEqual(1);
    const [n] = await rows<{ title: string; link: string }>(sql`
      select title, link from notifications where user_id = ${athlete.userId} and template = 'badge_awarded'
        and channel = 'in_app'`);
    expect(n!.title).toMatch(/First|बैज/);
    expect(n!.link).toBe('/achievements');
  });
});

describe('profiles (P16-T02, T05)', () => {
  it('shows an athlete their level, XP, badge cabinet, streaks and personal records', async () => {
    const me = (await inject('GET', '/gamification/me', athlete.token)).json();
    expect(me).toEqual({ subjectType: 'athlete', subjectId: athlete.athleteId });
    const res = await inject('GET', `/gamification/athlete/${athlete.athleteId}`, athlete.token);
    expect(res.statusCode).toBe(200);
    const p = res.json();
    expect(p.xp.total).toBeGreaterThan(0);
    const levels = await rows<{ level: number; minXp: number; nameEn: string; nameHi: string }>(sql`
      select level, min_xp "minXp", name_en "nameEn", name_hi "nameHi" from level_definitions where subject_type = 'athlete'`);
    expect(p.level.level).toBe(levelFor(p.xp.total, levels).level);
    expect(p.badges.some((b: { earned: boolean }) => b.earned)).toBe(true);
    expect(p.badges.some((b: { earned: boolean }) => !b.earned)).toBe(true);
    const locked = p.badges.find((b: { earned: boolean; progress: unknown }) => !b.earned && b.progress);
    if (locked) expect(locked.progress.current).toBeLessThan(locked.progress.target);
    expect(p.streaks.map((s: { kind: string }) => s.kind).sort()).toEqual(['attendance', 'improvement']);
    for (const r of p.personalRecords) expect(r.previousValue).not.toBeNull();

    const seen = (
      await inject('POST', `/gamification/athlete/${athlete.athleteId}/seen`, athlete.token)
    ).json();
    expect(seen.seen).toBeGreaterThan(0);
    const again = (await inject('GET', `/gamification/athlete/${athlete.athleteId}`, athlete.token)).json();
    expect(again.badges.some((b: { unseen: boolean }) => b.unseen)).toBe(false);
  });

  it('keeps profiles inside scope', async () => {
    expect((await inject('GET', `/gamification/athlete/${other.athleteId}`, athlete.token)).statusCode).toBe(
      404,
    );
    expect(
      (await inject('GET', `/gamification/athlete/${athlete.athleteId}`, district.token)).statusCode,
    ).toBe(200);
    expect(
      (await inject('GET', `/gamification/athlete/${athlete.athleteId}`, otherDistrict.token)).statusCode,
    ).toBe(404);
    expect(
      (await inject('POST', `/gamification/athlete/${athlete.athleteId}/seen`, district.token)).statusCode,
    ).toBe(403);
  });

  it("shows a coach their own achievements and not another coach's", async () => {
    const me = (await inject('GET', '/gamification/me', coach.token)).json();
    expect(me).toEqual({ subjectType: 'coach', subjectId: coach.id });
    const p = (await inject('GET', `/gamification/coach/${coach.id}`, coach.token)).json();
    expect(p.streaks.map((s: { kind: string }) => s.kind)).toEqual(['logging_weeks']);
    expect(p.badges.every((b: { code: string }) => b.code.startsWith('COACH_'))).toBe(true);
    expect(p.personalRecords).toEqual([]);
    const [peer] = await rows<{ id: string }>(sql`select id from coaches where id <> ${coach.id} limit 1`);
    expect((await inject('GET', `/gamification/coach/${peer!.id}`, coach.token)).statusCode).toBe(403);
    expect((await inject('GET', `/gamification/coach/${coach.id}`, athlete.token)).statusCode).toBe(403);
  });
});

describe('leaderboards (P16-T03, PRD §10.7)', () => {
  it('lists athlete boards to athletes and coach boards to staff', async () => {
    const { boards: mine, ageCategories } = (await inject('GET', '/leaderboards', athlete.token)).json();
    expect(ageCategories).toEqual(['U12', 'U14', 'U16', 'U18', 'U21', 'OPEN']);
    expect(mine.every((d: { subjectType: string }) => d.subjectType === 'athlete')).toBe(true);
    const staff = (await inject('GET', '/leaderboards', district.token)).json().boards;
    expect(staff.some((d: { subjectType: string }) => d.subjectType === 'coach')).toBe(true);
  });

  it("puts an athlete on their own category's board with others shown by initials", async () => {
    await h.handle.db.execute(
      sql`update leaderboard_definitions set min_participants = 2 where code = 'ATH_XP'`,
    );
    const res = await inject('GET', '/leaderboards/ATH_XP?scopeLevel=district', athlete.token);
    expect(res.statusCode).toBe(200);
    const b = res.json();
    category = b.category;
    expect(b.scope.level).toBe('district');
    expect(b.participants).toBeGreaterThanOrEqual(2);
    expect(b.hidden).toBe(false);
    const all = [...b.entries, ...(b.self ? [b.self] : [])];
    const self = all.find((e: { isSelf: boolean }) => e.isSelf);
    expect(self.subjectId).toBe(athlete.athleteId);
    for (const e of all.filter((x: { isSelf: boolean }) => !x.isSelf)) {
      expect(e.subjectId).toBeNull();
      expect(e.name).toMatch(/^\S+( \S\.)?$/);
    }
    // Ranks follow the values; equal values share a rank.
    for (let i = 1; i < b.entries.length; i++) {
      expect(b.entries[i].value).toBeLessThanOrEqual(b.entries[i - 1].value);
      if (b.entries[i].value === b.entries[i - 1].value)
        expect(b.entries[i].rank).toBe(b.entries[i - 1].rank);
    }
    // An athlete cannot point the board at another district.
    const elsewhere = (
      await inject(
        'GET',
        `/leaderboards/ATH_XP?scopeLevel=district&scopeId=${otherDistrict.scopeId}`,
        athlete.token,
      )
    ).json();
    expect(elsewhere.scope.id).toBe(b.scope.id);
  });

  it('makes staff choose one sport, age category and sex, and names athletes within their scope', async () => {
    const missing = await inject('GET', '/leaderboards/ATH_XP?scopeLevel=district', district.token);
    expect(missing.statusCode).toBe(422);
    const q = `scopeLevel=district&sportId=${category.sportId}&ageCategory=${category.ageCategory}&sex=${category.sex}`;
    const b = (await inject('GET', `/leaderboards/ATH_XP?${q}`, district.token)).json();
    expect(b.scope.id).toBe(district.scopeId);
    expect(b.entries.length).toBeGreaterThan(0);
    expect(b.entries.every((e: { subjectId: string | null }) => e.subjectId)).toBe(true);
    expect(b.entries.some((e: { subjectId: string }) => e.subjectId === athlete.athleteId)).toBe(true);
  });

  it('hides a board below its minimum participants', async () => {
    await h.handle.db.execute(
      sql`update leaderboard_definitions set min_participants = 500 where code = 'ATH_XP'`,
    );
    const b = (await inject('GET', '/leaderboards/ATH_XP?scopeLevel=district', athlete.token)).json();
    expect(b.hidden).toBe(true);
    expect(b.entries).toEqual([]);
    expect(b.self).toBeNull();
    expect(b.participants).toBeGreaterThan(0);
  });

  it('shows a coach only their own rank and the anonymous spread; officials see the board (D5)', async () => {
    await h.handle.db.execute(
      sql`update leaderboard_definitions set min_participants = 2 where code = 'COACH_XP'`,
    );
    const own = (await inject('GET', '/leaderboards/COACH_XP', coach.token)).json();
    expect(own.entries.length).toBeLessThanOrEqual(1);
    expect(own.entries.every((e: { isSelf: boolean }) => e.isSelf)).toBe(true);
    expect(own.distribution.length).toBe(own.participants);
    const official = (
      await inject('GET', `/leaderboards/COACH_XP?scopeId=${district.scopeId}`, district.token)
    ).json();
    expect(official.distribution).toBeNull();
    expect(official.entries.length).toBe(Math.min(official.participants, 20));
    expect((await inject('GET', '/leaderboards/COACH_XP', athlete.token)).statusCode).toBe(403);
  });
});

describe('record and category insights (P16-T04)', () => {
  it('gives the distance to each record and the standing in the category', async () => {
    const res = await inject('GET', `/gamification/athletes/${athlete.athleteId}/insights`, athlete.token);
    expect(res.statusCode).toBe(200);
    const v = res.json();
    expect(v.tests.length).toBeGreaterThan(0);
    for (const t of v.tests) {
      expect(t.category.participants).toBeGreaterThanOrEqual(1);
      expect(t.category.gap).toBeGreaterThanOrEqual(0);
      for (const r of t.records) {
        expect(r.gap).toBeGreaterThanOrEqual(0);
        if (r.held) expect(r.reached).toBe(true);
        if (r.holderName && !r.held) expect(r.holderName).toMatch(/^\S+( \S\.)?$/);
      }
    }
    expect(v.tests.some((t: { records: unknown[] }) => t.records.length > 0)).toBe(true);
    expect(
      (await inject('GET', `/gamification/athletes/${other.athleteId}/insights`, athlete.token)).statusCode,
    ).toBe(404);
  });
});
