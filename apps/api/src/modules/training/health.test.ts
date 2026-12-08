import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { istToday } from '@khel/core';
import { schema as s } from '@khel/db';
import { createHarness, type Harness } from '../../test/harness';
import { daysAgo, saveSession, sessionBody, trainingWorld, type TrainingWorld } from './fixtures.test-util';

let h: Harness;
let w: TrainingWorld;
beforeAll(async () => {
  h = await createHarness();
  w = await trainingWorld(h);
});
afterAll(async () => h?.close());

describe('injuries (FR-TRN-06)', () => {
  it('lets a coach record an injury, keeps medical notes to medical staff, and records the return', async () => {
    const athleteId = w.athletes[0]!;
    const body = {
      athleteId,
      occurredOn: daysAgo(3),
      bodyArea: 'ankle',
      type: 'sprain',
      trainingImpact: 'modified',
    };

    const withNotes = await h.inject('POST', '/api/v1/injuries', {
      token: w.coach.token,
      body: { ...body, medicalNotes: 'Grade 1' },
    });
    expect(withNotes.statusCode).toBe(403);

    const created = await h.inject('POST', '/api/v1/injuries', { token: w.coach.token, body });
    expect(created.statusCode, created.body).toBe(201);
    const injury = created.json();

    const noted = await h.inject('PATCH', `/api/v1/injuries/${injury.id}`, {
      token: w.medical.token,
      body: { medicalNotes: 'Grade 1 lateral ligament; taping', version: injury.version },
    });
    expect(noted.statusCode, noted.body).toBe(200);
    expect(noted.json().medicalNotes).toBe('Grade 1 lateral ligament; taping');

    const forCoach = (
      await h.inject('GET', `/api/v1/injuries?athleteId=${athleteId}&open=true`, { token: w.coach.token })
    ).json();
    const mine = forCoach.find((x: { id: string }) => x.id === injury.id);
    expect(mine).toMatchObject({
      bodyArea: 'ankle',
      trainingImpact: 'modified',
      medicalNotes: null,
      maskedFields: ['medicalNotes'],
    });

    const stale = await h.inject('PATCH', `/api/v1/injuries/${injury.id}`, {
      token: w.coach.token,
      body: { returnedOn: istToday(), version: injury.version },
    });
    expect(stale.statusCode).toBe(412);
    const returned = await h.inject('PATCH', `/api/v1/injuries/${injury.id}`, {
      token: w.coach.token,
      body: { returnedOn: istToday(), trainingImpact: 'full', version: noted.json().version },
    });
    expect(returned.statusCode, returned.body).toBe(200);
    const open = (
      await h.inject('GET', `/api/v1/injuries?athleteId=${athleteId}&open=true`, { token: w.coach.token })
    ).json();
    expect(open.map((x: { id: string }) => x.id)).not.toContain(injury.id);
  });

  it('refuses unknown codes, future dates and a return before the injury', async () => {
    const athleteId = w.athletes[0]!;
    const base = {
      athleteId,
      occurredOn: daysAgo(1),
      bodyArea: 'ankle',
      type: 'sprain',
      trainingImpact: 'none',
    };
    const bad = async (over: Record<string, unknown>) =>
      (await h.inject('POST', '/api/v1/injuries', { token: w.coach.token, body: { ...base, ...over } }))
        .statusCode;
    expect(await bad({ bodyArea: 'elbow_left' })).toBe(400);
    expect(await bad({ occurredOn: '2999-01-01' })).toBe(422);
    expect(await bad({ expectedReturnOn: daysAgo(5) })).toBe(422);
  });
});

describe('wellness (FR-TRN-07)', () => {
  it('flags a low check-in, hides the note from the coach, and clears the flag on follow-up', async () => {
    const athleteId = w.athletes[1]!;
    const res = await h.inject('POST', '/api/v1/wellness', {
      token: w.coach.token,
      body: {
        athleteId,
        checkinDate: istToday(),
        sleep: 1,
        fatigue: 3,
        soreness: 3,
        stress: 3,
        mood: 3,
        note: 'Not sleeping',
      },
    });
    expect(res.statusCode, res.body).toBe(200);
    const checkin = res.json();
    expect(checkin).toMatchObject({ redFlag: true, flags: ['sleep'], note: null, maskedFields: ['note'] });

    const asMedical = (
      await h.inject('GET', `/api/v1/athletes/${athleteId}/wellness`, { token: w.medical.token })
    ).json();
    expect(asMedical.at(-1)).toMatchObject({ note: 'Not sleeping' });

    const flags = (
      await h.inject('GET', `/api/v1/wellness/flags?squadId=${w.squadId}`, { token: w.coach.token })
    ).json();
    expect(flags.map((f: { id: string }) => f.id)).toContain(checkin.id);
    expect(
      (await h.inject('GET', '/api/v1/training/today', { token: w.coach.token })).json().tasks.wellnessFlags,
    ).toBeGreaterThan(0);

    const done = await h.inject('POST', `/api/v1/wellness/${checkin.id}/follow-up`, { token: w.coach.token });
    expect(done.statusCode, done.body).toBe(200);
    const after = (
      await h.inject('GET', `/api/v1/wellness/flags?squadId=${w.squadId}`, { token: w.coach.token })
    ).json();
    expect(after.map((f: { id: string }) => f.id)).not.toContain(checkin.id);
  });

  it('keeps one check-in a day and does not flag a good one', async () => {
    const athleteId = w.athletes[2]!;
    const send = (sleep: number) =>
      h.inject('POST', '/api/v1/wellness', {
        token: w.coach.token,
        body: { athleteId, checkinDate: daysAgo(1), sleep, fatigue: 4, soreness: 4, stress: 4, mood: 4 },
      });
    const first = (await send(2)).json();
    const second = (await send(5)).json();
    expect(second).toMatchObject({ id: first.id, sleep: 5, redFlag: false, flags: [] });
  });

  it('needs wellness consent', async () => {
    const athleteId = w.athletes[2]!;
    const [before] = await h.handle.db.select().from(s.athletes).where(eq(s.athletes.id, athleteId));
    await h.handle.db.update(s.athletes).set({ consentPurposes: [] }).where(eq(s.athletes.id, athleteId));
    try {
      const res = await h.inject('POST', '/api/v1/wellness', {
        token: w.coach.token,
        body: { athleteId, checkinDate: istToday(), sleep: 4, fatigue: 4, soreness: 4, stress: 4, mood: 4 },
      });
      expect(res.statusCode).toBe(422);
      expect(res.json()).toMatchObject({ code: 'consent_required' });
    } finally {
      await h.handle.db
        .update(s.athletes)
        .set({ consentPurposes: before!.consentPurposes })
        .where(eq(s.athletes.id, athleteId));
    }
  });
});

describe('summaries (FR-TRN-05)', () => {
  it('flags three unexcused absences in a row, using the absence alert rule', async () => {
    const [a, b] = w.athletes;
    for (let i = 0; i < 3; i++) {
      const { res } = await saveSession(
        h,
        w.coach.token,
        sessionBody(w.squadId, { startTime: `1${i}:00` }, [
          { athleteId: a!, status: 'present' },
          { athleteId: b!, status: i === 1 ? 'unexplained' : 'absent' },
        ]),
      );
      expect(res.statusCode, res.body).toBe(200);
    }
    const squad = (
      await h.inject('GET', `/api/v1/training/summary/squads/${w.squadId}?weeks=4`, { token: w.coach.token })
    ).json();
    const rowB = squad.athletes.find((r: { id: string }) => r.id === b);
    expect(rowB).toMatchObject({ streak: expect.any(Number), flag: 'streak' });
    expect(rowB.streak).toBeGreaterThanOrEqual(3);
    expect(squad.athletes.find((r: { id: string }) => r.id === a).streak).toBe(0);
    expect(squad.weeklyLoad).toHaveLength(12);

    const athlete = (
      await h.inject('GET', `/api/v1/training/summary/athletes/${b}`, { token: w.coach.token })
    ).json();
    expect(athlete.flag).toBe('streak');
    expect(athlete.last4Weeks.byStatus.unexplained).toBeGreaterThanOrEqual(1);
    expect(athlete.season.from).toMatch(/^\d{4}-04-01$/);
  });

  it('leaves a pending late entry out of the summary until it is approved', async () => {
    const [a] = w.athletes;
    const before = (
      await h.inject('GET', `/api/v1/training/summary/athletes/${a}`, { token: w.coach.token })
    ).json();
    const { id } = await saveSession(
      h,
      w.coach.token,
      sessionBody(w.squadId, { sessionDate: daysAgo(9) }, [{ athleteId: a!, status: 'present' }]),
    );
    const pending = (
      await h.inject('GET', `/api/v1/training/summary/athletes/${a}`, { token: w.coach.token })
    ).json();
    expect(pending.last4Weeks.sessions).toBe(before.last4Weeks.sessions);
    await h.inject('POST', `/api/v1/training/sessions/${id}/decision`, {
      token: w.head.token,
      body: { decision: 'approved' },
    });
    const approved = (
      await h.inject('GET', `/api/v1/training/summary/athletes/${a}`, { token: w.coach.token })
    ).json();
    expect(approved.last4Weeks.sessions).toBe(before.last4Weeks.sessions + 1);
  });

  it('summarises every squad of the institution for its head', async () => {
    const res = await h.inject('GET', `/api/v1/training/summary/institutions/${w.institutionId}`, {
      token: w.head.token,
    });
    expect(res.statusCode, res.body).toBe(200);
    const row = res.json().squads.find((q: { squadId: string }) => q.squadId === w.squadId);
    expect(row.sessions).toBeGreaterThan(0);
    expect(row.flagged).toBeGreaterThanOrEqual(1);
    // A coach sees only their own squads of the institution.
    const forCoach = await h.inject('GET', `/api/v1/training/summary/institutions/${w.institutionId}`, {
      token: w.coach.token,
    });
    expect(forCoach.json().squads.map((q: { squadId: string }) => q.squadId)).toEqual([w.squadId]);
  });
});

describe('voice entry (FR-TRN-08)', () => {
  it('turns a Hinglish log into a draft for the squad without saving anything', async () => {
    const [athlete] = await h.handle.db.select().from(s.athletes).where(eq(s.athletes.id, w.athletes[0]!));
    const first = athlete!.nameEn.split(' ')[0];
    const sessionsBefore = (await h.handle.db.select().from(s.trainingSessions)).length;
    const res = await h.inject('POST', '/api/v1/training/voice/parse', {
      token: w.coach.token,
      body: {
        squadId: w.squadId,
        transcript: `aaj 90 minute technical session, sab present the, ${first} absent tha`,
      },
    });
    expect(res.statusCode, res.body).toBe(200);
    const draft = res.json();
    expect(draft).toMatchObject({ minutes: 90, allPresent: true, parser: 'rules' });
    expect(draft.typeTags).toContain('technical');
    const mark = draft.marks.find((m: { athleteId: string }) => m.athleteId === w.athletes[0]);
    expect(mark?.status ?? draft.ambiguous.length).toBeTruthy();
    expect((await h.handle.db.select().from(s.trainingSessions)).length).toBe(sessionsBefore);
  });

  it('serves the vocabulary phones parse with offline', async () => {
    const res = await h.inject('GET', '/api/v1/training/voice/vocabulary', { token: w.coach.token });
    expect(res.statusCode).toBe(200);
    const v = res.json();
    expect(v.bodyAreas.map((x: string[]) => x[0])).toContain('ankle');
    expect(v.rpeAnchors[0]).toEqual([0, 'Rest', 'आराम']);
  });

  it('refuses a squad the coach does not train', async () => {
    const other = await trainingWorld(h, [w.squadId]);
    const res = await h.inject('POST', '/api/v1/training/voice/parse', {
      token: w.coach.token,
      body: { squadId: other.squadId, transcript: 'sab present' },
    });
    expect(res.statusCode).toBe(404); // out of scope reads as not found
    const clip = await h.inject('POST', '/api/v1/training/voice/transcribe', {
      token: w.coach.token,
      body: { squadId: other.squadId, locale: 'en-IN', audio: Buffer.alloc(100).toString('base64') },
    });
    expect(clip.statusCode).toBe(404);
  });
});
