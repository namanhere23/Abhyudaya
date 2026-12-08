import { describe, expect, it } from 'vitest';
import { loadEnv } from '../env';
import { AppError } from '../lib/errors';
import { createOtpVerifier, TwilioVerifyOtp } from './otp';

const SID = `AC${'0123456789abcdef'.repeat(2)}`;
const VA = `VA${'fedcba9876543210'.repeat(2)}`;
const settings = { accountSid: SID, authToken: 'tok-1', serviceSid: VA };
const BASE_ENV = { NODE_ENV: 'test', JWT_SECRET: 'x'.repeat(40) };

interface Call {
  url: string;
  init: RequestInit;
}
function fakeFetch(status: number, body: unknown = {}) {
  const calls: Call[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { impl, calls };
}
const form = (c: Call) => Object.fromEntries(new URLSearchParams(String(c.init.body)));
const headers = (c: Call) => c.init.headers as Record<string, string>;

describe('Twilio Verify one-time codes', () => {
  it('starts an SMS verification with Basic auth, an E.164 number and the language', async () => {
    const f = fakeFetch(201, { status: 'pending' });
    await new TwilioVerifyOtp(f.impl, settings).start('+91 95327 53305', 'hi');
    expect(f.calls[0]!.url).toBe(`https://verify.twilio.com/v2/Services/${VA}/Verifications`);
    expect(f.calls[0]!.init.method).toBe('POST');
    expect(headers(f.calls[0]!).authorization).toBe(`Basic ${Buffer.from(`${SID}:tok-1`).toString('base64')}`);
    expect(form(f.calls[0]!)).toEqual({ To: '+919532753305', Channel: 'sms', Locale: 'hi' });
  });

  it('accepts only an approved check and treats a missing verification as a wrong code', async () => {
    const approved = fakeFetch(200, { status: 'approved', valid: true });
    expect(await new TwilioVerifyOtp(approved.impl, settings).check('9532753305', '123456')).toBe(true);
    expect(approved.calls[0]!.url).toBe(`https://verify.twilio.com/v2/Services/${VA}/VerificationCheck`);
    expect(form(approved.calls[0]!)).toEqual({ To: '+919532753305', Code: '123456' });
    const wrong = fakeFetch(200, { status: 'pending', valid: false });
    expect(await new TwilioVerifyOtp(wrong.impl, settings).check('9532753305', '000000')).toBe(false);
    const gone = fakeFetch(404, { code: 20404 });
    expect(await new TwilioVerifyOtp(gone.impl, settings).check('9532753305', '123456')).toBe(false);
  });

  it('reports an outage as otp_unavailable without leaking details', async () => {
    for (const run of [
      (v: TwilioVerifyOtp) => v.start('9532753305', 'en'),
      (v: TwilioVerifyOtp) => v.check('9532753305', '123456'),
    ]) {
      const err = await run(new TwilioVerifyOtp(fakeFetch(500).impl, settings)).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(AppError);
      expect(err).toMatchObject({ status: 503, slug: 'otp_unavailable' });
    }
    const offline = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    await expect(new TwilioVerifyOtp(offline, settings).start('9532753305', 'en')).rejects.toMatchObject({
      slug: 'otp_unavailable',
    });
  });

  it('is chosen by OTP_PROVIDER and refuses missing or malformed credentials', () => {
    expect(createOtpVerifier(loadEnv(BASE_ENV))).toBeUndefined();
    const env = loadEnv({
      ...BASE_ENV,
      OTP_PROVIDER: 'twilio_verify',
      TWILIO_ACCOUNT_SID: ` ${SID} `,
      TWILIO_AUTH_TOKEN: 'tok',
      TWILIO_VERIFY_SERVICE_SID: VA,
    });
    expect(createOtpVerifier(env)?.name).toBe('twilio_verify');
    expect(() => loadEnv({ ...BASE_ENV, OTP_PROVIDER: 'twilio_verify' })).toThrow(
      /TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID/,
    );
    expect(() =>
      loadEnv({
        ...BASE_ENV,
        OTP_PROVIDER: 'twilio_verify',
        TWILIO_ACCOUNT_SID: SID,
        TWILIO_AUTH_TOKEN: 'tok',
        TWILIO_VERIFY_SERVICE_SID: 'MG123',
      }),
    ).toThrow(/TWILIO_VERIFY_SERVICE_SID must be VA/);
  });
});
