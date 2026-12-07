import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import {
  pushSigningInput,
  uuidv7,
  type SyncChange,
  type SyncPullResponse,
  type SyncPushRecord,
  type SyncPushResult,
  type SyncReferencePack,
} from '@khel/core';
import { schema as s } from '@khel/db';
import { deviceSecret } from '../../lib/device-secret';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => h?.close());

interface Coach {
  token: string;
  userId: string;
  squadId: string;
  athleteIds: string[];
}

/** A coach with a live squad assignment and the athletes actively enrolled in that squad. */
async function coachWithSquad(skipUserId?: string): Promise<Coach> {
  const rows = (
    (await h.handle.db.execute(sql`
      select c.user_id as "userId", sc.squad_id as "squadId", p.id as "positionId"
      from squad_coaches sc
      join coaches c on c.id = sc.coach_id
      join positions p on p.holder_user_id = c.user_id and p.role = 'coach' and p.is_active
      where sc.valid_to is null and c.user_id is not null
        and exists (select 1 from enrolments e where e.squad_id = sc.squad_id and e.status = 'active')
        and (select count(*) from squad_coaches x join coaches y on y.id = x.coach_id
             where y.user_id = c.user_id and x.valid_to is null) = 1
      order by c.user_id`)) as unknown as { rows: { userId: string; squadId: string; positionId: string }[] }
  ).rows.filter((r) => r.userId !== skipUserId);
  const pick = rows[0]!;
  const enrolled = await h.handle.db
    .select({ id: s.enrolments.athleteId })
    .from(s.enrolments)
    .where(and(eq(s.enrolments.squadId, pick.squadId), eq(s.enrolments.status, 'active')));
  return {
    token: await h.tokenForPosition(pick.positionId),
    userId: pick.userId,
    squadId: pick.squadId,
    athleteIds: enrolled.map((e) => e.id),
  };
}

async function pullAll(token: string, cursor?: string, limit = 400) {
  const changes: SyncChange[] = [];
  let reset = false;
  for (let i = 0; i < 200; i++) {
    const q = new URLSearchParams({ limit: String(limit), ...(cursor ? { cursor } : {}) });
    const res = await h.inject('GET', `/api/v1/sync/pull?${q}`, { token });
    expect(res.statusCode, res.body).toBe(200);
    const page = res.json() as SyncPullResponse;
    reset ||= page.reset;
    changes.push(...page.changes);
    cursor = page.cursor;
    if (!page.hasMore) return { changes, cursor, reset };
  }
  throw new Error('pull did not finish');
}

const push = async (token: string, batch: SyncPushRecord[], headers?: Record<string, string>) => {
  const res = await h.inject('POST', '/api/v1/sync/push', { token, body: { batch }, headers });
  expect(res.statusCode, res.body).toBe(200);
  return (res.json() as { results: SyncPushResult[] }).results;
};

const rec = (
  entity: SyncPushRecord['entity'],
  payload: Record<string, unknown>,
  extra = {},
): SyncPushRecord => ({
  clientId: uuidv7(),
  entity,
  op: 'upsert',
  payload,
  ...extra,
});

const today = () => new Date().toISOString().slice(0, 10);
const sessionPayload = (squadId: string) => ({
  id: uuidv7(),
  squadId,
  sessionDate: today(),
  actualMinutes: 90,
  squadRpe: 6,
  typeTags: ['technical'],
});

async function testVersion(code: string) {
  const [v] = await h.handle.db
    .select()
    .from(s.testVersions)
    .innerJoin(
      s.tests,
      and(eq(s.tests.id, s.testVersions.testId), eq(s.tests.currentVersion, s.testVersions.version)),
    )
    .where(eq(s.testVersions.testCode, code));
  return v!.test_versions;
}

describe('GET /sync/pull', () => {
  it('gives a coach only their squad’s rows, never another squad’s', async () => {
    const a = await coachWithSquad();
    const b = await coachWithSquad(a.userId);
    expect(a.squadId).not.toBe(b.squadId);
    const { changes } = await pullAll(a.token);
    const athletes = changes.filter((c) => c.entity === 'athletes' && c.op === 'upsert').map((c) => c.id);
    expect(athletes.sort()).toEqual([...a.athleteIds].sort());
    expect(athletes.some((id) => b.athleteIds.includes(id) && !a.athleteIds.includes(id))).toBe(false);
    for (const c of changes.filter(
      (x) => x.entity === 'attendance' || x.entity === 'results' || x.entity === 'enrolments',
    ))
      expect(a.athleteIds).toContain(c.data!.athleteId);
    expect(changes.filter((c) => c.entity === 'squads').map((c) => c.id)).toEqual([a.squadId]);
    // Squads carry their timetable, so the phone's Today screen works offline.
    const squad = changes.find((c) => c.entity === 'squads')!;
    expect(squad.data).toHaveProperty('timetable', expect.any(Array));
    expect(changes.some((c) => c.entity === 'training_sessions' && c.data!.squadId !== a.squadId)).toBe(
      false,
    );
    // Contact details of (often minor) athletes never leave the server.
    const athleteRow = changes.find((c) => c.entity === 'athletes')!.data!;
    expect(athleteRow).not.toHaveProperty('phone');
    expect(athleteRow).not.toHaveProperty('email');
  });

  it('pages in strictly increasing sequence and resumes from a cursor without gaps', async () => {
    const a = await coachWithSquad();
    const whole = await pullAll(a.token, undefined, 2000);
    const paged = await pullAll(a.token, undefined, 37);
    const seqs = paged.changes.map((c) => c.seq);
    expect(seqs).toEqual([...seqs].sort((x, y) => x - y));
    expect(new Set(seqs).size).toBe(seqs.length);
    expect(paged.changes.map((c) => `${c.entity}:${c.id}`)).toEqual(
      whole.changes.map((c) => `${c.entity}:${c.id}`),
    );

    // Nothing new: an empty page with the same position.
    const again = await pullAll(a.token, whole.cursor);
    expect(again.changes).toHaveLength(0);
    expect(again.reset).toBe(false);
  });

  it('sends edits and soft deletes as later changes (tombstones)', async () => {
    const a = await coachWithSquad();
    const start = await pullAll(a.token);
    const [session] = await h.handle.db
      .select()
      .from(s.trainingSessions)
      .where(and(eq(s.trainingSessions.squadId, a.squadId), sql`${s.trainingSessions.deletedAt} is null`))
      .limit(1);
    await h.handle.db
      .update(s.trainingSessions)
      .set({ deletedAt: new Date() })
      .where(eq(s.trainingSessions.id, session!.id));
    const next = await pullAll(a.token, start.cursor);
    expect(next.changes).toEqual([
      expect.objectContaining({ entity: 'training_sessions', id: session!.id, op: 'delete' }),
    ]);
    expect(next.changes[0]!.data).toBeUndefined();
  });

  it('tells the device to start again when the coach’s squads change', async () => {
    const a = await coachWithSquad();
    const start = await pullAll(a.token);
    const [extra] = (
      (await h.handle.db.execute(sql`select id from squads where id <> ${a.squadId} limit 1`)) as unknown as {
        rows: { id: string }[];
      }
    ).rows;
    const [coach] = await h.handle.db.select().from(s.coaches).where(eq(s.coaches.userId, a.userId));
    await h.handle.db
      .insert(s.squadCoaches)
      .values({ squadId: extra!.id, coachId: coach!.id, validFrom: today() });
    const next = await pullAll(a.token, start.cursor);
    expect(next.reset).toBe(true);
    expect(next.changes.some((c) => c.entity === 'squads' && c.id === extra!.id)).toBe(true);
  });

  it('refuses scopes too large to hold offline, and anonymous callers', async () => {
    const directorate = await h.tokenFor('directorate');
    await h.app.services.config.set(
      'sync.max_offline_athletes',
      10,
      'test: shrink offline scope',
      directorate.userId,
    );
    const res = await h.inject('GET', '/api/v1/sync/pull', { token: directorate.token });
    expect(res.statusCode).toBe(422);
    expect(res.json().detail).toMatch(/offline copies are limited to 10/);
    await h.app.services.config.set('sync.max_offline_athletes', 3000, 'test: restore', directorate.userId);
    expect((await h.inject('GET', '/api/v1/sync/pull')).statusCode).toBe(401);
  });
});

describe('POST /sync/push', () => {
  it('accepts a session, attendance and a result, and a replay creates no duplicates', async () => {
    const a = await coachWithSquad();
    const session = sessionPayload(a.squadId);
    const sprint = await testVersion('SPRINT_30M');
    const batch = [
      rec('training_session', session),
      rec('attendance', {
        id: uuidv7(),
        sessionId: session.id,
        athleteId: a.athleteIds[0],
        status: 'present',
        rpe: 7,
      }),
      rec('result', {
        id: uuidv7(),
        athleteId: a.athleteIds[0],
        testVersionId: sprint.id,
        attempts: [5.4, 5.31],
        method: 'hand_timed',
        measuredOn: today(),
        confirmedOutlier: true,
      }),
    ];
    const first = await push(a.token, batch);
    expect(first.map((r) => r.status)).toEqual(['accepted', 'accepted', 'accepted']);
    const second = await push(a.token, batch);
    expect(second.map((r) => [r.status, r.replay])).toEqual([
      ['accepted', true],
      ['accepted', true],
      ['accepted', true],
    ]);
    const count = async (t: 'training_sessions' | 'attendance' | 'results', id: string) =>
      (
        (await h.handle.db.execute(
          sql`select count(*)::int as n from ${sql.identifier(t)} where id = ${id}`,
        )) as unknown as {
          rows: { n: number }[];
        }
      ).rows[0]!.n;
    expect(await count('training_sessions', session.id)).toBe(1);
    expect(await count('results', batch[2]!.payload.id as string)).toBe(1);
    const [stored] = await h.handle.db
      .select()
      .from(s.trainingSessions)
      .where(eq(s.trainingSessions.id, session.id));
    expect(stored!.load).toBe(540); // server computes session load from RPE × minutes
    const [result] = await h.handle.db
      .select()
      .from(s.results)
      .where(eq(s.results.id, batch[2]!.payload.id as string));
    expect(result!.value).toBe(5.31); // best (lowest) attempt for a timed test, computed on the server
  });

  it('rejects invalid and out-of-scope records one by one and keeps the rest', async () => {
    const a = await coachWithSquad();
    const b = await coachWithSquad(a.userId);
    const mine = sessionPayload(a.squadId);
    const theirs = sessionPayload(b.squadId);
    const results = await push(a.token, [
      rec('training_session', { ...mine }),
      rec('training_session', { ...sessionPayload(a.squadId), squadRpe: 14 }),
      rec('training_session', theirs),
      rec('attendance', {
        id: uuidv7(),
        sessionId: mine.id,
        athleteId: b.athleteIds.find((x) => !a.athleteIds.includes(x)),
        status: 'present',
      }),
    ]);
    expect(results.map((r) => [r.status, r.code ?? null])).toEqual([
      ['accepted', null],
      ['rejected', 'invalid'],
      ['rejected', 'not_found'],
      ['rejected', 'not_in_squad'],
    ]);
    expect(results[1]!.errors?.[0]?.path).toBe('squadRpe');
    // A rejected write gets no receipt, so the fixed record can be sent again under the same id.
    const fixed = await push(a.token, [
      { ...rec('training_session', sessionPayload(a.squadId)), clientId: results[1]!.clientId },
    ]);
    expect(fixed[0]!.status).toBe('accepted');
  });

  it('attendance is last-writer-wins per session and athlete, and the replaced mark is audited', async () => {
    const a = await coachWithSquad();
    const session = sessionPayload(a.squadId);
    const athleteId = a.athleteIds[0]!;
    await push(a.token, [rec('training_session', session)]);
    const first = await push(a.token, [
      rec('attendance', { id: uuidv7(), sessionId: session.id, athleteId, status: 'present' }),
    ]);
    const second = await push(a.token, [
      rec('attendance', { id: uuidv7(), sessionId: session.id, athleteId, status: 'sick', reason: 'Fever' }),
    ]);
    expect([first[0]!.status, second[0]!.status]).toEqual(['accepted', 'accepted']);
    const rows = await h.handle.db
      .select()
      .from(s.attendance)
      .where(and(eq(s.attendance.sessionId, session.id), eq(s.attendance.athleteId, athleteId)));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe('sick');
    expect(second[0]!.version).toBe(2);
    const [event] = await h.handle.db
      .select()
      .from(s.auditEvents)
      .where(and(eq(s.auditEvents.action, 'attendance.update'), eq(s.auditEvents.objectId, rows[0]!.id)));
    expect(event!.details).toMatchObject({ before: { status: 'present' }, after: { status: 'sick' } });
  });

  it('results are append-only: a correction supersedes, and implausible values need confirmation', async () => {
    const a = await coachWithSquad();
    const sprint = await testVersion('SPRINT_30M');
    const athleteId = a.athleteIds[0]!;
    const base = { athleteId, testVersionId: sprint.id, method: 'hand_timed', measuredOn: today() };
    const original = { ...base, id: uuidv7(), attempts: [5.6], confirmedOutlier: true };
    await push(a.token, [rec('result', original)]);
    const correction = {
      ...base,
      id: uuidv7(),
      attempts: [5.5],
      supersedesId: original.id,
      confirmedOutlier: true,
    };
    expect((await push(a.token, [rec('result', correction)]))[0]!.status).toBe('accepted');
    const both = await h.handle.db
      .select()
      .from(s.results)
      .where(sql`${s.results.id} in (${original.id}, ${correction.id})`);
    expect(both.find((r) => r.id === original.id)).toMatchObject({ superseded: true, value: 5.6 });
    expect(both.find((r) => r.id === correction.id)).toMatchObject({
      superseded: false,
      supersedesId: original.id,
    });

    const silly = { ...base, id: uuidv7(), attempts: [55] };
    const refused = await push(a.token, [rec('result', silly)]);
    expect(refused[0]).toMatchObject({ status: 'rejected', code: 'implausible' });
    const confirmed = await push(a.token, [rec('result', { ...silly, confirmedOutlier: true })]);
    expect(confirmed[0]!.status).toBe('accepted');
  });

  it('a stale session edit is a conflict and the server copy wins', async () => {
    const a = await coachWithSquad();
    const session = sessionPayload(a.squadId);
    await push(a.token, [rec('training_session', session)]);
    await push(a.token, [rec('training_session', { ...session, actualMinutes: 60 }, { baseVersion: 1 })]);
    const stale = await push(a.token, [
      rec('training_session', { ...session, actualMinutes: 30 }, { baseVersion: 1 }),
    ]);
    expect(stale[0]).toMatchObject({ status: 'conflict', code: 'version_mismatch', version: 2 });
    expect(stale[0]!.server).toMatchObject({ id: session.id, actualMinutes: 60 });
  });
});

describe('signed pushes from a mobile device', () => {
  async function deviceSession() {
    const a = await coachWithSquad();
    const [user] = await h.handle.db.select().from(s.users).where(eq(s.users.id, a.userId));
    const [device] = await h.handle.db
      .insert(s.devices)
      .values({ userId: a.userId, platform: 'android', otpVerifiedAt: new Date() })
      .returning();
    const [pos] = await h.handle.db
      .select()
      .from(s.positions)
      .where(and(eq(s.positions.holderUserId, a.userId), eq(s.positions.role, 'coach')));
    const res = await h.app.services.auth.startSession(
      user!,
      pos!.id,
      device!.id,
      { ip: '127.0.0.1' },
      'otp',
    );
    return { ...a, token: res.accessToken, deviceId: device!.id, secret: res.deviceSecret! };
  }
  const sign = (secret: string, body: unknown, t = Math.floor(Date.now() / 1000)) =>
    `t=${t},v1=${createHmac('sha256', secret).update(pushSigningInput(t, body)).digest('hex')}`;

  it('returns the device key once at sign-in and accepts only correctly signed pushes', async () => {
    const d = await deviceSession();
    expect(d.secret).toBe(deviceSecret(h.env.JWT_SECRET, d.deviceId));
    const body = { batch: [rec('training_session', sessionPayload(d.squadId))] };
    const send = (headers?: Record<string, string>) =>
      h.inject('POST', '/api/v1/sync/push', { token: d.token, body, headers });

    expect((await send()).statusCode).toBe(401);
    expect((await send({ 'x-khel-signature': sign('0'.repeat(64), body) })).statusCode).toBe(401);
    expect(
      (await send({ 'x-khel-signature': sign(d.secret, body, Math.floor(Date.now() / 1000) - 3600) }))
        .statusCode,
    ).toBe(401);
    const ok = await send({ 'x-khel-signature': sign(d.secret, body) });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json().results[0].status).toBe('accepted');

    await h.handle.db.update(s.devices).set({ revokedAt: new Date() }).where(eq(s.devices.id, d.deviceId));
    expect((await send({ 'x-khel-signature': sign(d.secret, body) })).statusCode).toBe(401);
  });
});

describe('GET /sync/reference', () => {
  it('lists current test versions and device settings, with an ETag', async () => {
    const a = await coachWithSquad();
    const res = await h.inject('GET', '/api/v1/sync/reference', { token: a.token });
    expect(res.statusCode).toBe(200);
    const body = res.json() as SyncReferencePack;
    expect(body.tests.map((t) => t.testCode)).toContain('SPRINT_30M');
    // Reason codes the phone shows and parses voice logs with offline.
    const cats = new Set(body.reasonCodes.map((r) => r.category));
    expect([...cats].sort()).toEqual([
      'absence_reason',
      'body_area',
      'case_outcome',
      'dismiss_reason',
      'injury_type',
      'session_type',
      'snooze_reason',
    ]);
    expect(body.reasonCodes).toContainEqual(
      expect.objectContaining({ category: 'body_area', code: 'ankle' }),
    );
    expect(body.settings['sync.interval_minutes']).toBe(15);
    expect(body.settings['alerts.max_snooze_days']).toBe(30);
    // Test day offline: batteries to pick each athlete's, and what instant feedback needs.
    expect(body.batteries.find((b) => b.code === 'SGB_JUNIOR')).toMatchObject({ sportId: null, ageMin: 9 });
    expect(body.batteries.every((b) => b.tests.length > 0)).toBe(true);
    expect(body.norms).toEqual([]); // fitted in the analytics phase
    expect(body.settings['assessment.outlier_typical_errors']).toBe(3);
    expect(body.settings['assessment.hand_timing_adjustment_s']).toMatchObject({ SPRINT_50M: 0.24 });
    const again = await h.inject('GET', '/api/v1/sync/reference', {
      token: a.token,
      headers: { 'if-none-match': String(res.headers.etag) },
    });
    expect(again.statusCode).toBe(304);
  });
});
