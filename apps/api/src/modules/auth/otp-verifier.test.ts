import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { hashPassword, schema as s } from '@khel/db';
import type { OtpVerifier } from '../../adapters';
import { AppError } from '../../lib/errors';
import { createHarness, type Harness } from '../../test/harness';

/** Stands in for Twilio Verify: remembers who was sent a code and accepts only CODE. */
class FakeVerifier implements OtpVerifier {
  readonly name = 'fake_verify';
  readonly started: string[] = [];
  readonly checked: string[] = [];
  down = false;
  static readonly CODE = '424242';
  async start(phone: string) {
    if (this.down) throw new AppError(503, 'otp_unavailable', 'Code not sent', 'Try again later.');
    this.started.push(phone);
  }
  async check(phone: string, code: string) {
    this.checked.push(phone);
    return code === FakeVerifier.CODE;
  }
}

const verifier = new FakeVerifier();
let h: Harness;
beforeAll(async () => (h = await createHarness({ adapters: { otp: verifier } })));
afterAll(() => h.close());

/** A real (not demo) person: the only kind an outside verifier is used for. */
async function realUser(phone: string, extra: Partial<typeof s.users.$inferInsert> = {}) {
  const [u] = await h.handle.db
    .insert(s.users)
    .values({ displayName: `Real ${phone}`, phone, ...extra })
    .returning();
  await h.handle.db
    .insert(s.positions)
    .values({ title: 'MIS operator', role: 'mis_admin', scopeLevel: 'state', holderUserId: u!.id });
  return u!;
}

describe('sign-in codes through an outside verifier (Twilio Verify)', () => {
  it('sends through the verifier, never by SMS or on screen, and signs in with its code', async () => {
    const phone = '9532700001';
    await realUser(phone);
    const smsBefore = h.sms.sent.length;
    const req = await h.inject('POST', '/api/v1/auth/otp/request', { body: { phone } });
    expect(req.statusCode).toBe(202);
    expect(req.json().demoCode).toBeUndefined();
    expect(verifier.started).toContain(phone);
    expect(h.sms.sent.length).toBe(smsBefore);

    const wrong = await h.inject('POST', '/api/v1/auth/otp/verify', { body: { phone, code: '000000' } });
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json().detail).toMatch(/4 attempts left/);
    const ok = await h.inject('POST', '/api/v1/auth/otp/verify', { body: { phone, code: FakeVerifier.CODE } });
    expect(ok.statusCode, ok.body).toBe(200);
    // single use: the same code cannot sign in twice
    const replay = await h.inject('POST', '/api/v1/auth/otp/verify', { body: { phone, code: FakeVerifier.CODE } });
    expect(replay.statusCode).toBe(401);
  });

  it('keeps on-screen codes for demo people, whose numbers no SMS can reach', async () => {
    const started = verifier.started.length;
    const req = await h.inject('POST', '/api/v1/auth/otp/request', { body: { phone: '9000000001' } });
    expect(req.statusCode).toBe(202);
    expect(req.json().demoCode).toMatch(/^\d{6}$/);
    expect(verifier.started.length).toBe(started);
    const ok = await h.inject('POST', '/api/v1/auth/otp/verify', {
      body: { phone: '9000000001', code: req.json().demoCode },
    });
    expect(ok.statusCode).toBe(200);
  });

  it('uses the verifier for the officials’ password + code second step', async () => {
    const phone = '9532700002';
    await realUser(phone, {
      email: 'verify-official@example.test',
      passwordHash: hashPassword('Correct-Horse-9'),
      requiresOtp: true,
    });
    const step1 = await h.inject('POST', '/api/v1/auth/login', {
      body: { login: 'verify-official@example.test', password: 'Correct-Horse-9' },
    });
    expect(step1.statusCode).toBe(200);
    expect(step1.json()).toMatchObject({ otpRequired: true });
    expect(step1.json().demoCode).toBeUndefined();
    expect(verifier.started).toContain(phone);
    const step2 = await h.inject('POST', '/api/v1/auth/login/otp', {
      body: { challengeId: step1.json().challengeId, code: FakeVerifier.CODE },
    });
    expect(step2.statusCode, step2.body).toBe(200);
  });

  it('answers 503 when the verifier is down and keeps the earlier code usable', async () => {
    const phone = '9532700003';
    await realUser(phone);
    await h.inject('POST', '/api/v1/auth/otp/request', { body: { phone } });
    verifier.down = true;
    try {
      const res = await h.inject('POST', '/api/v1/auth/otp/request', { body: { phone } });
      expect(res.statusCode).toBe(503);
      expect(res.json().type).toMatch(/otp_unavailable/);
    } finally {
      verifier.down = false;
    }
    const open = await h.handle.db.select().from(s.otpCodes).where(eq(s.otpCodes.phone, phone));
    expect(open.filter((o) => !o.consumedAt)).toHaveLength(1);
    const ok = await h.inject('POST', '/api/v1/auth/otp/verify', { body: { phone, code: FakeVerifier.CODE } });
    expect(ok.statusCode).toBe(200);
  });
});
