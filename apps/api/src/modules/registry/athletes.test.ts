import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, ne, sql } from 'drizzle-orm';
import { isValidHumanId, istToday, parseQrPayload } from '@khel/core';
import { schema as s } from '@khel/db';
import { createHarness, type Harness } from '../../test/harness';
import { institutionHead, newAthlete } from './fixtures.test-util';

let h: Harness;
let head: Awaited<ReturnType<typeof institutionHead>>;
beforeAll(async () => {
  h = await createHarness();
  head = await institutionHead(h);
});
afterAll(async () => h?.close());

const register = (body: unknown, token = head.token) => h.inject('POST', '/api/v1/athletes', { token, body });

describe('athlete registration (FR-REG-01/02)', () => {
  it('issues a permanent State Athlete ID and stores guardians, enrolment and an explicit "no consent yet"', async () => {
    const res = await register(newAthlete(head));
    expect(res.statusCode).toBe(201);
    const { id, humanId } = res.json();
    expect(humanId).toMatch(/^UPA-\d{2}-\d{6}-\d$/);
    expect(isValidHumanId(humanId)).toBe(true);

    const profile = (await h.inject('GET', `/api/v1/athletes/${id}`, { token: head.token })).json();
    expect(profile.guardians).toHaveLength(1);
    expect(profile.enrolments).toMatchObject([
      { institutionId: head.institutionId, squadId: head.squadId, status: 'active', isPrimary: true },
    ]);
    expect(profile.consentStatus).toBe('none');
    expect(parseQrPayload(profile.qrPayload)?.humanId).toBe(humanId);
    expect(new URL(profile.journeyUrl).origin).toBe('https://abhyudaya-1.onrender.com');
    expect(parseQrPayload(profile.journeyUrl)).toEqual(parseQrPayload(profile.qrPayload));
  });

  it('requires a guardian for a minor but not for an adult', async () => {
    const minor = await register(newAthlete(head, { guardians: [] }));
    expect(minor.statusCode).toBe(400);
    expect(JSON.stringify(minor.json().errors)).toContain('guardians');

    const adult = await register(
      newAthlete(head, { guardians: [], dateOfBirth: '2001-04-02', phone: '9876501234' }),
    );
    expect(adult.statusCode).toBe(201);
  });

  it('requires the consent field to be stated', async () => {
    const { consent: _omit, ...body } = newAthlete(head);
    expect((await register(body)).statusCode).toBe(400);
  });

  it('never issues the same ID twice, even for concurrent registrations', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => register(newAthlete(head))));
    expect(results.map((r) => r.statusCode)).toEqual(Array(8).fill(201));
    const ids = results.map((r) => r.json().humanId as string);
    expect(new Set(ids).size).toBe(8);
  });

  it('rejects an institution outside the registrar’s scope as a validation error', async () => {
    const other = await institutionHead(h, [head.institutionId]);
    const res = await register(newAthlete(other));
    expect(res.statusCode).toBe(400);
  });

  it('rejects a squad from another sport or institution', async () => {
    const [squad] = await h.handle.db
      .select({ id: s.squads.id })
      .from(s.squads)
      .where(and(eq(s.squads.institutionId, head.institutionId), ne(s.squads.sportId, head.sportId)));
    const other =
      squad ??
      (
        await h.handle.db
          .select({ id: s.squads.id })
          .from(s.squads)
          .where(ne(s.squads.institutionId, head.institutionId))
      )[0]!;
    const res = await register(newAthlete({ ...head, squadId: other.id }));
    expect([400, 422]).toContain(res.statusCode);
  });
});

describe('duplicate detection (FR-REG-03)', () => {
  it('flags a re-registration with a spelling variant and the same guardian phone, and allows a reasoned override', async () => {
    const first = newAthlete(head);
    const created = (await register(first)).json();
    const variant = { ...first, nameEn: first.nameEn.replace(/a/, 'aa') };

    const check = await h.inject('POST', '/api/v1/athletes/duplicates', {
      token: head.token,
      body: {
        nameEn: variant.nameEn,
        dateOfBirth: variant.dateOfBirth,
        sex: variant.sex,
        institutionId: head.institutionId,
        guardians: variant.guardians,
      },
    });
    expect(check.statusCode).toBe(200);
    expect(check.json().candidates.map((c: { humanId: string }) => c.humanId)).toContain(created.humanId);

    const blocked = await register(variant);
    expect(blocked.statusCode).toBe(422);
    expect(blocked.json().code).toBe('possible_duplicate');

    const badReason = await register({ ...variant, duplicateOverride: { reasonCode: 'not_a_code' } });
    expect(badReason.statusCode).toBe(400);

    const ok = await register({
      ...variant,
      duplicateOverride: { reasonCode: 'twins', note: 'Twin sister' },
    });
    expect(ok.statusCode).toBe(201);
    const decisions = await h.handle.db
      .select()
      .from(s.duplicateDecisions)
      .where(eq(s.duplicateDecisions.athleteId, ok.json().id));
    expect(decisions).toMatchObject([{ candidateAthleteId: created.id, decision: 'override' }]);
  });

  it('merges a duplicate without history into the surviving record', async () => {
    const first = newAthlete(head);
    const keep = (await register(first)).json();
    const dup = (
      await register({ ...first, nameEn: `${first.nameEn}x`, duplicateOverride: { reasonCode: 'other' } })
    ).json();
    const res = await h.inject('POST', `/api/v1/athletes/${dup.id}/merge`, {
      token: head.token,
      body: { intoAthleteId: keep.id },
    });
    expect(res.statusCode).toBe(200);
    const [row] = await h.handle.db.select().from(s.athletes).where(eq(s.athletes.id, dup.id));
    expect(row).toMatchObject({ status: 'merged', mergedIntoId: keep.id });
    // A scan of the old card now opens the surviving record.
    const qr = (await h.inject('GET', `/api/v1/athletes/${dup.id}`, { token: head.token })).json().qrPayload;
    const found = await h.inject('GET', `/api/v1/athletes/by-qr?payload=${encodeURIComponent(qr)}`, {
      token: head.token,
    });
    expect(found.json().id).toBe(keep.id);
  });

  it('refuses to merge a record that has measurements', async () => {
    const [withResults] = (
      (await h.handle.db.execute(sql`
        select r.athlete_id as id from results r join enrolments e on e.athlete_id = r.athlete_id
        where e.institution_id = ${head.institutionId} and e.status = 'active' limit 1`)) as unknown as {
        rows: { id: string }[];
      }
    ).rows;
    if (!withResults) return;
    const target = (await register(newAthlete(head))).json();
    const res = await h.inject('POST', `/api/v1/athletes/${withResults.id}/merge`, {
      token: head.token,
      body: { intoAthleteId: target.id },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('has_history');
  });
});

describe('search and scope (FR-REG-04)', () => {
  it('searches by name, by ID and by filters within scope', async () => {
    const body = newAthlete(head, { nameHi: 'परीक्षा नाम' });
    const created = (await register(body)).json();
    const byName = (
      await h.inject('GET', `/api/v1/athletes?q=${encodeURIComponent(body.nameEn.split(' ')[0]!)}`, {
        token: head.token,
      })
    ).json();
    expect(byName.items.map((a: { id: string }) => a.id)).toContain(created.id);
    const byId = (
      await h.inject('GET', `/api/v1/athletes?q=${created.humanId}`, { token: head.token })
    ).json();
    expect(byId.items[0].id).toBe(created.id);
    const byHindi = (
      await h.inject('GET', `/api/v1/athletes?q=${encodeURIComponent('परीक्षा')}`, { token: head.token })
    ).json();
    expect(byHindi.items.map((a: { id: string }) => a.id)).toContain(created.id);

    const filtered = (
      await h.inject(
        'GET',
        `/api/v1/athletes?squadId=${head.squadId}&sex=${body.sex}&consent=none&limit=200`,
        { token: head.token },
      )
    ).json();
    expect(
      filtered.items.every(
        (a: { sex: string; consentStatus: string }) => a.sex === body.sex && a.consentStatus === 'none',
      ),
    ).toBe(true);
    expect(filtered.items.map((a: { id: string }) => a.id)).toContain(created.id);
  });

  it('pages with a cursor', async () => {
    const p1 = (await h.inject('GET', '/api/v1/athletes?limit=5', { token: head.token })).json();
    expect(p1.items).toHaveLength(5);
    const p2 = (
      await h.inject('GET', `/api/v1/athletes?limit=5&cursor=${p1.nextCursor}`, { token: head.token })
    ).json();
    expect(p2.items[0].id).not.toBe(p1.items[0].id);
  });

  it('hides athletes outside the user’s scope', async () => {
    const other = await institutionHead(h, [head.institutionId]);
    const theirs = (await register(newAthlete(other), other.token)).json();
    expect((await h.inject('GET', `/api/v1/athletes/${theirs.id}`, { token: head.token })).statusCode).toBe(
      404,
    );
    const list = (
      await h.inject('GET', `/api/v1/athletes?q=${theirs.humanId}`, { token: head.token })
    ).json();
    expect(list.items).toHaveLength(0);
  });

  it('lets a coach see only the athletes of their own squads', async () => {
    const coach = await h.tokenFor('coach');
    const list = (await h.inject('GET', '/api/v1/athletes?limit=200', { token: coach.token })).json();
    const today = istToday();
    const { rows } = (await h.handle.db.execute(sql`
      select distinct a.id from athletes a
      join enrolments e on e.athlete_id = a.id
      join squad_coaches sc on sc.squad_id = e.squad_id
      join coaches c on c.id = sc.coach_id
      where c.user_id = ${coach.userId} and c.deleted_at is null
        and a.status = 'active' and a.deleted_at is null
        and e.status = 'active' and e.deleted_at is null
        and e.start_on <= ${today} and (e.end_on is null or e.end_on >= ${today})
        and sc.deleted_at is null and sc.valid_from <= ${today}
        and (sc.valid_to is null or sc.valid_to >= ${today})`)) as { rows: { id: string }[] };
    expect(list.total).toBe(rows.length);
    expect(list.items.map((a: { id: string }) => a.id).sort()).toEqual(rows.map((a) => a.id).sort());
  });

  it('uses the Indian enrolment day throughout the day and excludes an athlete on leave', async () => {
    const coach = await h.tokenFor(
      'coach',
      sql`positions.holder_user_id in (
      select c.user_id from squad_coaches sc join coaches c on c.id = sc.coach_id
      where sc.squad_id = ${head.squadId} and c.deleted_at is null and sc.deleted_at is null
        and sc.valid_from <= ${istToday()} and (sc.valid_to is null or sc.valid_to >= ${istToday()})
    )`,
    );
    const response = await register(newAthlete(head));
    expect(response.statusCode).toBe(201);
    const { id } = response.json();
    const enrolment = eq(s.enrolments.athleteId, id);
    await h.handle.db.update(s.enrolments).set({ endOn: istToday() }).where(enrolment);
    const read = () => h.inject('GET', '/api/v1/athletes/' + id, { token: coach.token });
    const { rows } = (await h.handle.db.execute(sql`select current_setting('TimeZone') zone`)) as {
      rows: { zone: string }[];
    };
    try {
      // These sessions span different civil dates at every time of day.
      for (const zone of ['Pacific/Kiritimati', 'Etc/GMT+12']) {
        await h.handle.db.execute(sql`select set_config('TimeZone', ${zone}, false)`);
        expect((await read()).statusCode).toBe(200);
      }
      await h.handle.db.update(s.enrolments).set({ status: 'on_leave' }).where(enrolment);
      expect((await read()).statusCode).toBe(404);
    } finally {
      await h.handle.db.execute(sql`select set_config('TimeZone', ${rows[0]!.zone}, false)`);
    }
  });

  it('serves a signed ID card and rejects a forged QR', async () => {
    const created = (await register(newAthlete(head))).json();
    const card = await h.inject('GET', `/api/v1/athletes/${created.id}/card.svg`, { token: head.token });
    expect(card.statusCode).toBe(200);
    expect(card.headers['content-type']).toContain('image/svg+xml');
    expect(card.body).toContain(created.humanId);
    const forged = `KP1:${created.humanId}:AAAAAAAAAAAAAAAA`;
    const res = await h.inject('GET', `/api/v1/athletes/by-qr?payload=${encodeURIComponent(forged)}`, {
      token: head.token,
    });
    expect(res.statusCode).toBe(404);
  });

  it('audits profile views', async () => {
    const created = (await register(newAthlete(head))).json();
    await h.inject('GET', `/api/v1/athletes/${created.id}`, { token: head.token });
    const events = await h.handle.db
      .select()
      .from(s.auditEvents)
      .where(and(eq(s.auditEvents.objectId, created.id), eq(s.auditEvents.action, 'athlete.view')));
    expect(events.length).toBe(1);
  });
});
