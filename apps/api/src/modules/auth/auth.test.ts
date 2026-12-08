import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { tokenResponseSchema } from '@khel/core';
import { DEMO_PASSWORD, hashPassword, schema as s } from '@khel/db';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
beforeAll(async () => (h = await createHarness()));
afterAll(() => h.close());

/** Each test uses its own phone so per-number rate limits never interfere. */
const coachPhone = (n: number) => `90000010${String(n).padStart(2, '0')}`;
const lastCode = (phone: string) => h.sms.last(phone)?.text.match(/\b(\d{6})\b/)?.[1];

async function otpLogin(phone: string, extra: Record<string, unknown> = {}) {
  expect((await h.inject('POST', '/api/v1/auth/otp/request', { body: { phone } })).statusCode).toBe(202);
  const res = await h.inject('POST', '/api/v1/auth/otp/verify', {
    body: { phone, code: lastCode(phone), ...extra },
  });
  expect(res.statusCode, res.body).toBe(200);
  return tokenResponseSchema.parse(res.json());
}

describe('OTP sign-in', () => {
  it('sends a code by SMS and signs a coach in with their capabilities', async () => {
    const req = await h.inject('POST', '/api/v1/auth/otp/request', { body: { phone: '+91 90000 00001' } });
    expect(req.statusCode).toBe(202);
    expect(req.json().demoCode).toMatch(/^\d{6}$/);
    const sms = h.sms.last('9000000001')!;
    expect(sms.text).toContain(req.json().demoCode);
    expect(sms.template).toBe('otp');

    const res = await h.inject('POST', '/api/v1/auth/otp/verify', {
      body: { phone: '9000000001', code: req.json().demoCode },
    });
    expect(res.statusCode).toBe(200);
    const body = tokenResponseSchema.parse(res.json());
    expect(body.user.displayName).toBe('Sunita Yadav');
    expect(body.position.role).toBe('coach');

    const me = await h.inject('GET', '/api/v1/me', { token: body.accessToken });
    expect(me.json().session).toEqual({ idleMinutes: 30 }); // auth.web_idle_minutes
    expect(me.statusCode).toBe(200);
    expect(me.json().capabilities['training.record']).toBe('own');
    expect(me.json().capabilities['config.manage']).toBeUndefined();
    const audit = await h.handle.db
      .select()
      .from(s.auditEvents)
      .where(eq(s.auditEvents.action, 'auth.login'));
    expect(audit.some((a) => a.actorUserId === body.user.id)).toBe(true);
  });

  it('answers the same for unknown numbers without sending anything', async () => {
    const before = h.sms.sent.length;
    const res = await h.inject('POST', '/api/v1/auth/otp/request', { body: { phone: '9876501234' } });
    expect(res.statusCode).toBe(202);
    expect(res.json()).toMatchObject({ sent: true });
    expect(res.json().demoCode).toBeUndefined();
    expect(h.sms.sent.length).toBe(before);
  });

  it('counts wrong attempts and invalidates the code at the limit', async () => {
    const phone = coachPhone(2);
    await h.inject('POST', '/api/v1/auth/otp/request', { body: { phone } });
    const code = lastCode(phone)!;
    const wrong = code === '000000' ? '111111' : '000000';
    const first = await h.inject('POST', '/api/v1/auth/otp/verify', { body: { phone, code: wrong } });
    expect(first.statusCode).toBe(401);
    expect(first.json().detail).toMatch(/4 attempts left/);
    for (let i = 0; i < 4; i++)
      await h.inject('POST', '/api/v1/auth/otp/verify', { body: { phone, code: wrong } });
    const right = await h.inject('POST', '/api/v1/auth/otp/verify', { body: { phone, code } });
    expect(right.statusCode).toBe(401);
  });

  it('rejects an expired code', async () => {
    const phone = coachPhone(3);
    await h.inject('POST', '/api/v1/auth/otp/request', { body: { phone } });
    await h.handle.db
      .update(s.otpCodes)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(s.otpCodes.phone, phone));
    const res = await h.inject('POST', '/api/v1/auth/otp/verify', { body: { phone, code: lastCode(phone) } });
    expect(res.statusCode).toBe(401);
    expect(res.json().detail).toMatch(/expired/);
  });

  it('rate-limits code requests per mobile number', async () => {
    const phone = coachPhone(4);
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++)
      statuses.push((await h.inject('POST', '/api/v1/auth/otp/request', { body: { phone } })).statusCode);
    expect(statuses.slice(0, 5)).toEqual([202, 202, 202, 202, 202]);
    const limited = await h.inject('POST', '/api/v1/auth/otp/request', { body: { phone } });
    expect(limited.statusCode).toBe(429);
    expect(limited.headers['retry-after']).toBeTruthy();
    expect(limited.json().type).toBe('/problems/rate-limited');
  });
});

describe('official sign-in', () => {
  it('signs in with password when the account does not need a second step', async () => {
    const res = await h.inject('POST', '/api/v1/auth/login', {
      body: { login: 'directorate@demo.khelpragati.in', password: DEMO_PASSWORD },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ otpRequired: false, position: { role: 'directorate' } });
  });

  it('requires password then OTP for officials with two-step sign-in', async () => {
    const [u] = await h.handle.db
      .insert(s.users)
      .values({
        displayName: 'Two Step Officer',
        phone: '9555500001',
        email: 'twostep@example.test',
        passwordHash: hashPassword('Correct-Horse-9'),
        requiresOtp: true,
      })
      .returning();
    await h.handle.db
      .insert(s.positions)
      .values({ title: 'MIS operator', role: 'mis_admin', scopeLevel: 'state', holderUserId: u!.id });

    const wrong = await h.inject('POST', '/api/v1/auth/login', {
      body: { login: 'twostep@example.test', password: 'nope' },
    });
    expect(wrong.statusCode).toBe(401);
    const failures = await h.handle.db
      .select()
      .from(s.auditEvents)
      .where(eq(s.auditEvents.action, 'auth.login_failed'));
    expect(failures.some((f) => f.actorUserId === u!.id)).toBe(true);

    const step1 = await h.inject('POST', '/api/v1/auth/login', {
      body: { login: 'TwoStep@Example.test', password: 'Correct-Horse-9' },
    });
    expect(step1.statusCode).toBe(200);
    expect(step1.json().otpRequired).toBe(true);
    // an OTP-only sign-in must not work for a password account
    const bypass = await h.inject('POST', '/api/v1/auth/otp/verify', {
      body: { phone: '9555500001', code: lastCode('9555500001') },
    });
    expect(bypass.statusCode).toBe(401);
    const step2 = await h.inject('POST', '/api/v1/auth/login/otp', {
      body: { challengeId: step1.json().challengeId, code: lastCode('9555500001') },
    });
    expect(step2.statusCode).toBe(200);
    expect(step2.json().position.role).toBe('mis_admin');
  });
});

describe('sessions', () => {
  it('rotates refresh tokens and revokes the family when an old one is reused', async () => {
    const first = await otpLogin(coachPhone(5));
    const second = await h.inject('POST', '/api/v1/auth/refresh', {
      body: { refreshToken: first.refreshToken },
    });
    expect(second.statusCode).toBe(200);
    const rotated = tokenResponseSchema.parse(second.json());
    expect(rotated.refreshToken).not.toBe(first.refreshToken);

    const reuse = await h.inject('POST', '/api/v1/auth/refresh', {
      body: { refreshToken: first.refreshToken },
    });
    expect(reuse.statusCode).toBe(401);
    const afterReuse = await h.inject('POST', '/api/v1/auth/refresh', {
      body: { refreshToken: rotated.refreshToken },
    });
    expect(afterReuse.statusCode).toBe(401);
    const events = await h.handle.db
      .select()
      .from(s.auditEvents)
      .where(eq(s.auditEvents.action, 'auth.refresh_reuse'));
    expect(events.length).toBeGreaterThan(0);
  });

  it('logout ends the session', async () => {
    const t = await otpLogin(coachPhone(6));
    expect(
      (await h.inject('POST', '/api/v1/auth/logout', { body: { refreshToken: t.refreshToken } })).statusCode,
    ).toBe(204);
    expect(
      (await h.inject('POST', '/api/v1/auth/refresh', { body: { refreshToken: t.refreshToken } })).statusCode,
    ).toBe(401);
  });

  it('registers mobile devices, sets and checks the app PIN, and revoking a device ends its sessions', async () => {
    const t = await otpLogin(coachPhone(7), { platform: 'android', deviceName: 'Field phone' });
    expect(t.deviceId).toBeTruthy();
    expect(
      (await h.inject('PUT', '/api/v1/auth/pin', { token: t.accessToken, body: { pin: '4826' } })).statusCode,
    ).toBe(204);
    expect(
      (
        await h.inject('POST', '/api/v1/auth/pin/verify', { token: t.accessToken, body: { pin: '4826' } })
      ).json(),
    ).toEqual({ valid: true });
    expect(
      (
        await h.inject('POST', '/api/v1/auth/pin/verify', { token: t.accessToken, body: { pin: '1111' } })
      ).json(),
    ).toEqual({ valid: false });
    const devices = await h.inject('GET', '/api/v1/auth/devices', { token: t.accessToken });
    expect(devices.json()[0]).toMatchObject({ platform: 'android', name: 'Field phone' });
    expect(
      (await h.inject('DELETE', `/api/v1/auth/devices/${t.deviceId}`, { token: t.accessToken })).statusCode,
    ).toBe(204);
    expect(
      (await h.inject('POST', '/api/v1/auth/refresh', { body: { refreshToken: t.refreshToken } })).statusCode,
    ).toBe(401);
  });

  it('switches between positions held by the same user', async () => {
    const t = await otpLogin(coachPhone(8));
    const [extra] = await h.handle.db
      .insert(s.positions)
      .values({
        title: 'Selection panel member',
        role: 'panel_member',
        scopeLevel: 'state',
        holderUserId: t.user.id,
      })
      .returning();
    const res = await h.inject('POST', '/api/v1/auth/switch-position', {
      token: t.accessToken,
      body: { positionId: extra!.id },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().position.role).toBe('panel_member');
    const me = await h.inject('GET', '/api/v1/me', { token: res.json().accessToken });
    expect(me.json().positions).toHaveLength(2);
    const foreign = await h.tokenFor('directorate');
    const denied = await h.inject('POST', '/api/v1/auth/switch-position', {
      token: t.accessToken,
      body: { positionId: foreign.positionId },
    });
    expect(denied.statusCode).toBe(403);
  });

  it('expired access tokens are refused', async () => {
    const { token } = await h.tokenFor('coach');
    const [, payload] = token.split('.');
    const claims = JSON.parse(Buffer.from(payload!, 'base64url').toString());
    const expired = await h.app.services.tokens.sign(
      {
        userId: claims.sub,
        positionId: claims.pos,
        role: claims.role,
        scopeLevel: claims.sl,
        scopeId: claims.sid,
        deviceId: null,
        demo: true,
      },
      -10,
    );
    const res = await h.inject('GET', '/api/v1/me', { token: expired });
    expect(res.statusCode).toBe(401);
    expect(res.json().detail).toBe('Session expired');
  });
});

describe('demo personas', () => {
  it('lists personas and signs in as one only in DEMO_MODE', async () => {
    const list = await h.inject('GET', '/api/v1/auth/demo/personas');
    expect(list.statusCode).toBe(200);
    const roles = new Set(list.json().map((p: { role: string }) => p.role));
    for (const r of ['directorate', 'district_officer', 'coach', 'athlete', 'guardian'])
      expect(roles.has(r), r).toBe(true);
    const persona = list.json().find((p: { role: string }) => p.role === 'district_officer');
    const login = await h.inject('POST', '/api/v1/auth/demo/login', {
      body: { positionId: persona.positionId },
    });
    expect(login.statusCode).toBe(200);
    expect(login.json().position.role).toBe('district_officer');

    // a real (non-demo) position can never be used
    const [real] = await h.handle.db
      .insert(s.users)
      .values({ displayName: 'Real', phone: '9555500002' })
      .returning();
    const [pos] = await h.handle.db
      .insert(s.positions)
      .values({ title: 'Real coach', role: 'coach', scopeLevel: 'state', holderUserId: real!.id })
      .returning();
    expect(
      (await h.inject('POST', '/api/v1/auth/demo/login', { body: { positionId: pos!.id } })).statusCode,
    ).toBe(404);
  });

  it('is unavailable when DEMO_MODE is off, and OTP codes are never echoed', async () => {
    const prod = await createHarness({ demoMode: false });
    try {
      expect((await prod.inject('GET', '/api/v1/auth/demo/personas')).statusCode).toBe(404);
      const req = await prod.inject('POST', '/api/v1/auth/otp/request', { body: { phone: '9000000001' } });
      expect(req.statusCode).toBe(202);
      expect(req.json().demoCode).toBeUndefined();
      const n = await prod.handle.db.execute(sql`select count(*)::int as n from otp_codes`);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect(Number((n as any).rows[0].n)).toBe(1);
    } finally {
      await prod.close();
    }
  });
});
