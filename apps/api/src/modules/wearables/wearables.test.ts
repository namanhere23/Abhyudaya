import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, ne } from 'drizzle-orm';
import { schema as s, seedTrackerProfiles } from '@khel/db';
import type { WearableTimeline } from '@khel/core';
import { createHarness, type Harness } from '../../test/harness';

describe('athlete profile tracker', () => {
  let h: Harness;
  const base = '/api/v1/wearables';
  beforeAll(async () => {
    h = await createHarness();
  }, 180000);
  afterAll(async () => {
    await h?.close();
  });

  it('opens a populated, individual report and replays a correction exactly once', async () => {
    const { token } = await h.tokenFor('coach');
    const play = (stage: string) => h.inject('POST', base + '/demo', { token, body: { stage } });
    const res = await play('baseline');
    expect(res.statusCode, res.payload).toBe(200);
    const { athleteId, date, accepted } = res.json();
    expect(accepted).toBe(0);
    const url = base + '/' + athleteId + '/timeline?date=' + date;
    const read = async () => (await h.inject('GET', url, { token })).json<WearableTimeline>();
    const initial = await read();
    expect(initial.source).toBe('simulated');
    expect(initial.sleepPulse?.shorter.days).toBeGreaterThan(0);
    expect(initial.sleepWeek?.days).toBeGreaterThan(0);
    const sleep = initial.evidence.find((e) => e.metric === 'sleepMinutes')!.current!;
    expect((await play('correction')).json().accepted).toBe(1);
    expect((await play('correction')).json().accepted).toBe(0);
    expect((await read()).evidence.find((e) => e.metric === 'sleepMinutes')?.current).toBe(sleep + 12);
    expect(
      (await h.inject('POST', base + '/' + athleteId + '/review', { token, body: { pending: true } })).json()
        .pending,
    ).toBe(true);
    expect(
      (await h.inject('GET', base + '/' + athleteId + '/context?date=' + date, { token })).json()
        .reviewPending,
    ).toBe(true);
    const officer = await h.tokenFor('district_officer');
    expect((await h.inject('GET', url, { token: officer.token })).statusCode).toBe(403);
    expect(
      (await h.inject('GET', base + '/cohort', { token: officer.token })).json().participants,
    ).toBeNull();
    expect((await h.inject('DELETE', base + '/' + athleteId + '/grant', { token })).statusCode).toBe(403);
  });

  it('restricts athletes to themselves, and checks both coach assignment and current consent on every read', async () => {
    const { token } = await h.tokenFor('athlete');
    const members = (await h.inject('GET', base + '/members', { token })).json<
      { id: string; latestDate: string }[]
    >();
    expect(members).toHaveLength(1);
    const { id, latestDate: date } = members[0]!;
    const [other] = await h.handle.db
      .select({ id: s.wearableConnections.athleteId })
      .from(s.wearableConnections)
      .where(ne(s.wearableConnections.athleteId, id));
    const memberUrl = (id: string) => base + '/members?athleteId=' + id;
    const checkDenied = async (subject: string, actor: string) => {
      expect((await h.inject('GET', memberUrl(subject), { token: actor })).json()).toEqual([]);
      for (const route of ['timeline', 'context', 'sleep']) {
        expect(
          (await h.inject('GET', base + '/' + subject + '/' + route + '?date=' + date, { token: actor }))
            .statusCode,
        ).toBe(404);
      }
    };
    await checkDenied(other!.id, token);
    expect(
      (await h.inject('GET', base + '/' + other!.id + '/pdf?date=' + date + '&lang=en', { token }))
        .statusCode,
    ).toBe(404);
    const share = (subject: string, coach: boolean) =>
      h.inject('PATCH', base + '/' + subject + '/sharing', { token, body: { coach, regional: false } });
    expect((await share(other!.id, true)).statusCode).toBe(404);
    expect((await share(id, true)).statusCode).toBe(200);
    const coaches = await h.handle.db
      .select({ id: s.positions.id })
      .from(s.positions)
      .where(eq(s.positions.role, 'coach'));
    let assigned = '',
      unrelated = '';
    for (const coach of coaches) {
      const actor = await h.tokenForPosition(coach.id);
      if ((await h.inject('GET', memberUrl(id), { token: actor })).json().length) assigned = actor;
      else unrelated = actor;
      if (assigned && unrelated) break;
    }
    expect(assigned).toBeTruthy();
    expect(unrelated).toBeTruthy();
    await checkDenied(id, unrelated);
    expect(
      (await h.inject('GET', base + '/' + id + '/timeline?date=' + date, { token: assigned })).statusCode,
    ).toBe(200);
    expect((await share(id, false)).statusCode).toBe(200);
    // The demo operator can refresh other histories without re-enabling sharing.
    expect((await seedTrackerProfiles(h.handle.db, date)).readings).toBe(0);
    await checkDenied(id, assigned);
    expect(
      (await h.inject('POST', base + '/' + id + '/review', { token: assigned, body: { pending: true } }))
        .statusCode,
    ).toBe(404);
    expect((await h.inject('GET', base + '/' + id + '/timeline?date=' + date, { token })).statusCode).toBe(
      200,
    );
    expect((await h.inject('DELETE', base + '/' + id + '/grant', { token })).statusCode).toBe(200);
    await h.inject('POST', base + '/demo', { token: assigned, body: { stage: 'baseline' } });
    await seedTrackerProfiles(h.handle.db, date);
    expect((await h.inject('GET', base + '/' + id + '/timeline?date=' + date, { token })).statusCode).toBe(
      404,
    );
  });
});
