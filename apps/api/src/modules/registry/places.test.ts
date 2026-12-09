import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema as s } from '@khel/db';
import { createHarness, type Harness } from '../../test/harness';
import { institutionHead } from './fixtures.test-util';

let h: Harness;
let head: Awaited<ReturnType<typeof institutionHead>>;
beforeAll(async () => {
  h = await createHarness();
  head = await institutionHead(h);
});
afterAll(async () => h?.close());

describe('lookups', () => {
  it('serves the reference lists registry forms need, including the consent notice in force', async () => {
    const res = await h.inject('GET', '/api/v1/registry/lookups', { token: head.token });
    expect(res.statusCode).toBe(200);
    const l = res.json();
    expect(l.sports.length).toBeGreaterThan(5);
    expect(l.districts.length).toBeGreaterThan(0);
    expect(l.reasonCodes.exit_reason.map((r: { code: string }) => r.code)).toContain('transferred');
    expect(l.reasonCodes.duplicate_override.map((r: { code: string }) => r.code)).toContain('twins');
    expect(l.consentNotice.version).toBe('2026-v1');
  });
});

describe('institutions and facilities (FR-REG-06, Facility Index)', () => {
  it('lists institutions in scope with a Facility Index', async () => {
    const district = await h.tokenFor('district_officer', eq(s.positions.scopeId, head.districtId));
    const res = (await h.inject('GET', '/api/v1/institutions?limit=200', { token: district.token })).json();
    expect(res.items.length).toBeGreaterThan(0);
    expect(res.items.every((i: { districtId: string }) => i.districtId === head.districtId)).toBe(true);
    const mine = (await h.inject('GET', '/api/v1/institutions', { token: head.token })).json();
    expect(mine.items.map((i: { id: string }) => i.id)).toEqual([head.institutionId]);
  });

  it('recomputes the Facility Index when the inventory changes, and keeps inspection history', async () => {
    const before = (await h.inject('GET', `/api/v1/institutions/${head.institutionId}`, { token: head.token })).json();
    const sportIndex = before.facilityIndex.find((f: { sportId: string }) => f.sportId === head.sportId);
    expect(sportIndex).toBeDefined();
    const required = sportIndex.lines.map((l: { facilityTypeCode: string }) => l.facilityTypeCode) as string[];
    expect(required.length).toBeGreaterThan(0);

    const all = (await h.inject('PUT', `/api/v1/institutions/${head.institutionId}/facilities`, {
      token: head.token,
      body: { items: required.map((code) => ({ facilityTypeCode: code, count: 5, condition: 'good', lastInspectedOn: '2026-11-01' })) },
    })).json();
    const full = all.facilityIndex.find((f: { sportId: string }) => f.sportId === head.sportId);
    expect(full.index).toBe(100);
    expect(full.missing).toEqual([]);

    const poor = (await h.inject('PUT', `/api/v1/institutions/${head.institutionId}/facilities`, {
      token: head.token,
      body: { items: required.map((code) => ({ facilityTypeCode: code, count: 5, condition: 'poor', lastInspectedOn: '2026-11-20' })) },
    })).json();
    expect(poor.facilityIndex.find((f: { sportId: string }) => f.sportId === head.sportId).index).toBeLessThan(100);

    const inspections = await h.handle.db
      .select({ id: s.facilityInspections.id })
      .from(s.facilityInspections)
      .innerJoin(s.facilities, eq(s.facilities.id, s.facilityInspections.facilityId))
      .where(eq(s.facilities.institutionId, head.institutionId));
    expect(inspections.length).toBeGreaterThanOrEqual(required.length * 2);
  });

  it('rejects an unknown facility type and stale versions', async () => {
    const bad = await h.inject('PUT', `/api/v1/institutions/${head.institutionId}/facilities`, {
      token: head.token,
      body: { items: [{ facilityTypeCode: 'MOON_BASE', count: 1, condition: 'good' }] },
    });
    expect(bad.statusCode).toBe(400);
    const admin = await h.tokenFor('mis_admin');
    const stale = await h.inject('PATCH', `/api/v1/institutions/${head.institutionId}`, { token: admin.token, body: { version: 999, capacity: 10 } });
    expect(stale.statusCode).toBe(412);
  });

  it('issues a permanent institution ID', async () => {
    const admin = await h.tokenFor('mis_admin');
    const res = await h.inject('POST', '/api/v1/institutions', {
      token: admin.token,
      body: { name: 'Test Sports Hostel', type: 'sports_hostel', districtId: head.districtId, sportIds: [head.sportId] },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().humanId).toMatch(/^UPI-\d{4}-\d$/);
  });

  it('does not let an institution head create institutions', async () => {
    const res = await h.inject('POST', '/api/v1/institutions', {
      token: head.token,
      body: { name: 'Nope', type: 'stadium', districtId: head.districtId },
    });
    expect(res.statusCode).toBe(403);
  });
});

describe('coaches and squads (FR-REG-06/07)', () => {
  const phone = '9812300077';
  let coachId = '';

  it('registers a coach with a Coach ID and a sign-in scoped to the institution', async () => {
    const res = await h.inject('POST', '/api/v1/coaches', {
      token: head.token,
      body: {
        nameEn: 'Ravindra Pal',
        nameHi: 'रविंद्र पाल',
        phone,
        sex: 'M',
        employmentType: 'contractual',
        experienceYears: 6,
        institutionId: head.institutionId,
        sportIds: [head.sportId],
        qualifications: [{ name: 'NIS Diploma', year: 2016, issuer: 'NIS Patiala' }],
        createLogin: true,
      },
    });
    expect(res.statusCode).toBe(201);
    coachId = res.json().id;
    expect(res.json().humanId).toMatch(/^UPC-\d{2}-\d{5}-\d$/);
    const [user] = await h.handle.db.select().from(s.users).where(eq(s.users.phone, phone));
    const positions = await h.handle.db.select().from(s.positions).where(eq(s.positions.holderUserId, user!.id));
    expect(positions).toMatchObject([{ role: 'coach', scopeLevel: 'institution', scopeId: head.institutionId }]);

    const again = await h.inject('POST', '/api/v1/coaches', {
      token: head.token,
      body: { nameEn: 'Someone Else', phone, sex: 'M', employmentType: 'regular', institutionId: head.institutionId, sportIds: [head.sportId] },
    });
    expect(again.json().code).toBe('coach_exists');
  });

  it('resolves the signed coach card only within the viewer’s scope', async () => {
    const card = await h.inject('GET', '/api/v1/coaches/' + coachId + '/card.svg', { token: head.token });
    const url = /<a href="([^"]+)">/.exec(card.payload)?.[1];
    expect(url).toMatch(/^https:\/\/abhyudaya-1\.onrender\.com\/#\/journey\//);
    const detail = await h.inject('GET', '/api/v1/coaches/' + coachId, { token: head.token });
    expect(detail.json().journeyUrl).toBe(url);
    const lookup = '/api/v1/coaches/by-qr?payload=' + encodeURIComponent(url!);
    expect((await h.inject('GET', lookup, { token: head.token })).json()).toMatchObject({
      id: coachId,
      journeyUrl: url,
    });
    const outsider = await institutionHead(h, [head.institutionId]);
    expect((await h.inject('GET', lookup, { token: outsider.token })).statusCode).toBe(404);
    expect((await h.inject('GET', lookup)).statusCode).toBe(401);
    expect((await h.inject('GET', lookup + 'x', { token: head.token })).statusCode).toBe(404);
  });

  it('searches coaches by qualification and experience', async () => {
    const res = (await h.inject('GET', `/api/v1/coaches?qualification=NIS&experienceMin=5&institutionId=${head.institutionId}`, { token: head.token })).json();
    expect(res.items.map((c: { id: string }) => c.id)).toContain(coachId);
    const none = (await h.inject('GET', `/api/v1/coaches?experienceMin=60`, { token: head.token })).json();
    expect(none.items).toHaveLength(0);
  });

  it('creates a squad, assigns the coach from a date and ends the assignment, keeping history', async () => {
    const created = await h.inject('POST', '/api/v1/squads', {
      token: head.token,
      body: { institutionId: head.institutionId, sportId: head.sportId, name: 'U16 Evening', ageBand: 'U16', timetable: [{ weekday: 1, start: '16:30', minutes: 90 }] },
    });
    expect(created.statusCode).toBe(201);
    const squadId = created.json().id;

    const assign = await h.inject('POST', `/api/v1/squads/${squadId}/coaches`, {
      token: head.token,
      body: { coachId, role: 'head', validFrom: '2026-01-01' },
    });
    expect(assign.statusCode).toBe(201);
    const twice = await h.inject('POST', `/api/v1/squads/${squadId}/coaches`, { token: head.token, body: { coachId, role: 'assistant', validFrom: '2026-02-01' } });
    expect(twice.json().code).toBe('already_assigned');

    const end = await h.inject('POST', `/api/v1/squads/${squadId}/coaches/${assign.json().id}/end`, { token: head.token, body: { validTo: '2026-03-31' } });
    expect(end.statusCode).toBe(200);

    const detail = (await h.inject('GET', `/api/v1/squads/${squadId}`, { token: head.token })).json();
    expect(detail.assignments).toMatchObject([{ coachId, validFrom: '2026-01-01', validTo: '2026-03-31', current: false }]);
    const coach = (await h.inject('GET', `/api/v1/coaches/${coachId}`, { token: head.token })).json();
    expect(coach.assignments.map((a: { squadId: string }) => a.squadId)).toContain(squadId);
  });

  it('refuses a squad in a sport the institution does not offer', async () => {
    const offered = await h.handle.db
      .select({ sportId: s.institutionSports.sportId })
      .from(s.institutionSports)
      .where(eq(s.institutionSports.institutionId, head.institutionId));
    const [other] = (await h.handle.db.select({ id: s.sports.id }).from(s.sports).where(eq(s.sports.active, true))).filter(
      (x) => !offered.some((o) => o.sportId === x.id),
    );
    const res = await h.inject('POST', '/api/v1/squads', { token: head.token, body: { institutionId: head.institutionId, sportId: other!.id, name: 'X' } });
    expect(res.json().code).toBe('sport_not_offered');
  });

  it('serves a coach ID card', async () => {
    const res = await h.inject('GET', `/api/v1/coaches/${coachId}/card.svg`, { token: head.token });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('Ravindra Pal');
  });
});
