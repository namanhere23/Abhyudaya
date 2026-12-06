import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { ROLES, type Role } from '@khel/core';
import { loadReferenceFile, schema as s } from '@khel/db';
import { createHarness, type Harness } from '../test/harness';
import { maskFields } from './masking';
import type { AuthUser } from './types';

const GRANTS = loadReferenceFile('access.json').grants as Record<string, Record<string, string>>;
const CAPABILITIES = Object.keys(GRANTS);

/** Probe routes: one per capability, plus scoped athlete reads, so the real HTTP pipeline is tested. */
async function probes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  for (const cap of CAPABILITIES) {
    r.get(`/__probe/cap/${cap}`, { config: { permission: cap, audit: false } }, async (req) => ({
      rule: req.grantRule,
    }));
  }
  r.get('/__probe/athletes/:id', {
    schema: { params: z.object({ id: z.uuid() }) },
    config: { permission: 'athletes.view', audit: false },
    handler: async (req) => {
      await app.services.policy.assertAthlete(req.user!, 'athletes.view', req.params.id);
      return { ok: true };
    },
  });
  r.get('/__probe/athletes', {
    config: { permission: 'athletes.view', audit: false },
    handler: async (req) => {
      const filter = await app.services.policy.athleteFilter(req.user!, 'athletes.view');
      const rows = await app.services.db.select({ id: s.athletes.id }).from(s.athletes).where(filter);
      return { ids: rows.map((r) => r.id) };
    },
  });
}

let h: Harness;
const tokens = new Map<Role, string>();
let ids: Record<string, string>;

beforeAll(async () => {
  h = await createHarness({ modules: [probes] });
  const db = h.handle.db;
  const [inst] = await db.select().from(s.institutions).limit(1);
  // Roles without a demo persona get a test position.
  for (const role of ['test_admin', 'medical_staff', 'panel_member'] as Role[]) {
    const [u] = await db
      .insert(s.users)
      .values({ displayName: `Test ${role}`, isDemo: true })
      .returning();
    await db
      .insert(s.positions)
      .values({
        title: `Test ${role}`,
        role,
        scopeLevel: role === 'panel_member' ? 'state' : 'institution',
        scopeId: role === 'panel_member' ? null : inst!.id,
        holderUserId: u!.id,
        isDemo: true,
      });
  }
  for (const role of ROLES) tokens.set(role, (await h.tokenFor(role)).token);

  const one = async (q: ReturnType<typeof sql>) => {
    const res = await db.execute(q);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return String((res as any).rows[0].id);
  };
  ids = {
    asha: await one(sql`select id from athletes where name_en = 'Asha Verma'`),
    // same institution as Asha, different squad (not Sunita's)
    ashaInstOther: await one(
      sql`select a.id from athletes a join enrolments e on e.athlete_id = a.id where a.primary_institution_id = (select primary_institution_id from athletes where name_en = 'Asha Verma') and e.squad_id not in (select squad_id from enrolments where athlete_id = (select id from athletes where name_en = 'Asha Verma')) limit 1`,
    ),
    vnsAthlete: await one(
      sql`select a.id from athletes a join institutions i on i.id = a.primary_institution_id join districts d on d.id = i.district_id where d.code = 'UP-VNS' limit 1`,
    ),
    lkoDistrict: await one(sql`select id from districts where code = 'UP-LKO'`),
    vnsDistrict: await one(sql`select id from districts where code = 'UP-VNS'`),
  };
});
afterAll(() => h.close());

describe('role × capability matrix (PRD §20.3)', () => {
  it('the seeded matrix is enforced on real routes for every role and capability', async () => {
    const mismatches: string[] = [];
    for (const role of ROLES) {
      for (const cap of CAPABILITIES) {
        const res = await h.inject('GET', `/api/v1/__probe/cap/${cap}`, { token: tokens.get(role) });
        const expected = GRANTS[cap]![role];
        const ok = expected ? res.statusCode === 200 && res.json().rule === expected : res.statusCode === 403;
        if (!ok) mismatches.push(`${role} × ${cap}: got ${res.statusCode} ${res.body}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('PRD §20.3 spot checks: medical notes, coach development data, configuration', async () => {
    const cap = async (role: Role, c: string) =>
      (await h.inject('GET', `/api/v1/__probe/cap/${c}`, { token: tokens.get(role) })).statusCode;
    expect(await cap('medical_staff', 'medical.view')).toBe(200);
    expect(await cap('coach', 'medical.view')).toBe(403);
    expect(await cap('district_officer', 'medical.view')).toBe(403);
    expect(await cap('institution_head', 'coach_dev.view')).toBe(403);
    expect(await cap('coach', 'coach_dev.view')).toBe(200);
    expect(await cap('auditor', 'results.enter')).toBe(403);
    expect(await cap('mis_admin', 'config.manage')).toBe(200);
    // Assessments: exceptional results are verified at district level and above; the library is the state's.
    expect(await cap('district_officer', 'results.verify')).toBe(200);
    expect(await cap('institution_head', 'results.verify')).toBe(403);
    expect(await cap('coach', 'results.verify')).toBe(403);
    expect(await cap('sports_scientist', 'tests.manage')).toBe(200);
    expect(await cap('coach', 'tests.manage')).toBe(403);
    expect(await cap('auditor', 'assessments.manage')).toBe(403);
  });

  it('a grant changed in the database takes effect after reload, without code changes', async () => {
    await h.handle.db
      .delete(s.capabilityGrants)
      .where(and(eq(s.capabilityGrants.role, 'coach'), eq(s.capabilityGrants.capability, 'goals.manage')));
    await h.app.services.policy.load(true);
    expect(
      (await h.inject('GET', '/api/v1/__probe/cap/goals.manage', { token: tokens.get('coach') })).statusCode,
    ).toBe(403);
    await h.handle.db
      .insert(s.capabilityGrants)
      .values({ role: 'coach', capability: 'goals.manage', rule: 'own' });
    await h.app.services.policy.load(true);
    expect(
      (await h.inject('GET', '/api/v1/__probe/cap/goals.manage', { token: tokens.get('coach') })).statusCode,
    ).toBe(200);
  });
});

describe('scope and relationships (PRD §20.2)', () => {
  const read = async (token: string, id: string) =>
    (await h.inject('GET', `/api/v1/__probe/athletes/${id}`, { token })).statusCode;

  it('district officers see their district only; out-of-scope records are 404', async () => {
    const lko = await h.tokenFor('district_officer', eq(s.positions.scopeId, ids.lkoDistrict!));
    expect(await read(lko.token, ids.asha!)).toBe(200);
    expect(await read(lko.token, ids.vnsAthlete!)).toBe(404);
    const list = await h.inject('GET', '/api/v1/__probe/athletes', { token: lko.token });
    const expected = await h.handle.db.execute(
      sql`select count(*)::int as n from athletes a join institutions i on i.id = a.primary_institution_id where i.district_id = ${ids.lkoDistrict}`,
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(list.json().ids.length).toBe(Number((expected as any).rows[0].n));
  });

  it('division officers see every district of their division', async () => {
    const [lkoDist] = await h.handle.db
      .select()
      .from(s.districts)
      .where(eq(s.districts.id, ids.lkoDistrict!));
    const div = await h.tokenFor('division_officer', eq(s.positions.scopeId, lkoDist!.divisionId));
    expect(await read(div.token, ids.asha!)).toBe(200);
    const [vnsDist] = await h.handle.db
      .select()
      .from(s.districts)
      .where(eq(s.districts.id, ids.vnsDistrict!));
    expect(await read(div.token, ids.vnsAthlete!)).toBe(
      lkoDist!.divisionId === vnsDist!.divisionId ? 200 : 404,
    );
  });

  it('coaches see only athletes in their assigned squads; the institution head sees the whole institution', async () => {
    const sunita = await h.tokenFor(
      'coach',
      sql`${s.positions.holderUserId} = (select id from users where phone = '9000000001')`,
    );
    expect(await read(sunita.token, ids.asha!)).toBe(200);
    expect(await read(sunita.token, ids.ashaInstOther!)).toBe(404);
    const [asha] = await h.handle.db.select().from(s.athletes).where(eq(s.athletes.id, ids.asha!));
    const head = await h.tokenFor('institution_head', eq(s.positions.scopeId, asha!.primaryInstitutionId!));
    expect(await read(head.token, ids.asha!)).toBe(200);
    expect(await read(head.token, ids.ashaInstOther!)).toBe(200);
    expect(await read(head.token, ids.vnsAthlete!)).toBe(404);
  });

  it('a coach loses access when the squad assignment ends', async () => {
    const sunita = await h.tokenFor(
      'coach',
      sql`${s.positions.holderUserId} = (select id from users where phone = '9000000001')`,
    );
    await h.handle.db.execute(
      sql`update squad_coaches set valid_to = current_date - 1 where coach_id = (select id from coaches where name_en = 'Sunita Yadav')`,
    );
    try {
      expect(await read(sunita.token, ids.asha!)).toBe(404);
    } finally {
      await h.handle.db.execute(
        sql`update squad_coaches set valid_to = null where coach_id = (select id from coaches where name_en = 'Sunita Yadav')`,
      );
    }
  });

  it('guardians see their own child and athletes see only themselves', async () => {
    const guardian = await h.tokenFor('guardian');
    const athlete = await h.tokenFor('athlete');
    expect(await read(guardian.token, ids.asha!)).toBe(200);
    expect(await read(guardian.token, ids.ashaInstOther!)).toBe(404);
    expect(await read(athlete.token, ids.asha!)).toBe(200);
    expect(await read(athlete.token, ids.vnsAthlete!)).toBe(404);
    const list = await h.inject('GET', '/api/v1/__probe/athletes', { token: athlete.token });
    expect(list.json().ids).toEqual([ids.asha]);
  });
});

describe('break-glass access (PRD §20.4)', () => {
  it('grants time-boxed, audited access to one out-of-scope athlete', async () => {
    const vnsOfficer = await h.tokenFor('district_officer', eq(s.positions.scopeId, ids.vnsDistrict!));
    const read = async () =>
      (await h.inject('GET', `/api/v1/__probe/athletes/${ids.asha}`, { token: vnsOfficer.token })).statusCode;
    expect(await read()).toBe(404);

    const coach = await h.tokenFor('coach');
    expect(
      (
        await h.inject('POST', '/api/v1/admin/break-glass', {
          token: coach.token,
          body: { athleteId: ids.asha, reason: 'Medical emergency at state camp' },
        })
      ).statusCode,
    ).toBe(403);

    const short = await h.inject('POST', '/api/v1/admin/break-glass', {
      token: vnsOfficer.token,
      body: { athleteId: ids.asha, reason: 'urgent' },
    });
    expect(short.statusCode).toBe(400);
    const grant = await h.inject('POST', '/api/v1/admin/break-glass', {
      token: vnsOfficer.token,
      body: { athleteId: ids.asha, reason: 'Medical emergency at state camp' },
    });
    expect(grant.statusCode).toBe(201);
    const hours = (new Date(grant.json().expiresAt).getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);
    expect(await read()).toBe(200);
    const audited = await h.handle.db
      .select()
      .from(s.auditEvents)
      .where(eq(s.auditEvents.action, 'break_glass.granted'));
    expect(audited.at(-1)).toMatchObject({ objectId: ids.asha, actorUserId: vnsOfficer.userId });

    await h.handle.db.execute(
      sql`update break_glass_grants set expires_at = now() - interval '1 minute' where user_id = ${vnsOfficer.userId}`,
    );
    expect(await read()).toBe(404);
  });
});

describe('field masking', () => {
  const principal = (role: Role): AuthUser => ({
    userId: 'u',
    positionId: 'p',
    role,
    scopeLevel: 'institution',
    scopeId: null,
    deviceId: null,
    demo: true,
  });

  it('hides medical notes from everyone without medical.view', async () => {
    const row = { id: 'i1', bodyArea: 'hamstring', medicalNotes: 'Grade 1 strain' };
    const coach = await maskFields(h.app.services.policy, principal('coach'), 'injury', row);
    expect(coach.medicalNotes).toBeNull();
    expect(coach.maskedFields).toEqual(['medicalNotes']);
    expect(coach.bodyArea).toBe('hamstring');
    const medic = await maskFields(h.app.services.policy, principal('medical_staff'), 'injury', row);
    expect(medic.medicalNotes).toBe('Grade 1 strain');
    expect(medic.maskedFields).toBeUndefined();
  });

  it("hides minors' guardian contacts from roles without athletes.manage, except the family itself", async () => {
    const row = { name: 'Parent', phone: '9812345678' };
    expect(
      (await maskFields(h.app.services.policy, principal('sports_scientist'), 'guardian', row)).phone,
    ).toBeNull();
    expect((await maskFields(h.app.services.policy, principal('coach'), 'guardian', row)).phone).toBe(
      '9812345678',
    );
    expect(
      (await maskFields(h.app.services.policy, principal('guardian'), 'guardian', row, { selfAccess: true }))
        .phone,
    ).toBe('9812345678');
  });

  it('hides coach development data from institution heads', async () => {
    const row = { coachId: 'c', development: { index: 0.4 } };
    expect(
      (await maskFields(h.app.services.policy, principal('institution_head'), 'coachSummary', row))
        .development,
    ).toBeNull();
    expect(
      (await maskFields(h.app.services.policy, principal('district_officer'), 'coachSummary', row))
        .development,
    ).toEqual({ index: 0.4 });
  });
});
