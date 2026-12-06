import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { istToday, uuidv7, type SyncPushResult } from '@khel/core';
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

const get = async (id: string, token = w.coach.token) => {
  const res = await h.inject('GET', `/api/v1/training/sessions/${id}`, { token });
  expect(res.statusCode, res.body).toBe(200);
  return res.json();
};

describe('sessions and attendance (FR-TRN-01…03)', () => {
  it('saves a session with its marks in one request and computes load = RPE × minutes', async () => {
    const [a, b, c] = w.athletes;
    const { id, res } = await saveSession(
      h,
      w.coach.token,
      sessionBody(w.squadId, { actualMinutes: 75, squadRpe: 7 }, [
        { athleteId: a!, status: 'present' },
        { athleteId: b!, status: 'absent' },
        { athleteId: c!, status: 'sick', reason: 'fever' },
      ]),
    );
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ id, load: 525, approvalStatus: 'not_required' });
    const detail = await get(id);
    expect(detail).toMatchObject({
      actualMinutes: 75,
      squadRpe: 7,
      canEdit: true,
      canApprove: false,
      late: false,
    });
    const byId = new Map(detail.roster.map((r: { id: string }) => [r.id, r]));
    expect(byId.get(a!)).toMatchObject({ canRecord: true, mark: { status: 'present' } });
    expect(byId.get(c!)).toMatchObject({ mark: { status: 'sick', reason: 'fever' } });
  });

  it('keeps the last write for a mark and shows every change with before and after values', async () => {
    const [a] = w.athletes;
    const { id } = await saveSession(
      h,
      w.coach.token,
      sessionBody(w.squadId, {}, [{ athleteId: a!, status: 'present' }]),
    );
    const v = (await get(id)).version;
    const second = await saveSession(
      h,
      w.coach.token,
      sessionBody(w.squadId, { version: v, actualMinutes: 60 }, [{ athleteId: a!, status: 'injured' }]),
      id,
    );
    expect(second.res.statusCode, second.res.body).toBe(200);
    const history = (
      await h.inject('GET', `/api/v1/training/sessions/${id}/history`, { token: w.head.token })
    ).json();
    expect(history.map((e: { action: string }) => e.action)).toEqual([
      'training_session.create',
      'attendance.create',
      'training_session.update',
      'attendance.update',
    ]);
    expect(history[3].details).toMatchObject({ before: { status: 'present' }, after: { status: 'injured' } });
    expect(history[3].athleteName).toEqual(expect.any(String));
    expect(history[2].details).toMatchObject({ before: { actualMinutes: 90 }, after: { actualMinutes: 60 } });
  });

  it('refuses a stale save, a future date and an athlete without consent, saving nothing', async () => {
    const { id } = await saveSession(h, w.coach.token, sessionBody(w.squadId));
    const stale = await saveSession(h, w.coach.token, sessionBody(w.squadId, { version: 99 }), id);
    expect(stale.res.statusCode).toBe(412);

    const tomorrow = new Date(Date.parse(`${istToday()}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    const future = await saveSession(h, w.coach.token, sessionBody(w.squadId, { sessionDate: tomorrow }));
    expect(future.res.statusCode).toBe(422);
    expect(future.res.json()).toMatchObject({ code: 'future_session' });

    const athlete = w.athletes[2]!;
    const [before] = await h.handle.db.select().from(s.athletes).where(eq(s.athletes.id, athlete));
    await h.handle.db.update(s.athletes).set({ consentPurposes: [] }).where(eq(s.athletes.id, athlete));
    try {
      const noConsent = await saveSession(
        h,
        w.coach.token,
        sessionBody(w.squadId, {}, [
          { athleteId: w.athletes[0]!, status: 'present' },
          { athleteId: athlete, status: 'present' },
        ]),
      );
      expect(noConsent.res.statusCode).toBe(422);
      expect(noConsent.res.json()).toMatchObject({
        code: 'consent_required',
        errors: [{ path: 'marks.1.athleteId' }],
      });
      expect(
        await h.handle.db.select().from(s.trainingSessions).where(eq(s.trainingSessions.id, noConsent.id)),
      ).toEqual([]);
    } finally {
      await h.handle.db
        .update(s.athletes)
        .set({ consentPurposes: before!.consentPurposes })
        .where(eq(s.athletes.id, athlete));
    }
  });

  it('gives the roster for a new session, with consent and edit rights', async () => {
    const res = await h.inject('GET', `/api/v1/training/squads/${w.squadId}/roster`, {
      token: w.coach.token,
    });
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({ squadId: w.squadId, canEdit: true, lateEntryDays: 7 });
    expect(
      body.roster.filter((r: { canRecord: boolean }) => r.canRecord).map((r: { id: string }) => r.id),
    ).toEqual(expect.arrayContaining(w.athletes));
    const head = (
      await h.inject('GET', `/api/v1/training/squads/${w.squadId}/roster`, { token: w.head.token })
    ).json();
    expect(head.canEdit).toBe(true);
  });

  it('serves session templates from the sport library', async () => {
    const res = await h.inject('GET', '/api/v1/training/templates', { token: w.coach.token });
    expect(res.statusCode).toBe(200);
    expect(res.json().length).toBeGreaterThan(0);
  });
});

describe('late entries (FR-TRN-04)', () => {
  it('accepts a 7-day-old entry as it is and holds an 8-day-old one for approval', async () => {
    const seven = await saveSession(h, w.coach.token, sessionBody(w.squadId, { sessionDate: daysAgo(7) }));
    expect(seven.res.json()).toMatchObject({ approvalStatus: 'not_required' });
    const eight = await saveSession(h, w.coach.token, sessionBody(w.squadId, { sessionDate: daysAgo(8) }));
    expect(eight.res.json()).toMatchObject({ approvalStatus: 'pending' });
    expect(await get(eight.id)).toMatchObject({ late: true, canApprove: false });
  });

  it('lets the institution head approve or reject, and sends an approved late session back when it changes', async () => {
    const [a] = w.athletes;
    const { id } = await saveSession(
      h,
      w.coach.token,
      sessionBody(w.squadId, { sessionDate: daysAgo(10) }, [{ athleteId: a!, status: 'present' }]),
    );
    const byCoach = await h.inject('POST', `/api/v1/training/sessions/${id}/decision`, {
      token: w.coach.token,
      body: { decision: 'approved' },
    });
    expect(byCoach.statusCode).toBe(403);

    const pending = (
      await h.inject('GET', '/api/v1/training/sessions?approval=pending', { token: w.head.token })
    ).json();
    expect(pending.map((x: { id: string }) => x.id)).toContain(id);
    const ok = await h.inject('POST', `/api/v1/training/sessions/${id}/decision`, {
      token: w.head.token,
      body: { decision: 'approved', note: 'Register checked' },
    });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json()).toMatchObject({ approvalStatus: 'approved' });
    const again = await h.inject('POST', `/api/v1/training/sessions/${id}/decision`, {
      token: w.head.token,
      body: { decision: 'rejected' },
    });
    expect(again.json()).toMatchObject({ code: 'not_pending' });

    // A later change to the old session needs approval again.
    const v = (await get(id)).version;
    await saveSession(
      h,
      w.coach.token,
      sessionBody(w.squadId, { sessionDate: daysAgo(10), version: v }, [{ athleteId: a!, status: 'absent' }]),
      id,
    );
    expect(await get(id)).toMatchObject({ approvalStatus: 'pending' });
    const history = (
      await h.inject('GET', `/api/v1/training/sessions/${id}/history`, { token: w.head.token })
    ).json();
    expect(
      history.find((e: { action: string }) => e.action === 'training_session.approve').details,
    ).toMatchObject({
      note: 'Register checked',
    });
  });

  it('approves the head’s own late entry as it is saved', async () => {
    const { res } = await saveSession(h, w.head.token, sessionBody(w.squadId, { sessionDate: daysAgo(12) }));
    expect(res.json()).toMatchObject({ approvalStatus: 'approved' });
  });

  it('applies the same rule to a late session sent from a phone', async () => {
    const id = uuidv7();
    const res = await h.inject('POST', '/api/v1/sync/push', {
      token: w.coach.token,
      body: {
        batch: [
          {
            clientId: uuidv7(),
            entity: 'training_session',
            op: 'upsert',
            payload: { id, ...sessionBody(w.squadId, { sessionDate: daysAgo(9) }), marks: undefined },
          },
        ],
      },
    });
    expect(res.statusCode, res.body).toBe(200);
    expect((res.json().results as SyncPushResult[])[0]).toMatchObject({ status: 'accepted' });
    const [row] = await h.handle.db.select().from(s.trainingSessions).where(eq(s.trainingSessions.id, id));
    expect(row!.approvalStatus).toBe('pending');
  });
});

describe('Today (PRD §10.1)', () => {
  it('lists the coach’s squad with the day’s timetable slots, logged sessions and follow-ups', async () => {
    const date = istToday();
    const { id } = await saveSession(h, w.coach.token, sessionBody(w.squadId));
    const res = await h.inject('GET', `/api/v1/training/today?date=${date}`, { token: w.coach.token });
    expect(res.statusCode, res.body).toBe(200);
    const today = res.json();
    expect(today.squads.map((q: { id: string }) => q.id)).toEqual([w.squadId]);
    const [squad] = await h.handle.db.select().from(s.squads).where(eq(s.squads.id, w.squadId));
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    expect(today.squads[0].scheduled).toEqual(squad!.timetable.filter((t) => t.weekday === weekday));
    expect(today.squads[0].sessions.map((x: { id: string }) => x.id)).toContain(id);

    const forHead = (await h.inject('GET', '/api/v1/training/today', { token: w.head.token })).json();
    expect(forHead.tasks.pendingApprovals).toBeGreaterThan(0);
  });
});
