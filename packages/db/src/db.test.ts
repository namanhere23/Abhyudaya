import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { formatHumanId, isValidHumanId, uuidv7 } from '@khel/core';
import type { DbHandle } from './client';
import { hashPassword, verifyPassword } from './crypto';
import * as s from './schema';
import { loadReferenceFile, seedReference } from './seed/reference';
import { ensureDemo, seedDemo } from './seed/demo/generate';
import { hasDemoData, resetDemo } from './seed/reset';
import { createTestDb } from './testing';

const TODAY = '2026-12-01';
const count = async (h: DbHandle, table: string, where = 'true') => {
  const res = await h.db.execute(sql.raw(`select count(*)::int as n from ${table} where ${where}`));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return Number((res as any).rows[0].n);
};

describe('migrations', () => {
  let h: DbHandle;
  beforeAll(async () => (h = await createTestDb({ reference: false })));
  afterAll(() => h.close());

  it('creates every module table', async () => {
    const res = await h.db.execute(
      sql`select count(*)::int as n from information_schema.tables where table_schema = 'public'`,
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(Number((res as any).rows[0].n)).toBeGreaterThan(90);
    for (const t of [
      'athletes',
      'coaches',
      'results',
      'metric_test_mappings',
      'badge_definitions',
      'leaderboard_definitions',
      'audit_events',
      'outbox',
    ]) {
      expect(await count(h, t)).toBe(0);
    }
  });

  it('indexes every foreign key that cascades or nulls on delete', async () => {
    const res = await h.db.execute(sql`
      select c.conrelid::regclass::text || '.' || a.attname as col
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      where c.contype = 'f' and c.confdeltype in ('c', 'n')
        and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])`);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((res as any).rows.map((r: { col: string }) => r.col)).toEqual([]);
  });

  it('stamps server_seq on every write of a synced table', async () => {
    const [div] = await h.db.insert(s.divisions).values({ code: 'T-DIV', name: 'Test' }).returning();
    const [dist] = await h.db
      .insert(s.districts)
      .values({ code: 'T-DST', name: 'Test', divisionId: div!.id })
      .returning();
    const [inst] = await h.db
      .insert(s.institutions)
      .values({
        humanId: formatHumanId('institution', 9001),
        name: 'Test Centre',
        type: 'stadium',
        districtId: dist!.id,
      })
      .returning();
    const first = inst!.serverSeq;
    expect(first).toBeGreaterThan(0);
    const [upd] = await h.db
      .update(s.institutions)
      .set({ name: 'Renamed' })
      .where(eq(s.institutions.id, inst!.id))
      .returning();
    expect(upd!.serverSeq).toBeGreaterThan(first!);
  });
});

describe('reference seed', () => {
  let h: DbHandle;
  beforeAll(async () => (h = await createTestDb()));
  afterAll(() => h.close());

  it('loads the master data', async () => {
    expect(await count(h, 'districts')).toBe(75);
    expect(await count(h, 'divisions')).toBe(18);
    expect(await count(h, 'sports')).toBeGreaterThanOrEqual(12);
    expect(await count(h, 'tests')).toBe(16);
    expect(await count(h, 'metric_definitions')).toBe(4);
    expect(await count(h, 'alert_rules')).toBe(9);
    expect(await count(h, 'badge_definitions', `subject_type = 'coach'`)).toBeGreaterThanOrEqual(10);
    expect(await count(h, 'capability_grants')).toBeGreaterThan(100);
    expect(await count(h, 'consent_notices')).toBe(1);
  });

  it('is idempotent and keeps administrator changes to configuration', async () => {
    await h.db
      .update(s.configSettings)
      .set({ value: 45 })
      .where(eq(s.configSettings.key, 'auth.web_idle_minutes'));
    const tables = [
      'districts',
      'sports',
      'sport_events',
      'test_versions',
      'battery_tests',
      'metric_test_mappings',
      'alert_rules',
      'reason_codes',
      'badge_definitions',
      'level_definitions',
      'leaderboard_definitions',
      'kpi_definitions',
      'capability_grants',
      'config_settings',
    ];
    const before = await Promise.all(tables.map((t) => count(h, t)));
    await seedReference(h.db);
    expect(await Promise.all(tables.map((t) => count(h, t)))).toEqual(before);
    const [cfg] = await h.db
      .select()
      .from(s.configSettings)
      .where(eq(s.configSettings.key, 'auth.web_idle_minutes'));
    expect(cfg!.value).toBe(45);
  });

  it('metric mappings reference real tests and weights sum to 1 in every age context', async () => {
    const tests = new Set((await h.db.select({ code: s.tests.code }).from(s.tests)).map((t) => t.code));
    const maps = await h.db.select().from(s.metricTestMappings);
    for (const m of maps) expect(tests.has(m.testCode), m.testCode).toBe(true);
    const metrics = await h.db.select().from(s.metricDefinitions);
    for (const metric of metrics) {
      for (const age of [9, 12, 13.5, 14, 16, 20]) {
        const total = maps
          .filter(
            (m) => m.metricCode === metric.code && m.sportCode === null && age >= m.ageMin && age <= m.ageMax,
          )
          .reduce((sum, m) => sum + m.weight, 0);
        expect(total, `${metric.code} @ ${age}`).toBeCloseTo(1, 6);
      }
    }
  });

  it('battery tests, badges and leaderboards point at defined tests and metrics', async () => {
    const tests = new Set((await h.db.select({ code: s.tests.code }).from(s.tests)).map((t) => t.code));
    const metricCodes = new Set(
      (await h.db.select({ code: s.metricDefinitions.code }).from(s.metricDefinitions)).map((m) => m.code),
    );
    for (const bt of await h.db.select().from(s.batteryTests))
      expect(tests.has(bt.testCode), bt.testCode).toBe(true);
    for (const lb of await h.db.select().from(s.leaderboardDefinitions)) {
      if (lb.measure === 'test') expect(tests.has(lb.measureCode!), lb.code).toBe(true);
      if (lb.measure === 'metric') expect(metricCodes.has(lb.measureCode!), lb.code).toBe(true);
      expect(lb.minParticipants).toBeGreaterThanOrEqual(5);
    }
    const metricFacts =
      JSON.stringify(loadReferenceFile('gamification.json').badges).match(/metric\.([a-z_]+)\.score/g) ?? [];
    for (const f of metricFacts) expect(metricCodes.has(f.split('.')[1]!), f).toBe(true);
    const coachBoard = await h.db
      .select()
      .from(s.leaderboardDefinitions)
      .where(eq(s.leaderboardDefinitions.code, 'COACH_DEVELOPMENT'));
    expect(coachBoard[0]!.visibility).toBe('officials_and_self');
  });
});

describe('demo seed', () => {
  let h: DbHandle;
  beforeAll(async () => (h = await createTestDb({ demo: true })));
  afterAll(() => h.close());

  it('stamps a rising server sequence on insert, update and soft delete, and bumps the version', async () => {
    expect(await count(h, 'athletes', 'server_seq is null')).toBe(0);
    expect(await count(h, 'results', 'server_seq is null')).toBe(0);
    const seq = async (id: string) =>
      Number(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ((await h.db.execute(sql`select server_seq from squads where id = ${id}`)) as any).rows[0].server_seq,
      );
    const [squad] = await h.db.select().from(s.squads).limit(1);
    const before = await seq(squad!.id);
    await h.db
      .update(s.squads)
      .set({ name: `${squad!.name} (renamed)` })
      .where(eq(s.squads.id, squad!.id));
    const afterUpdate = await seq(squad!.id);
    expect(afterUpdate).toBeGreaterThan(before);
    const [renamed] = await h.db.select().from(s.squads).where(eq(s.squads.id, squad!.id));
    expect(renamed!.version).toBe(squad!.version + 1); // bumped by the trigger, not by the caller
    await h.db.update(s.squads).set({ deletedAt: new Date() }).where(eq(s.squads.id, squad!.id));
    expect(await seq(squad!.id)).toBeGreaterThan(afterUpdate);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const max = ((await h.db.execute(sql`select max(server_seq)::bigint as m from athletes`)) as any).rows[0]
      .m;
    expect(Number(max)).toBeLessThan(await seq(squad!.id));
  });

  it('creates a demo population flagged is_demo', async () => {
    expect(await count(h, 'institutions')).toBe(24);
    expect(await count(h, 'institutions', 'not is_demo')).toBe(0);
    expect(await count(h, 'athletes')).toBeGreaterThan(150);
    expect(await count(h, 'athletes', 'not is_demo')).toBe(0);
    expect(await count(h, 'coaches')).toBeGreaterThanOrEqual(60);
    expect(await count(h, 'results')).toBeGreaterThan(2000);
    expect(await count(h, 'attendance')).toBeGreaterThan(1000);
    expect(await count(h, 'competition_results')).toBeGreaterThan(50);
    for (const role of [
      'directorate',
      'mis_admin',
      'auditor',
      'sports_scientist',
      'division_officer',
      'district_officer',
      'institution_head',
      'coach',
      'athlete',
      'guardian',
    ]) {
      expect(await count(h, 'positions', `role = '${role}'`), role).toBeGreaterThan(0);
    }
  });

  it('issues unique, valid permanent IDs', async () => {
    const ath = await h.db.select({ id: s.athletes.humanId }).from(s.athletes);
    const coaches = await h.db.select({ id: s.coaches.humanId }).from(s.coaches);
    const ids = [...ath, ...coaches].map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(isValidHumanId(id), id).toBe(true);
  });

  it('every minor has a guardian and consent, and results stay plausible', async () => {
    const minorsWithoutGuardian = await count(
      h,
      'athletes a',
      `a.date_of_birth > date '${TODAY}' - interval '18 years' and not exists (select 1 from guardians g where g.athlete_id = a.id)`,
    );
    expect(minorsWithoutGuardian).toBe(0);
    expect(
      await count(h, 'athletes a', 'not exists (select 1 from consents c where c.athlete_id = a.id)'),
    ).toBe(0);
    expect(await count(h, 'results', 'value is null')).toBe(0);
  });

  it('contains the planted cases of PRD Appendix C.3', async () => {
    const [asha] = await h.db.select().from(s.athletes).where(eq(s.athletes.nameEn, 'Asha Verma'));
    expect(asha).toBeDefined();
    const code = await sprintCode(h, asha!.id);
    const sprints = await h.db
      .select()
      .from(s.results)
      .where(and(eq(s.results.athleteId, asha!.id), eq(s.results.testCode, code)))
      .orderBy(s.results.measuredOn);
    const last = sprints.slice(-3).map((r) => r.value);
    expect(last.length).toBe(3);
    expect(last[2]!).toBeGreaterThanOrEqual(last[0]! - 0.05); // no longer getting faster

    const [kavya] = await h.db.select().from(s.athletes).where(eq(s.athletes.nameEn, 'Kavya Singh'));
    expect(kavya!.dateOfBirth.slice(5, 7)).toBe('12'); // late-born in the selection year

    const [rohit] = await h.db.select().from(s.athletes).where(eq(s.athletes.nameEn, 'Rohit Kumar'));
    const injuries = await h.db.select().from(s.injuries).where(eq(s.injuries.athleteId, rohit!.id));
    expect(injuries.some((i) => i.returnedOn === null && i.expectedReturnOn! < TODAY)).toBe(true);

    const [vikas] = await h.db.select().from(s.athletes).where(eq(s.athletes.nameEn, 'Vikas Nishad'));
    const recent = await h.db.execute(
      sql`select a.status from attendance a join training_sessions t on t.id = a.session_id where a.athlete_id = ${vikas!.id} order by t.session_date desc limit 4`,
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((recent as any).rows.map((r: { status: string }) => r.status)).toEqual([
      'unexplained',
      'unexplained',
      'unexplained',
      'unexplained',
    ]);

    const [ramesh] = await h.db.select().from(s.coaches).where(eq(s.coaches.nameEn, 'Ramesh Pal'));
    const poor = await count(
      h,
      'facilities',
      `institution_id = '${ramesh!.primaryInstitutionId}' and condition in ('poor','unavailable')`,
    );
    expect(poor).toBeGreaterThan(0);

    const overdue = await count(
      h,
      'institutions i',
      `not exists (select 1 from assessment_events e where e.institution_id = i.id and e.held_on > date '${TODAY}' - interval '100 days')`,
    );
    expect(overdue).toBeGreaterThanOrEqual(1);
  });

  it('is deterministic for a given seed', async () => {
    const snapshot = async () => {
      const db = await createTestDb();
      await seedDemo(db.db, { seed: 7, scale: 0.05, attendanceWeeks: 1, today: TODAY });
      const names = (await db.db.select({ n: s.athletes.nameEn, d: s.athletes.dateOfBirth }).from(s.athletes))
        .map((r) => `${r.n}|${r.d}`)
        .sort();
      const values = (await db.db.select({ v: s.results.value }).from(s.results)).map((r) => r.v).sort();
      await db.close();
      return { names, values };
    };
    const [a, b] = [await snapshot(), await snapshot()];
    expect(a.names.length).toBeGreaterThan(0);
    expect(a).toEqual(b);
  });

  it('refuses to load the demo twice', async () => {
    expect(await hasDemoData(h.db)).toBe(true);
    await expect(seedDemo(h.db, { scale: 0.05, attendanceWeeks: 1, today: TODAY })).rejects.toThrow(
      /already loaded/,
    );
  });

  it('leaves existing demo data and a real coach at a demo institution intact on redeploy', async () => {
    const handle = await createTestDb();
    try {
      const options = { scale: 0.05, attendanceWeeks: 1, today: TODAY };
      expect(await ensureDemo(handle.db, options)).toMatchObject({ institutions: expect.any(Number) });

      const [demoCoach] = await handle.db.select().from(s.coaches).where(eq(s.coaches.isDemo, true)).limit(1);
      const [realCoach] = await handle.db
        .insert(s.coaches)
        .values({
          ...demoCoach!,
          id: uuidv7(),
          humanId: formatHumanId('coach', 99_001, 2026),
          userId: null,
          isDemo: false,
          serverSeq: null,
        })
        .returning();

      // The old deploy ran this reset before seeding. The FK protects the real coach's institution.
      await expect(resetDemo(handle.db)).rejects.toMatchObject({
        cause: { code: '23503', constraint: 'coaches_primary_institution_id_institutions_id_fk' },
      });
      expect(await ensureDemo(handle.db, options)).toBeNull();

      const coaches = await handle.db.select().from(s.coaches).where(eq(s.coaches.id, realCoach!.id));
      expect(coaches).toEqual([realCoach]);
      const institutions = await handle.db
        .select({ isDemo: s.institutions.isDemo })
        .from(s.institutions)
        .where(eq(s.institutions.id, realCoach!.primaryInstitutionId));
      expect(institutions).toEqual([{ isDemo: true }]);
      expect(await count(handle, 'coaches', `id = '${demoCoach!.id}'`)).toBe(1);
    } finally {
      await handle.close();
    }
  });

  it('reset removes demo rows only, keeps the audit log and the demo can be regenerated', async () => {
    // Real (non-demo) records that must survive the reset.
    const [dist] = await h.db.select().from(s.districts).where(eq(s.districts.code, 'UP-AGR'));
    const [realInst] = await h.db
      .insert(s.institutions)
      .values({
        humanId: formatHumanId('institution', 8001),
        name: 'Real Centre',
        type: 'stadium',
        districtId: dist!.id,
      })
      .returning();
    const [template] = await h.db.select().from(s.athletes).limit(1);
    const [realAthlete] = await h.db
      .insert(s.athletes)
      .values({
        ...template!,
        id: uuidv7(),
        humanId: formatHumanId('athlete', 990001, 2026),
        userId: null,
        primaryInstitutionId: realInst!.id,
        isDemo: false,
        serverSeq: null,
      })
      .returning();
    const [demoAthlete] = await h.db.select().from(s.athletes).where(eq(s.athletes.isDemo, true)).limit(1);
    const [demoCoach] = await h.db.select().from(s.coaches).limit(1);

    // Plain-id references (no FK) for both a demo and a real subject.
    for (const [subjectType, subjectId] of [
      ['athlete', demoAthlete!.id],
      ['coach', demoCoach!.id],
      ['athlete', realAthlete!.id],
    ] as const) {
      await h.db.insert(s.alerts).values({
        type: 'absence',
        ruleVersion: 1,
        subjectType,
        subjectId,
        severity: 'medium',
        reasonEn: 'x',
        reasonHi: 'x',
      });
      await h.db.insert(s.awards).values({ badgeCode: 'FIRST_STEPS', subjectType, subjectId });
      await h.db
        .insert(s.xpLedger)
        .values({ subjectType, subjectId, source: 'test', sourceId: subjectId, xp: 5 });
      await h.db.insert(s.streaks).values({ subjectType, subjectId, kind: 'attendance' });
    }
    await h.db.insert(s.auditEvents).values([
      { action: 'create', objectType: 'athlete', prevHash: '0', hash: 'a1', isDemo: true },
      { action: 'view', objectType: 'athlete', prevHash: 'a1', hash: 'a2', isDemo: false },
    ]);
    const sportsBefore = await count(h, 'sports');

    await resetDemo(h.db);

    expect(await hasDemoData(h.db)).toBe(false);
    expect(await count(h, 'athletes')).toBe(1);
    expect(await count(h, 'athletes', `id = '${realAthlete!.id}'`)).toBe(1);
    expect(await count(h, 'coaches')).toBe(0);
    expect(await count(h, 'results')).toBe(0);
    expect(await count(h, 'attendance')).toBe(0);
    expect(await count(h, 'users')).toBe(0);
    expect(await count(h, 'institutions')).toBe(1);
    for (const t of ['alerts', 'awards', 'xp_ledger', 'streaks']) {
      expect(await count(h, t), t).toBe(1);
      expect(await count(h, t, `subject_id = '${realAthlete!.id}'`), t).toBe(1);
    }
    expect(await count(h, 'audit_events')).toBe(2); // hash chain intact
    expect(await count(h, 'sports')).toBe(sportsBefore);
    expect(await count(h, 'config_settings')).toBeGreaterThan(40);

    await seedDemo(h.db, { scale: 0.05, attendanceWeeks: 1, today: TODAY });
    expect(await count(h, 'athletes', 'is_demo')).toBeGreaterThan(0);
  });
});

describe('enrolment and ID constraints', () => {
  let h: DbHandle;
  beforeAll(async () => (h = await createTestDb({ demo: true })));
  afterAll(() => h.close());

  it('allows only one active primary enrolment per athlete', async () => {
    const [e] = await h.db.select().from(s.enrolments).limit(1);
    await expect(
      h.db.insert(s.enrolments).values({
        athleteId: e!.athleteId,
        institutionId: e!.institutionId,
        sportId: e!.sportId,
        status: 'active',
        startOn: TODAY,
      }),
    ).rejects.toThrow();
    await h.db.insert(s.enrolments).values({
      athleteId: e!.athleteId,
      institutionId: e!.institutionId,
      sportId: e!.sportId,
      status: 'active',
      isPrimary: false,
      startOn: TODAY,
    });
  });

  it('rejects a reused permanent ID', async () => {
    const [a] = await h.db.select().from(s.athletes).limit(1);
    await expect(h.db.insert(s.athletes).values({ ...a!, id: uuidv7(), serverSeq: null })).rejects.toThrow();
  });
});

describe('password hashing', () => {
  it('verifies the right password only', () => {
    const stored = hashPassword('Khel@2026');
    expect(verifyPassword('Khel@2026', stored)).toBe(true);
    expect(verifyPassword('khel@2026', stored)).toBe(false);
    expect(verifyPassword('x', 'garbage')).toBe(false);
  });
});

async function sprintCode(h: DbHandle, athleteId: string): Promise<string> {
  const rows = await h.db
    .select({ c: s.results.testCode })
    .from(s.results)
    .where(eq(s.results.athleteId, athleteId));
  return rows.some((r) => r.c === 'SPRINT_30M') ? 'SPRINT_30M' : 'SPRINT_50M';
}
