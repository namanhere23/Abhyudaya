import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { istToday, addDays, isoDate, pushSigningInput, SYNC_SIGNATURE_HEADER } from '@khel/core';
import { eq } from 'drizzle-orm';
import { schema as s } from '@khel/db';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness({
    demoMode: false,
    env: {
      WEARABLE_GOOGLE_CLIENT_ID: 'test-client',
      WEARABLE_GOOGLE_CLIENT_SECRET: 'test-client-secret',
      WEARABLE_GOOGLE_REDIRECT_URI: 'http://localhost:5173/wearables',
      WEARABLE_GOOGLE_WEBHOOK_SECRET: 'test-webhook-secret-for-verification-only',
      WEARABLE_TOKEN_KEY: 'ab'.repeat(32),
    },
  });
  // These tests convert a synthetic identity to a live one with no prior tracker grant.
  await h.handle.db.delete(s.wearableConnections);
}, 180000);
afterAll(async () => {
  await h?.close();
});
it('answers only authenticated provider handshakes and requires a signature for deliveries', async () => {
  const url = '/api/v1/wearables/google/notifications',
    auth = { authorization: 'Bearer test-webhook-secret-for-verification-only' };
  expect((await h.inject('POST', url, { body: { type: 'verification' } })).statusCode).toBe(401);
  expect((await h.inject('POST', url, { body: { type: 'verification' }, headers: auth })).statusCode).toBe(
    200,
  );
  expect((await h.inject('POST', url, { body: [], headers: auth })).statusCode).toBe(401);
});
it('requires live adult eligibility, preserves revisions, and erases even after the pilot is disabled', async () => {
  const { token, userId } = await h.tokenFor('athlete'),
    db = h.handle.db,
    a = s.athletes;
  await db.update(a).set({ dateOfBirth: istToday(), isDemo: false }).where(eq(a.userId, userId));
  await h.app.services.config.set('feature.wearables', true, 'verify age gate', null);
  expect((await h.inject('GET', '/api/v1/wearables/members', { token })).json()).toEqual([]);
  await h.app.services.config.set('feature.wearables', false, 'reset', null);
  const [person] = await db
    .update(a)
    .set({
      dateOfBirth: '2000-01-01',
      isDemo: false,
      status: 'active',
      consentPurposes: ['development_monitoring'],
    })
    .where(eq(a.userId, userId))
    .returning({ id: a.id });
  const base = '/api/v1/wearables',
    id = person!.id;
  const grant = { source: 'file', notice: 'wearables-v1', metrics: ['steps'], coach: false, regional: false };
  const post = (path: string, body: unknown) => h.inject('POST', base + path, { body, token });
  expect((await post('/' + id + '/grant', grant)).statusCode).toBe(404);
  await h.app.services.config.set('feature.wearables', true, 'test', null);
  const created = await post('/' + id + '/grant', grant);
  expect(created.statusCode, created.payload).toBe(200);
  const connection = created.json().id;
  const reading = {
    metric: 'steps',
    date: isoDate(addDays(new Date(istToday()), -1)),
    revision: 1,
    value: 0,
  };
  const batch = (...readings: unknown[]) => post('/' + connection + '/batches', { readings });
  expect((await batch(reading)).json()).toEqual({ accepted: 1, duplicates: 0 });
  expect((await batch(reading)).json()).toEqual({ accepted: 0, duplicates: 1 });
  expect((await batch({ ...reading, date: istToday() }, { ...reading, value: 1 })).statusCode).toBe(409);
  expect((await batch({ ...reading, metric: 'restingHr', value: 60 })).statusCode).toBe(403);
  const url = base + '/' + id + '/timeline?date=' + reading.date;
  const observed = await h.inject('GET', url, { token });
  expect(observed.headers['cache-control']).toContain('no-store');
  expect(observed.json().evidence[0].current).toBe(0);
  const pdf = await h.inject('GET', base + '/' + id + '/pdf?date=' + reading.date + '&lang=hi', { token });
  expect(pdf.rawPayload.subarray(0, 4).toString()).toBe('%PDF');
  expect((await batch({ ...reading, revision: 2, value: null })).json().accepted).toBe(1);
  expect((await h.inject('GET', url, { token })).json().points).toEqual([]);
  await h.app.services.config.set('feature.wearables', false, 'pause', null);
  expect((await h.inject('GET', url, { token })).statusCode).toBe(404);
  expect((await h.inject('GET', base + '/own-connections', { token })).json()).toEqual([{ athleteId: id }]);
  expect((await h.inject('DELETE', base + '/' + id + '/grant', { token })).statusCode).toBe(200);
  expect(await db.select().from(s.wearableReadings)).toHaveLength(0);
});

it('accepts a registered Android device, reconciles a removal and rejects a stale snapshot', async () => {
  const { userId, positionId } = await h.tokenFor('athlete'),
    db = h.handle.db;
  await h.app.services.config.set('feature.wearables', true, 'test', null);
  await h.app.services.config.set(
    'wearables.sources',
    { file: true, healthConnect: true, googleHealth: false },
    'native pilot',
    null,
  );
  const [person] = await db
    .update(s.athletes)
    .set({
      dateOfBirth: '2000-01-01',
      isDemo: false,
      status: 'active',
      consentPurposes: ['development_monitoring'],
    })
    .where(eq(s.athletes.userId, userId))
    .returning({ id: s.athletes.id });
  const [user] = await db.select().from(s.users).where(eq(s.users.id, userId));
  const [device] = await db
    .insert(s.devices)
    .values({ userId, platform: 'android', otpVerifiedAt: new Date() })
    .returning();
  const session = await h.app.services.auth.startSession(
    user!,
    positionId,
    device!.id,
    { ip: '127.0.0.1' },
    'otp',
  );
  const token = session.accessToken;
  const base = '/api/v1/wearables',
    grant = await h.inject('POST', base + '/' + person!.id + '/grant', {
      token,
      body: {
        source: 'healthConnect',
        notice: 'wearables-v1',
        metrics: ['steps'],
        coach: false,
        regional: false,
      },
    });
  expect(grant.statusCode, grant.payload).toBe(200);
  const today = istToday(),
    snapshot = {
      connectionId: grant.json().id,
      capturedAt: new Date(Date.now() - 1000).toISOString(),
      from: today,
      through: today,
      readings: [{ metric: 'steps', date: today, value: 10, revision: 1 }],
    };
  const post = (body: unknown, signed: boolean) => {
    const t = Math.floor(Date.now() / 1000);
    return h.inject('POST', base + '/native/snapshot', {
      token,
      body,
      headers: signed
        ? {
            [SYNC_SIGNATURE_HEADER]:
              't=' +
              t +
              ',v1=' +
              createHmac('sha256', session.deviceSecret!).update(pushSigningInput(t, body)).digest('hex'),
          }
        : {},
    });
  };
  expect((await post(snapshot, false)).statusCode).toBe(401);
  const saved = await post(snapshot, true);
  expect(saved.statusCode, saved.payload).toBe(200);
  expect(
    (await post({ ...snapshot, capturedAt: new Date().toISOString(), readings: [] }, true)).json().accepted,
  ).toBe(1);
  expect((await post(snapshot, true)).statusCode).toBe(409);
  const result = await h.inject('GET', base + '/' + person!.id + '/timeline?date=' + today, { token });
  expect(result.json().evidence[0].current).toBeNull();
  await h.inject('DELETE', base + '/' + person!.id + '/grant', { token });
});

it('binds OAuth to the athlete and reconciles an authorized cloud grant with test-provider responses', async () => {
  const { token, userId } = await h.tokenFor('athlete'),
    db = h.handle.db,
    config = h.app.services.config;
  await config.set('feature.wearables', true, 'cloud pilot', null);
  await config.set(
    'wearables.sources',
    { file: true, healthConnect: false, googleHealth: true },
    'cloud pilot',
    null,
  );
  const [person] = await db
    .update(s.athletes)
    .set({
      dateOfBirth: '2000-01-01',
      isDemo: false,
      status: 'active',
      consentPurposes: ['development_monitoring'],
    })
    .where(eq(s.athletes.userId, userId))
    .returning({ id: s.athletes.id });
  const base = '/api/v1/wearables/',
    post = (path: string, body: unknown = {}) => h.inject('POST', base + path, { body, token });
  const grant = {
    source: 'googleHealth',
    notice: 'wearables-v1',
    metrics: ['restingHr'],
    coach: false,
    regional: false,
  };
  expect((await post(person!.id + '/grant', { ...grant, regional: true })).statusCode).toBe(403);
  const linked = await post(person!.id + '/grant', grant);
  expect(linked.statusCode, linked.payload).toBe(200);
  const id = linked.json().id,
    start = await post(id + '/google/start'),
    url = new URL(start.json().url),
    state = url.searchParams.get('state');
  expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  expect((await post(id + '/google/finish', { state: 'wrong', code: 'code' })).statusCode).toBe(403);
  const today = istToday(),
    [year, month, day] = today.split('-').map(Number);
  const transport = vi.fn<typeof fetch>(async (input) => {
    const path = new URL(String(input)).pathname;
    if (path === '/token')
      return Response.json({ access_token: 'test-access', refresh_token: 'test-refresh' });
    if (path.endsWith('/identity')) return Response.json({ healthUserId: 'test-wearer' });
    if (path.endsWith(':reconcile'))
      return Response.json({
        dataPoints: [{ dailyRestingHeartRate: { date: { year, month, day }, beatsPerMinute: '57' } }],
      });
    if (path === '/revoke') return new Response(null, { status: 200 });
    throw Error('Unrecognized test-provider path');
  });
  vi.stubGlobal('fetch', transport);
  try {
    const finish = await post(id + '/google/finish', { state, code: 'test-code' });
    expect(finish.statusCode, finish.payload).toBe(200);
    expect((await post(id + '/google/finish', { state, code: 'test-code' })).statusCode).toBe(403);
    const saved = await post(id + '/google/sync');
    expect(saved.statusCode, saved.payload).toBe(200);
    expect(saved.json().accepted).toBe(1);
    expect((await post(id + '/google/sync')).json().accepted).toBe(0);
    expect(
      (await h.inject('GET', base + person!.id + '/timeline?date=' + today, { token })).json().evidence[0]
        .current,
    ).toBe(57);
    const erased = await h.inject('DELETE', base + person!.id + '/grant', { token });
    expect(erased.json()).toEqual({ erased: true, providerRevoked: true });
  } finally {
    vi.unstubAllGlobals();
  }
});
