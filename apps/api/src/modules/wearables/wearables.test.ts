import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from '../../test/harness';
describe('wearable workflow', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
  }, 180000);
  afterAll(async () => {
    await h?.close();
  });
  it('replays, corrects and isolates simulated records under the active position', async () => {
    const { token } = await h.tokenFor('coach');
    const play = (stage: string) => h.inject('POST', '/api/v1/wearables/demo', { token, body: { stage } });
    const first = await play('baseline');
    expect(first.statusCode, first.payload).toBe(200);
    const { athleteId, date, accepted } = first.json();
    expect(accepted).toBeGreaterThan(0);
    expect((await play('baseline')).json().accepted).toBe(0);
    const url = '/api/v1/wearables/' + athleteId + '/timeline?date=' + date;
    const read = async () => (await h.inject('GET', url, { token })).json();
    expect((await read()).evidence[0]).toMatchObject({ current: 61, baseline: 56, delta: 5 });
    expect((await play('correction')).json().accepted).toBe(2);
    expect((await read()).evidence[1].current).toBe(395);
    expect(
      (
        await h.inject('POST', '/api/v1/wearables/' + athleteId + '/review', {
          token,
          body: { pending: true },
        })
      ).json().pending,
    ).toBe(true);
    expect(
      (await h.inject('GET', '/api/v1/wearables/' + athleteId + '/context?date=' + date, { token })).json()
        .reviewPending,
    ).toBe(true);
    const officer = await h.tokenFor('district_officer');
    expect((await h.inject('GET', url, { token: officer.token })).statusCode).toBe(403);
    expect(
      (await h.inject('GET', '/api/v1/wearables/cohort', { token: officer.token })).json().participants,
    ).toBeNull();
    expect(
      (await h.inject('DELETE', '/api/v1/wearables/' + athleteId + '/grant', { token })).statusCode,
    ).toBe(403);
  });
});
