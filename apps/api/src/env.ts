import { z } from 'zod';

const bool = z
  .union([z.boolean(), z.string()])
  .transform((v) => (typeof v === 'boolean' ? v : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())));

/** Server configuration from environment variables only (secrets never live in code or the DB). */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().optional(),
  PGLITE_DIR: z.string().default('.data/pglite'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_ISSUER: z.string().default('abhyudaya'),
  /** Browser origin printed on cards. Set a stable, phone-reachable origin for deployed sites. */
  QR_WEB_ORIGIN: z
    .url({ protocol: /^https?$/ })
    .refine(
      (value) => new URL(value).origin === value.replace(/\/$/, ''),
      'Set QR_WEB_ORIGIN to the web origin only',
    )
    .default('https://abhyudaya-1.onrender.com'),
  /** Independent of JWT_SECRET so cards survive token-key rotation. */
  QR_SIGNING_SECRET: z
    .string()
    .min(16, 'QR_SIGNING_SECRET must be at least 16 characters')
    .default('dev-only-qr-signing-secret'),
  /** Directory for uploaded files (evidence photos). Empty keeps them in memory: tests and quick demos only. */
  FILE_STORAGE_DIR: z.string().default(''),
  /** Claude reads photographed or scanned result sheets (FR-CMP-04). Empty: only CSV and text sheets are read. */
  ANTHROPIC_API_KEY: z.string().default(''),
  ANTHROPIC_MODEL: z.string().default('claude-opus-5-5'),
  META_API_KEY: z.string().trim().default(''),
  META_TRANSCRIPTION_MODEL: z.string().trim().min(1).default('muse-spark-1.2'),
  META_STRATEGY_MODEL: z.string().trim().min(1).optional(),
  META_STRATEGY_ENABLED: bool.default(true),
  WEARABLE_GOOGLE_WEBHOOK_SECRET:z.string().min(32).optional(),
  WEARABLE_GOOGLE_CLIENT_ID:z.string().optional(),
  WEARABLE_GOOGLE_CLIENT_SECRET:z.string().optional(),
  WEARABLE_GOOGLE_REDIRECT_URI:z.url().optional(),
  WEARABLE_TOKEN_KEY:z.string().regex(/^[0-9a-f]{64}$/i).optional(),
  META_COACHING_MODEL: z.string().trim().min(1).default('muse-spark-1.3'),
  /** Push notifications: `memory` keeps them in the process (development); `expo` sends through Expo. */
  PUSH_PROVIDER: z.enum(['memory', 'expo']).default('memory'),
  /** Optional Expo access token when the project has enhanced push security enabled. */
  EXPO_PUSH_ACCESS_TOKEN: z.string().default(''),
  /**
   * One-time codes for sign-in and the officials' second step: `local` (the API makes the code and sends it
   * by SMS) or `twilio_verify` (Twilio Verify makes, sends and checks it).
   */
  OTP_PROVIDER: z.enum(['local', 'twilio_verify']).default('local'),
  TWILIO_ACCOUNT_SID: z.string().default(''),
  TWILIO_AUTH_TOKEN: z.string().default(''),
  TWILIO_VERIFY_SERVICE_SID: z.string().default(''),
  /** SMS (FR-INT-01): `memory` keeps messages in the process; `http` posts to a DLT-registered gateway. */
  SMS_PROVIDER: z.enum(['memory', 'console', 'http']).default('memory'),
  SMS_API_URL: z.string().default(''),
  SMS_API_KEY: z.string().default(''),
  SMS_SENDER_ID: z.string().default(''),
  /** WhatsApp (FR-INT-02): `memory`, or `cloud` for the WhatsApp Cloud API. */
  WHATSAPP_PROVIDER: z.enum(['memory', 'console', 'cloud']).default('memory'),
  WHATSAPP_API_BASE: z.string().default('https://graph.facebook.com/v21.0'),
  WHATSAPP_API_TOKEN: z.string().default(''),
  WHATSAPP_PHONE_NUMBER_ID: z.string().default(''),
  /** Report email (FR-DSH-04): `memory`, or `smtp` through SMTP_URL (smtp[s]://user:pass@host:port). */
  EMAIL_PROVIDER: z.enum(['memory', 'smtp']).default('memory'),
  SMTP_URL: z.string().default(''),
  EMAIL_FROM: z.string().default(''),
  DEMO_MODE: bool.default(false),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  RATE_LIMIT_MAX: z.coerce.number().int().default(600),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});
export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment: ${issues}`);
  }
  const need: [boolean, string, string][] = [
    [parsed.data.SMS_PROVIDER === 'http', 'SMS_API_URL', parsed.data.SMS_API_URL],
    [parsed.data.SMS_PROVIDER === 'http', 'SMS_API_KEY', parsed.data.SMS_API_KEY],
    [parsed.data.SMS_PROVIDER === 'http', 'SMS_SENDER_ID', parsed.data.SMS_SENDER_ID],
    [parsed.data.WHATSAPP_PROVIDER === 'cloud', 'WHATSAPP_API_TOKEN', parsed.data.WHATSAPP_API_TOKEN],
    [
      parsed.data.WHATSAPP_PROVIDER === 'cloud',
      'WHATSAPP_PHONE_NUMBER_ID',
      parsed.data.WHATSAPP_PHONE_NUMBER_ID,
    ],
    [parsed.data.EMAIL_PROVIDER === 'smtp', 'SMTP_URL', parsed.data.SMTP_URL],
    [parsed.data.EMAIL_PROVIDER === 'smtp', 'EMAIL_FROM', parsed.data.EMAIL_FROM],
    [parsed.data.OTP_PROVIDER === 'twilio_verify', 'TWILIO_ACCOUNT_SID', parsed.data.TWILIO_ACCOUNT_SID],
    [parsed.data.OTP_PROVIDER === 'twilio_verify', 'TWILIO_AUTH_TOKEN', parsed.data.TWILIO_AUTH_TOKEN],
    [
      parsed.data.OTP_PROVIDER === 'twilio_verify',
      'TWILIO_VERIFY_SERVICE_SID',
      parsed.data.TWILIO_VERIFY_SERVICE_SID,
    ],
  ];
  const missing = need.filter(([on, , v]) => on && !v.trim()).map(([, name]) => name);
  if (missing.length)
    throw new Error(`Invalid environment: set ${missing.join(', ')} for the chosen provider`);
  if (parsed.data.OTP_PROVIDER === 'twilio_verify') {
    if (!/^AC[0-9a-f]{32}$/i.test(parsed.data.TWILIO_ACCOUNT_SID.trim()))
      throw new Error('Invalid environment: TWILIO_ACCOUNT_SID must be AC followed by 32 hex characters');
    if (!/^VA[0-9a-f]{32}$/i.test(parsed.data.TWILIO_VERIFY_SERVICE_SID.trim()))
      throw new Error('Invalid environment: TWILIO_VERIFY_SERVICE_SID must be VA followed by 32 hex characters');
  }
  if (parsed.data.NODE_ENV === 'production') {
    if (parsed.data.DEMO_MODE) throw new Error('DEMO_MODE must not be enabled in production');
    if (!parsed.data.FILE_STORAGE_DIR) throw new Error('Set FILE_STORAGE_DIR for production');
    if (/change-me/i.test(parsed.data.JWT_SECRET)) throw new Error('Set a real JWT_SECRET for production');
    if (/change-me|dev-only/i.test(parsed.data.QR_SIGNING_SECRET))
      throw new Error('Set a real QR_SIGNING_SECRET for production');
  }
  return parsed.data;
}
