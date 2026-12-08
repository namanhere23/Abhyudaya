import type { Lang } from '@khel/i18n';
import { AppError } from '../lib/errors';
import { toMsisdn } from './sms-http';

/**
 * Delivery and checking of one-time codes when an outside service owns the code (PRD §20.1). With no
 * verifier the API generates the code itself, stores its hash and sends it through the SMS adapter. With a
 * verifier the service generates, sends and checks the code: the API never sees it, so it keeps only the
 * attempt count, expiry and single use in `otp_codes`.
 */
export interface OtpVerifier {
  readonly name: string;
  /** Sends a fresh code to the phone. Throws `AppError(503, 'otp_unavailable')` when it cannot. */
  start(phone: string, lang: Lang): Promise<void>;
  /** True when the code is right; false when it is wrong, expired or already used. */
  check(phone: string, code: string): Promise<boolean>;
}

export interface TwilioVerifySettings {
  accountSid: string;
  authToken: string;
  /** Verify service SID (starts with `VA`), created once in the Twilio console or API. */
  serviceSid: string;
  /** Overridable for tests. */
  apiBase?: string;
}

const VERIFY_API = 'https://verify.twilio.com/v2';
const unavailable = () =>
  new AppError(503, 'otp_unavailable', 'Code not sent', 'The code could not be sent. Try again in a few minutes.');

/**
 * Twilio Verify: Twilio picks the code, sends the SMS and checks the reply. Works on trial accounts (to
 * verified numbers), which cannot send the app's own SMS text.
 */
export class TwilioVerifyOtp implements OtpVerifier {
  readonly name = 'twilio_verify';
  constructor(
    private readonly fetchImpl: typeof fetch,
    private readonly settings: TwilioVerifySettings,
  ) {}

  private async post(path: string, form: Record<string, string>): Promise<Response> {
    const { accountSid, authToken, serviceSid } = this.settings;
    const base = (this.settings.apiBase ?? VERIFY_API).replace(/\/$/, '');
    return this.fetchImpl(`${base}/Services/${encodeURIComponent(serviceSid)}/${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
        authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
      },
      body: new URLSearchParams(form).toString(),
      signal: AbortSignal.timeout(15_000),
    });
  }

  async start(phone: string, lang: Lang): Promise<void> {
    let res: Response;
    try {
      res = await this.post('Verifications', { To: `+${toMsisdn(phone)}`, Channel: 'sms', Locale: lang });
    } catch {
      throw unavailable();
    }
    if (!res.ok) throw unavailable();
  }

  async check(phone: string, code: string): Promise<boolean> {
    let res: Response;
    try {
      res = await this.post('VerificationCheck', { To: `+${toMsisdn(phone)}`, Code: code });
    } catch {
      throw unavailable();
    }
    // 404: no pending verification (expired, already approved or too many checks): the code is not valid.
    if (res.status === 404) return false;
    if (!res.ok) throw unavailable();
    const body = (await res.json().catch(() => ({}))) as { status?: string };
    return body.status === 'approved';
  }
}

/** Twilio Verify when OTP_PROVIDER=twilio_verify, otherwise none (the API's own codes over SMS). */
export function createOtpVerifier(env: {
  OTP_PROVIDER: 'local' | 'twilio_verify';
  TWILIO_ACCOUNT_SID: string;
  TWILIO_AUTH_TOKEN: string;
  TWILIO_VERIFY_SERVICE_SID: string;
}): OtpVerifier | undefined {
  if (env.OTP_PROVIDER !== 'twilio_verify') return undefined;
  return new TwilioVerifyOtp(fetch, {
    accountSid: env.TWILIO_ACCOUNT_SID.trim(),
    authToken: env.TWILIO_AUTH_TOKEN.trim(),
    serviceSid: env.TWILIO_VERIFY_SERVICE_SID.trim(),
  });
}
