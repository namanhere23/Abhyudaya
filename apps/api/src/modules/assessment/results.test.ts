import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { addDays, isoDate, istToday } from '@khel/core';
import { createHarness, type Harness } from '../../test/harness';
import {
  activeNorm,
  assessmentWorld,
  createEvent,
  resultBody,
  testVersionId,
  type AssessmentWorld,
} from './fixtures.test-util';

let h: Harness;
let w: AssessmentWorld;
let jump: string;
let throwTest: string;

beforeAll(async () => {
  h = await createHarness();
  w = await assessmentWorld(h);
  jump = await testVersionId(h, 'BROAD_JUMP');
  throwTest = await testVersionId(h, 'MED_BALL_THROW');
}, 120_000);
afterAll(async () => h.close());

/** The athlete's latest valid result of a test (the demo has about 18 months of history). */
async function lastValue(athleteId: string, code: string): Promise<number> {
  const rows = (await h.handle.db.execute(sql`
    select value from results where athlete_id = ${athleteId} and test_code = ${code} and status = 'valid'
      and not superseded and value is not null order by measured_on desc, created_at desc limit 1`)) as unknown as {
    rows: { value: number }[];
  };
  return rows.rows[0]?.value ?? 180;
}

const post = (token: string, body: Record<string, unknown>) =>
  h.inject('POST', '/api/v1/results', { token, body });

describe('test days and the station', () => {
  it('lets a coach plan a test day for their squad, and loads the station with each athlete’s battery', async () => {
    const { res, event } = await createEvent(h, w.coach.token, {
      institutionId: w.institutionId,
      squadId: w.squadId,
      surface: 'grass',
      temperatureC: 24,
    });
    expect(res.statusCode).toBe(200);
    expect(event).toMatchObject({ status: 'planned', results: 0 });

    const st = await h.inject('GET', `/api/v1/assessments/events/${event.id}/station`, {
      token: w.coach.token,
    });
    expect(st.statusCode).toBe(200);
    const body = st.json();
    const consented = body.athletes.filter((a: { id: string }) => w.athletes.includes(a.id));
    expect(consented.length).toBe(w.athletes.length);
    expect(
      consented.every((a: { canRecord: boolean; batteryId: string | null }) => a.canRecord && a.batteryId),
    ).toBe(true);
    expect(body.tests.some((t: { testCode: string }) => t.testCode === 'BROAD_JUMP')).toBe(true);
    expect(body.settings).toMatchObject({ outlierTypicalErrors: 3, exceptionalPercentile: 99 });
    // Previous results come from earlier days, adjusted to the electronic scale.
    expect(Object.keys(consented[0].previous).length).toBeGreaterThan(0);
  });

  it('refuses a whole-institution test day from a coach, and hides events from other coaches', async () => {
    const { res } = await createEvent(h, w.coach.token, { institutionId: w.institutionId });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('squad_required');

    const { event } = await createEvent(h, w.head.token, { institutionId: w.institutionId });
    expect(event.status).toBe('planned');
    const other = await h.tokenFor('coach', sql`holder_user_id <> ${w.coach.userId}`);
    const seen = await h.inject('GET', `/api/v1/assessments/events/${event.id}`, { token: other.token });
    expect(seen.statusCode).toBe(404);
  });
});

describe('recording results', () => {
  it('records a result into the event, starts the event, and queues an analytics recompute', async () => {
    const { event } = await createEvent(h, w.coach.token, {
      institutionId: w.institutionId,
      squadId: w.squadId,
    });
    const athlete = w.athletes[0]!;
    const prev = await lastValue(athlete, 'BROAD_JUMP');
    const body = resultBody(athlete, jump, [prev - 10, prev + 6, prev], {
      method: 'manual',
      eventId: event.id,
    });
    const res = await post(w.coach.token, body);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ value: prev + 6, created: true, exceptional: false });
    expect(res.json().feedback).toMatchObject({ change: 6, changeTypicalErrors: 1, bigChange: false });

    const after = await h.inject('GET', `/api/v1/assessments/events/${event.id}`, { token: w.coach.token });
    expect(after.json()).toMatchObject({ status: 'in_progress', results: 1 });
    const outbox = (await h.handle.db.execute(
      sql`select payload from outbox where topic = 'analytics.recompute' and payload->>'resultId' = ${body.id}`,
    )) as unknown as { rows: { payload: { athleteId: string } }[] };
    expect(outbox.rows[0]?.payload.athleteId).toBe(athlete);
    // A replay of the same id is accepted once.
    expect((await post(w.coach.token, body)).json().created).toBe(false);
  });

  it('blocks an implausible value and a change beyond 3 typical errors until the tester confirms', async () => {
    const athlete = w.athletes[1]!;
    const implausible = await post(w.coach.token, resultBody(athlete, jump, [999], { method: 'manual' }));
    expect(implausible.statusCode).toBe(422);
    expect(implausible.json().code).toBe('implausible');

    const prev = await lastValue(athlete, 'BROAD_JUMP');
    const big = resultBody(athlete, jump, [prev + 30], { method: 'manual' }); // 5 typical errors of 6 cm
    const refused = await post(w.coach.token, big);
    expect(refused.statusCode).toBe(422);
    expect(refused.json().code).toBe('big_change');
    const confirmed = await post(w.coach.token, { ...big, confirmedOutlier: true });
    expect(confirmed.statusCode).toBe(200);
    expect(confirmed.json().feedback.changeTypicalErrors).toBe(5);
  });

  it('keeps a corrected result: the correction supersedes it and both stay in the history', async () => {
    const athlete = w.athletes[2]!;
    const prev = await lastValue(athlete, 'BROAD_JUMP');
    const first = resultBody(athlete, jump, [prev + 2], { method: 'manual' });
    expect((await post(w.coach.token, first)).statusCode).toBe(200);
    const fix = resultBody(athlete, jump, [prev + 4], { method: 'manual', supersedesId: first.id });
    expect((await post(w.coach.token, fix)).statusCode).toBe(200);

    const history = (
      await h.inject('GET', `/api/v1/athletes/${athlete}/results?testCode=BROAD_JUMP`, {
        token: w.coach.token,
      })
    ).json() as { id: string; superseded: boolean; supersedesId: string | null }[];
    expect(history.find((r) => r.id === first.id)).toMatchObject({ superseded: true });
    expect(history.find((r) => r.id === fix.id)).toMatchObject({ superseded: false, supersedesId: first.id });
  });

  it('needs a reason for an injured result and stores an absent one without attempts', async () => {
    const athlete = w.athletes[0]!;
    const injured = await post(
      w.coach.token,
      resultBody(athlete, throwTest, [], { method: 'manual', status: 'injured' }),
    );
    expect(injured.statusCode).toBe(400);
    const absent = await post(
      w.coach.token,
      resultBody(athlete, throwTest, [], { method: 'manual', status: 'absent' }),
    );
    expect(absent.json()).toMatchObject({ status: 'absent', value: null, feedback: null });
  });
});

describe('exceptional results', () => {
  it('holds a result above the 99th percentile for evidence and district verification', async () => {
    const athlete = w.athletes[1]!;
    const prev = await lastValue(athlete, 'MED_BALL_THROW');
    await activeNorm(h, 'MED_BALL_THROW', prev * 0.6, prev * 0.05); // the athlete's level is far above the norm
    const body = resultBody(athlete, throwTest, [prev], { method: 'manual' });
    const res = await post(w.coach.token, body);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ exceptional: true, verification: 'unverified' });
    expect(res.json().feedback.percentile).toBeGreaterThan(99);

    const held = (
      await h.inject('GET', '/api/v1/results/held?toVerify=true', { token: w.district.token })
    ).json();
    expect(held.map((r: { id: string }) => r.id)).toContain(body.id);

    // Only the district (and above) verifies; verifying needs evidence first.
    const byHead = await h.inject('POST', `/api/v1/results/${body.id}/verification`, {
      token: w.head.token,
      body: { decision: 'verified' },
    });
    expect(byHead.statusCode).toBe(403);
    const noEvidence = await h.inject('POST', `/api/v1/results/${body.id}/verification`, {
      token: w.district.token,
      body: { decision: 'verified' },
    });
    expect(noEvidence.json().code).toBe('evidence_required');

    const photo = Buffer.from('fake-jpeg-bytes').toString('base64');
    const attach = await h.inject('POST', `/api/v1/results/${body.id}/evidence`, {
      token: w.coach.token,
      body: { fileName: 'throw.jpg', mimeType: 'image/jpeg', dataBase64: photo },
    });
    expect(attach.statusCode).toBe(200);
    const file = await h.inject('GET', `/api/v1/results/${body.id}/evidence`, { token: w.district.token });
    expect(file.headers['content-type']).toBe('image/jpeg');
    expect(file.rawPayload.toString()).toBe('fake-jpeg-bytes');

    const ok = await h.inject('POST', `/api/v1/results/${body.id}/verification`, {
      token: w.district.token,
      body: { decision: 'verified', note: 'Video checked' },
    });
    expect(ok.json()).toEqual({ id: body.id, verification: 'verified' });
    const after = (
      await h.inject('GET', '/api/v1/results/held?toVerify=true', { token: w.district.token })
    ).json();
    expect(after.map((r: { id: string }) => r.id)).not.toContain(body.id);
  });
});

describe('submitting and locking a test day', () => {
  it('checks actual retest dates against the configured window and permits late transcription and same-day corrections', async () => {
    const day = isoDate(addDays(istToday(), -12));
    const { id } = await createEvent(h, w.coach.token, {
      institutionId: w.institutionId,
      squadId: w.squadId,
      scheduledOn: day,
    });
    const key = 'assessment.retest_window_days';
    const previous = await h.app.services.config.getNumber(key);
    const record = (offset: number, supersedesId?: string) =>
      post(
        w.coach.token,
        resultBody(w.athletes[0]!, jump, [], {
          method: 'manual',
          status: 'absent',
          eventId: id,
          measuredOn: isoDate(addDays(day, offset)),
          supersedesId,
        }),
      );
    try {
      await h.app.services.config.set(key, 2, 'Short window', null);
      const first = await record(0);
      expect(first.statusCode, first.body).toBe(200);
      expect((await record(3, first.json().id)).json().code).toBe('retest_window');
      const retest = await record(2, first.json().id);
      expect(retest.statusCode, retest.body).toBe(200);
      const station = await h.inject('GET', `/api/v1/assessments/events/${id}/station`, {
        token: w.coach.token,
      });
      expect(station.json()).toMatchObject({ retestWindowDays: 2, event: { heldOn: day } });
      await h.app.services.config.set(key, 0, 'Same day only', null);
      expect((await record(2, retest.json().id)).statusCode).toBe(200);
    } finally {
      await h.app.services.config.set(key, previous, 'Restore window', null);
    }
  });

  it('moves planned → submitted → locked, closes the event to new results, and keeps locking for supervisors', async () => {
    const { event } = await createEvent(h, w.coach.token, {
      institutionId: w.institutionId,
      squadId: w.squadId,
    });
    const act = (token: string, action: string) =>
      h.inject('POST', `/api/v1/assessments/events/${event.id}/actions`, { token, body: { action } });
    expect((await act(w.coach.token, 'submit')).json().code).toBe('no_results');

    const athlete = w.athletes[0]!;
    const prev = await lastValue(athlete, 'BROAD_JUMP');
    await post(w.coach.token, resultBody(athlete, jump, [prev], { method: 'manual', eventId: event.id }));
    expect((await act(w.coach.token, 'submit')).json().status).toBe('submitted');

    const late = await post(
      w.coach.token,
      resultBody(athlete, jump, [prev], { method: 'manual', eventId: event.id }),
    );
    expect(late.json().code).toBe('event_closed');
    expect((await act(w.coach.token, 'lock')).json().code).toBe('supervisor_only');
    expect((await act(w.head.token, 'lock')).json().status).toBe('locked');
    expect((await act(w.head.token, 'reopen')).json().code).toBe('bad_transition');

    const locked = (
      await h.inject('GET', `/api/v1/assessments/events/${event.id}`, { token: w.head.token })
    ).json();
    const patch = await h.inject('PATCH', `/api/v1/assessments/events/${event.id}`, {
      token: w.head.token,
      body: { version: locked.version, surface: 'track' },
    });
    expect(patch.json().code).toBe('event_locked');
  });

  it('changes conditions with optimistic concurrency', async () => {
    const { event } = await createEvent(h, w.coach.token, {
      institutionId: w.institutionId,
      squadId: w.squadId,
    });
    const patch = (version: number) =>
      h.inject('PATCH', `/api/v1/assessments/events/${event.id}`, {
        token: w.coach.token,
        body: { version, surface: 'synthetic track', indoor: false },
      });
    const ok = await patch(event.version);
    expect(ok.json()).toMatchObject({
      surface: 'synthetic track',
      indoor: false,
      version: event.version + 1,
    });
    expect((await patch(event.version)).statusCode).toBe(412);
  });
});

describe('schedules and score sheets', () => {
  it('lists athletes due for the core battery with the alert threshold from the overdue rule', async () => {
    const res = await h.inject('GET', `/api/v1/assessments/due?squadId=${w.squadId}&state=not_due`, {
      token: w.coach.token,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.alertDays).toBe(100);
    expect(body.interval).toEqual({ min: 56, max: 84 });
    // Athletes tested today in this file are not due again yet.
    expect(body.athletes.map((a: { id: string }) => a.id)).toContain(w.athletes[0]);
    const all = (await h.inject('GET', '/api/v1/assessments/due', { token: w.head.token })).json();
    for (const a of all.athletes) expect(a.alert).toBe(a.daysSince !== null && a.daysSince > 100);
  });

  it('prints bilingual score sheets with each athlete’s ID-card QR', async () => {
    const { event } = await createEvent(h, w.coach.token, {
      institutionId: w.institutionId,
      squadId: w.squadId,
    });
    const res = await h.inject('GET', `/api/v1/assessments/events/${event.id}/sheet.html`, {
      token: w.coach.token,
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.body).toContain('Standing broad jump');
    expect(res.body).toMatch(/[ऀ-ॿ]/); // Devanagari
    expect((res.body.match(/<svg/g) ?? []).length).toBeGreaterThanOrEqual(w.athletes.length);
  });
});
