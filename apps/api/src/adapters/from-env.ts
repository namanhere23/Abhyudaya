import { createTransport } from 'nodemailer';
import type { Env } from '../env';
import { MemoryEmailAdapter, type EmailAdapter } from './email';
import { MemorySmsAdapter, type Adapters, type SmsAdapter } from './index';
import { SmtpEmailAdapter } from './email-smtp';
import { HttpSmsAdapter } from './sms-http';
import { CloudWhatsAppAdapter } from './whatsapp/cloud';
import { MemoryWhatsAppAdapter, type WhatsAppAdapter } from './whatsapp';

/** Reads template maps from config (the ConfigService, or a stub in tests). */
export interface TemplateSource {
  get<T>(key: string): Promise<T>;
}

export interface Channels {
  sms: SmsAdapter;
  whatsapp: WhatsAppAdapter;
  email: EmailAdapter;
}

/** Channels still kept in memory, so the server can warn that nothing leaves the process. */
export const memoryChannels = (a: Pick<Adapters, 'sms' | 'whatsapp' | 'email'>): string[] =>
  [
    a.sms.name === 'memory' ? 'SMS' : null,
    a.whatsapp?.name === 'memory' ? 'WhatsApp' : null,
    a.email?.name === 'memory' ? 'email' : null,
  ].filter((x): x is string => x !== null);

/**
 * The outbound channels named by the environment (FR-INT-01, FR-INT-02, FR-DSH-04). Tests and development
 * keep the in-memory adapters; a deployment sets SMS_PROVIDER=http, WHATSAPP_PROVIDER=cloud and
 * EMAIL_PROVIDER=smtp with their credentials (`loadEnv` refuses a provider without them).
 */
export function createAdaptersFromEnv(
  env: Env,
  config: TemplateSource,
  log?: (msg: string) => void,
  fetchImpl: typeof fetch = fetch,
): Channels {
  const sms: SmsAdapter =
    env.SMS_PROVIDER === 'http'
      ? new HttpSmsAdapter(
          fetchImpl,
          { url: env.SMS_API_URL, apiKey: env.SMS_API_KEY, senderId: env.SMS_SENDER_ID },
          () => config.get<Record<string, string>>('messaging.sms_dlt_templates'),
        )
      : new MemorySmsAdapter(log);
  const whatsapp: WhatsAppAdapter =
    env.WHATSAPP_PROVIDER === 'cloud'
      ? new CloudWhatsAppAdapter(
          fetchImpl,
          {
            apiBase: env.WHATSAPP_API_BASE,
            token: env.WHATSAPP_API_TOKEN,
            phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
          },
          () => config.get<Record<string, string>>('messaging.whatsapp_templates'),
        )
      : new MemoryWhatsAppAdapter();
  const email: EmailAdapter =
    env.EMAIL_PROVIDER === 'smtp'
      ? new SmtpEmailAdapter(createTransport(env.SMTP_URL), env.EMAIL_FROM)
      : new MemoryEmailAdapter();
  return { sms, whatsapp, email };
}
