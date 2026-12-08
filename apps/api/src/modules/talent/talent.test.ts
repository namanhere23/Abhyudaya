import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { addDays, istToday, uuidv7 } from '@khel/core';
import { schema as s } from '@khel/db';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
let coach: string;
let coachUser: string;
let outsider: string;
let district: { token: string; userId: string };
let directorate: { token: string; userId: string };
let asha: { id: string; sportId: string; districtId: string; dob: string };

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const inject = (method: string, url: string, token: string, body?: unknown) =>
  h.inject(method as 'GET', `/api/v1${url}`, { token, body });

/** A fresh state-level panel member (the demo seed has none). */
async function panelMember(name: string) {
  const userId = uuidv7();
  const positionId = uuidv7();
  await h.handle.db.insert(s.users).values({ id: userId, displayName: name });
  await h.handle.db.insert(s.positions).values({
    id: positionId,
    title: `Selection panel: ${name}`,
    role: 'panel_member',
    scopeLevel: 'state',
    scopeId: null,
    holderUserId: userId,
  });
  return { userId, token: await h.tokenForPosition(positionId) };
}

beforeAll(async () => {
  h = await createHarness();
  await h.app.services.analyticsRunner.runAll({ asOf: istToday() });
  const [a] = await rows<typeof asha>(sql`
    select a.id, a.primary_sport_id "sportId", i.district_id "districtId", a.date_of_birth::text dob
    from athletes a join institutions i on i.id = a.primary_institution_id where a.name_en = 'Asha Verma'`);
  asha = a!;
  const [c] = await rows<{ positionId: string; userId: string }>(sql`
    select p.id "positionId", p.holder_user_id "userId" from enrolments e
    join squad_coaches sc on sc.squad_id = e.squad_id and sc.deleted_at is null
      and (sc.valid_to is null or sc.valid_to >= current_date)
    join coaches c on c.id = sc.coach_id
    join positions p on p.holder_user_id = c.user_id and p.role = 'coach' and p.is_active
    where e.athlete_id = ${asha.id} and e.status = 'active' limit 1`);
  coach = await h.tokenForPosition(c!.positionId);
  coachUser = c!.userId;
  const [o] = await rows<{ positionId: string }>(sql`
    select p.id "positionId" from positions p join institutions i on i.id = p.scope_id
    where p.role = 'coach' and p.is_active and i.district_id <> ${asha.districtId} limit 1`);
  outsider = await h.tokenForPosition(o!.positionId);
  district = await h.tokenFor('district_officer', sql`scope_id = ${asha.districtId}`);
  directorate = await h.tokenFor('directorate', sql`true`);
}, 180_000);
afterAll(() => h?.close());

describe('talent signal', () => {
  it('runs on a new deployment the first day, then only on the configured weekday', async () => {
    const runner = h.app.services.talentRunner;
    const { runWeekday } = await h.app.services.config.get<{ runWeekday: number }>('talent.signal');
    const day = (from: Date, n: number) => new Date(from.getTime() + n * 86_400_000);
    // IST mid-day, so the IST date is the UTC date.
    let offDay = new Date('2026-12-06T06:30:00Z');
    if (offDay.getUTCDay() === runWeekday) offDay = day(offDay, 1);
    let runDay = offDay;
    while (runDay.getUTCDay() !== runWeekday) runDay = day(runDay, 1);

    expect(await runner.due(offDay)).toBe(true);
    await runner.run(offDay);
    expect(await runner.due(offDay)).toBe(false);
    expect(await runner.due(runDay)).toBe(true);
    expect(await runner.due(day(runDay, 1))).toBe(false);
  });

  it('computes a signal with an interval for athletes with results, and puts flagged ones on the watchlist', async () => {
    const run = await h.app.services.talentRunner.run();
    expect(run.signals).toBeGreaterThan(10);
    const [sig] = await rows<{
      signal: number;
      lower: number;
      upper: number;
      components: Record<string, number | null>;
    }>(
      sql`select signal, lower, upper, components from talent_signals where athlete_id = ${asha.id} and is_latest`,
    );
    expect(sig!.lower).toBeLessThanOrEqual(sig!.signal);
    expect(sig!.upper).toBeGreaterThanOrEqual(sig!.signal);
    expect(sig!.components.performance).not.toBeNull();
    // A second run replaces the latest signal rather than adding another latest one.
    await h.app.services.talentRunner.run();
    const [n] = await rows<{ n: number }>(
      sql`select count(*)::int n from talent_signals where athlete_id = ${asha.id} and is_latest`,
    );
    expect(n!.n).toBe(1);
  });

  it('does not count an exceptional result until it is verified', async () => {
    const [t] = await rows<{ testCode: string }>(sql`
      select d.test_code "testCode" from derived_scores d join results r on r.id = d.result_id
      join test_versions tv on tv.id = r.test_version_id
      where d.athlete_id = ${asha.id} and r.status = 'valid' and not r.superseded and not tv.is_growth limit 1`);
    const code = t!.testCode;
    const before = await rows<{ id: string; verification: string }>(
      sql`select id, verification from results where athlete_id = ${asha.id} and test_code = ${code}`,
    );
    const facts = async () =>
      (await h.app.services.talentRunner.facts(istToday(), h.handle.db, [asha.id])).facts[0]!.tests.map(
        (x) => x.testCode,
      );
    expect(await facts()).toContain(code);
    // Every result of the test is an unverified exceptional one: the test does not count.
    await h.handle.db.execute(
      sql`update results set exceptional = true, verification = 'unverified' where athlete_id = ${asha.id} and test_code = ${code}`,
    );
    expect(await facts()).not.toContain(code);
    const evidence = (await inject('GET', `/talent/athletes/${asha.id}`, district.token)).json() as {
      tests: { testCode: string; counted: boolean }[];
    };
    expect(evidence.tests.find((x) => x.testCode === code)?.counted).toBe(false);
    // Once verified, it counts.
    await h.handle.db.execute(
      sql`update results set verification = 'verified' where athlete_id = ${asha.id} and test_code = ${code}`,
    );
    expect(await facts()).toContain(code);
    for (const r of before)
      await h.handle.db.execute(
        sql`update results set exceptional = false, verification = ${r.verification} where id = ${r.id}`,
      );
  });

  it('shows the watchlist in scope with its make-up, and hides athletes out of scope', async () => {
    const res = await inject('GET', '/talent/watchlist', district.token);
    expect(res.statusCode).toBe(200);
    const list = res.json() as { districtId: string; flags: string[] }[];
    expect(list.every((x) => x.districtId === asha.districtId)).toBe(true);
    const mk = (await inject('GET', '/talent/watchlist/makeup', district.token)).json() as {
      pool: number;
      shortlist: number;
      makeup: Record<string, { key: string; poolShare: number }[]>;
    };
    expect(mk.pool).toBeGreaterThanOrEqual(mk.shortlist);
    expect(Object.keys(mk.makeup).sort()).toEqual(['district', 'maturity', 'relativeAgeQuarter', 'sex']);
    expect((await inject('GET', `/talent/athletes/${asha.id}`, outsider)).statusCode).toBe(404);
  });
});

describe('nominations', () => {
  let nominationId: string;

  it('lets a coach nominate their athlete, tells the district officer and refuses a second open nomination', async () => {
    const res = await inject('POST', '/talent/nominations', coach, {
      athleteId: asha.id,
      reason: 'Quick learner, top of the squad in sprints',
    });
    expect(res.statusCode).toBe(201);
    nominationId = (res.json() as { id: string }).id;
    const [n] = await rows<{ n: number }>(
      sql`select count(*)::int n from notifications where user_id = ${district.userId} and template = 'nomination_new' and channel = 'in_app'`,
    );
    expect(n!.n).toBe(1);
    const again = await inject('POST', '/talent/nominations', coach, {
      athleteId: asha.id,
      reason: 'Again, please',
    });
    expect(again.statusCode).toBe(422);
    expect((again.json() as { code: string }).code).toBe('already_nominated');
    expect(
      (
        await inject('POST', '/talent/nominations', outsider, {
          athleteId: asha.id,
          reason: 'Not my athlete',
        })
      ).statusCode,
    ).toBe(404);
    // A nominated athlete is on the watchlist whatever their signal.
    const list = (await inject('GET', '/talent/watchlist', district.token)).json() as {
      athleteId: string;
      nominations: number;
    }[];
    expect(list.find((x) => x.athleteId === asha.id)?.nominations).toBe(1);
  });

  it('escalates a nomination not acknowledged within the configured days', async () => {
    const days = await h.app.services.config.getNumber('talent.nomination_ack_days');
    expect(await h.app.services.nominations.escalate(addDays(new Date(), days - 1))).toBe(0);
    expect(await h.app.services.nominations.escalate(addDays(new Date(), days + 1))).toBe(1);
    const [n] = await rows<{ status: string; evidence: { escalatedTo: string | null } }>(
      sql`select status, evidence from nominations where id = ${nominationId}`,
    );
    expect(n!.status).toBe('escalated');
    expect(n!.evidence.escalatedTo).toBeTruthy();
    const [waiting] = await rows<{ n: number }>(
      sql`select count(*)::int n from notifications where user_id = ${coachUser} and template = 'nomination_waiting' and channel = 'in_app'`,
    );
    expect(waiting!.n).toBe(1);
  });

  it('records a review with its reason and acknowledges the open nomination', async () => {
    const noReason = await inject('POST', `/talent/athletes/${asha.id}/actions`, district.token, {
      action: 'invite',
      reason: '',
    });
    expect(noReason.statusCode).toBe(400);
    expect(
      (
        await inject('POST', `/talent/athletes/${asha.id}/actions`, coach, {
          action: 'invite',
          reason: 'Strong sprinter',
        })
      ).statusCode,
    ).toBe(403);
    const res = await inject('POST', `/talent/athletes/${asha.id}/actions`, district.token, {
      action: 'invite',
      reason: 'Strong sprint results, invite to the zonal trial',
    });
    expect(res.statusCode).toBe(200);
    expect((res.json() as { acknowledged: number }).acknowledged).toBe(1);
    const [n] = await rows<{ status: string }>(
      sql`select status from nominations where id = ${nominationId}`,
    );
    expect(n!.status).toBe('acknowledged');
  });
});

describe('selections', () => {
  let selectionId: string;
  let candidates: { id: string; maskedCode: string; name: string | null }[];
  let panel: { userId: string; token: string };

  it('builds a masked candidate pool from the criteria', async () => {
    const res = await inject('POST', '/selections', directorate.token, {
      name: 'Sports hostel intake 2027',
      sportId: asha.sportId,
      ageMin: 8,
      ageMax: 20,
      intake: 3,
      criteria: {},
    });
    expect(res.statusCode).toBe(201);
    selectionId = (res.json() as { id: string }).id;
    const pool = await inject('POST', `/selections/${selectionId}/pool`, directorate.token);
    expect((pool.json() as { candidates: number }).candidates).toBeGreaterThan(3);
    const detail = (await inject('GET', `/selections/${selectionId}`, directorate.token)).json() as {
      masked: boolean;
      candidates: typeof candidates;
    };
    expect(detail.masked).toBe(true);
    expect(detail.candidates.every((c) => c.name === null && /^C-\d+$/.test(c.maskedCode))).toBe(true);
    candidates = detail.candidates;
  });

  it('shows names only to a manager who unmasks, and audits it', async () => {
    const res = (await inject('GET', `/selections/${selectionId}?unmask=true`, directorate.token)).json() as {
      masked: boolean;
      candidates: { name: string | null }[];
    };
    expect(res.masked).toBe(false);
    expect(res.candidates.every((c) => c.name)).toBe(true);
    const [a] = await rows<{ n: number }>(
      sql`select count(*)::int n from audit_events where action = 'selection.unmask' and object_id = ${selectionId}`,
    );
    expect(a!.n).toBe(1);
  });

  it('refuses a coach of a candidate and hostel staff on the panel', async () => {
    const coachRes = await inject('POST', `/selections/${selectionId}/panel`, directorate.token, {
      userId: coachUser,
    });
    expect(coachRes.statusCode).toBe(422);
    expect((coachRes.json() as { code: string }).code).toBe('panel_conflict');
    const [staff] = await rows<{ userId: string }>(sql`
      select p.holder_user_id "userId" from positions p join institutions i on i.id = p.scope_id
      where p.scope_level = 'institution' and p.is_active and i.type in ('sports_hostel', 'sports_college') limit 1`);
    if (staff) {
      const staffRes = await inject('POST', `/selections/${selectionId}/panel`, directorate.token, {
        userId: staff.userId,
      });
      expect(staffRes.statusCode).toBe(422);
    }
  });

  it('gives a panel member time-limited, masked access', async () => {
    panel = await panelMember('Panel Member One');
    expect((await inject('GET', `/selections/${selectionId}`, panel.token)).statusCode).toBe(404);
    const eligible = (
      await inject('GET', `/selections/${selectionId}/panel/eligible`, directorate.token)
    ).json() as {
      userId: string;
      conflict: string | null;
    }[];
    expect(eligible.find((e) => e.userId === panel.userId)).toMatchObject({ conflict: null });
    const add = await inject('POST', `/selections/${selectionId}/panel`, directorate.token, {
      userId: panel.userId,
    });
    expect(add.statusCode).toBe(201);
    const days = await h.app.services.config.getNumber('talent.panel_access_days');
    const expiresAt = new Date((add.json() as { expiresAt: string }).expiresAt);
    expect(expiresAt.getTime()).toBeLessThanOrEqual(addDays(new Date(), days).getTime() + 1000);
    const asPanel = (await inject('GET', `/selections/${selectionId}?unmask=true`, panel.token)).json() as {
      masked: boolean;
      candidates: { name: string | null }[];
    };
    expect(asPanel.masked).toBe(true);
    expect(asPanel.candidates.every((c) => c.name === null)).toBe(true);
    const listRes = await inject('GET', '/selections', panel.token);
    expect(listRes.statusCode, listRes.body).toBe(200);
    const list = listRes.json() as { id: string }[];
    expect(list.map((x) => x.id)).toEqual([selectionId]);
    // After expiry the selection is gone for them.
    await expect(
      h.app.services.selections.get(
        { ...(await h.app.services.tokens.verify(panel.token)) },
        selectionId,
        false,
        addDays(new Date(), days + 1),
      ),
    ).rejects.toThrow();
  });

  it('compares 2 to 6 candidates side by side', async () => {
    const bad = await inject(
      'GET',
      `/selections/${selectionId}/compare?ids=${candidates[0]!.id}`,
      panel.token,
    );
    expect(bad.statusCode).toBe(422);
    const ids = candidates
      .slice(0, 3)
      .map((c) => c.id)
      .join(',');
    const ok = await inject('GET', `/selections/${selectionId}/compare?ids=${ids}`, panel.token);
    expect(ok.statusCode).toBe(200);
    expect((ok.json() as unknown[]).length).toBe(3);
  });

  it('needs a reason for every decision, shows make-up before confirming and tells families after', async () => {
    const c0 = candidates[0]!;
    const noReason = await inject(
      'POST',
      `/selections/${selectionId}/candidates/${c0.id}/decision`,
      panel.token,
      { decision: 'selected' },
    );
    expect(noReason.statusCode).toBe(400);
    const before = (await inject('GET', `/selections/${selectionId}/makeup`, panel.token)).json() as {
      basis: string;
      shortlist: number;
    };
    expect(before).toMatchObject({ basis: 'top_signal', shortlist: 3 });
    const ok = await inject('POST', `/selections/${selectionId}/candidates/${c0.id}/decision`, panel.token, {
      decision: 'selected',
      reason: 'Best sprint and jump percentiles in the pool',
    });
    expect(ok.statusCode).toBe(200);
    const after = (await inject('GET', `/selections/${selectionId}/makeup`, panel.token)).json() as {
      basis: string;
      shortlist: number;
    };
    expect(after).toMatchObject({ basis: 'decisions', shortlist: 1 });
    const early = await inject('POST', `/selections/${selectionId}/finalize`, directorate.token);
    expect((early.json() as { code: string }).code).toBe('undecided_candidates');
    expect((await inject('POST', `/selections/${selectionId}/finalize`, panel.token)).statusCode).toBe(403);
    for (const c of candidates.slice(1))
      await inject('POST', `/selections/${selectionId}/candidates/${c.id}/decision`, directorate.token, {
        decision: 'not_selected',
        reason: 'Below the intake on the evidence',
      });
    const fin = await inject('POST', `/selections/${selectionId}/finalize`, directorate.token);
    expect(fin.statusCode).toBe(200);
    expect((fin.json() as { notified: number }).notified).toBeGreaterThan(0);
    const repeated = await inject('POST', `/selections/${selectionId}/finalize`, directorate.token);
    expect(repeated.statusCode).toBe(200);
    expect(repeated.json()).toMatchObject({ status: 'decided', notified: 0 });
  });

  it('exports a bilingual evidence pack as PDF', async () => {
    const res = await inject(
      'GET',
      `/selections/${selectionId}/candidates/${candidates[0]!.id}/evidence.pdf`,
      panel.token,
    );
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
  });
});

describe('trials', () => {
  it('registers prospects, scores them, publishes the merit list and purges after retention', async () => {
    const [b] = await rows<{ code: string; testCode: string }>(sql`
      select b.code, bt.test_code "testCode" from batteries b join battery_tests bt on bt.battery_id = b.id
      order by b.code, bt.sort_order limit 1`);
    const created = await inject('POST', '/trials', district.token, {
      name: 'Barabanki open trial',
      sportId: asha.sportId,
      heldOn: istToday(),
      batteryCode: b!.code,
    });
    expect(created.statusCode).toBe(201);
    const trialId = (created.json() as { id: string }).id;
    const add = (body: Record<string, unknown>) =>
      inject('POST', `/trials/${trialId}/prospects`, district.token, body);
    const p1 = (
      await add({
        name: 'Ramesh Kumar',
        dateOfBirth: '2014-03-01',
        sex: 'M',
        consentMethod: 'paper_guardian_otp',
      })
    ).json() as { id: string };
    const p2 = (
      await add({
        name: 'Sunita Devi',
        dateOfBirth: '2014-06-01',
        sex: 'F',
        consentMethod: 'paper_guardian_otp',
        talentPoolOptIn: true,
      })
    ).json() as { id: string };
    const unknown = await inject('PUT', `/trials/${trialId}/prospects/${p1.id}/results`, district.token, {
      results: { NOT_A_TEST: 1 },
    });
    expect(unknown.statusCode).toBe(422);
    const [tv] = await rows<{ direction: string }>(
      sql`select direction from test_versions where test_code = ${b!.testCode} limit 1`,
    );
    const good = tv!.direction === 'lower' ? 1 : 1000;
    const scored = await inject('PUT', `/trials/${trialId}/prospects/${p1.id}/results`, district.token, {
      results: { [b!.testCode]: good },
    });
    expect(scored.statusCode).toBe(200);
    const pub = await inject('POST', `/trials/${trialId}/publish`, district.token);
    expect(pub.statusCode).toBe(200);
    const detail = (await inject('GET', `/trials/${trialId}`, district.token)).json() as {
      prospects: { id: string; meritRank: number | null }[];
    };
    expect(detail.prospects.find((p) => p.id === p1.id)?.meritRank).toBe(1);
    expect((await inject('GET', `/trials/${trialId}`, outsider)).statusCode).toBe(403);

    const days = await h.app.services.config.getNumber('trials.prospect_retention_days');
    expect(await h.app.services.trials.purge(addDays(new Date(), days - 1))).toBe(0);
    expect(await h.app.services.trials.purge(addDays(new Date(), days + 2))).toBe(1);
    const left = await rows<{ id: string }>(sql`select id from trial_prospects where trial_id = ${trialId}`);
    expect(left.map((x) => x.id)).toEqual([p2.id]);
  });
});
