import { describe, expect, it } from 'vitest';
import { loadEnv } from '../env';
import { SmtpEmailAdapter, type MailTransport } from './email-smtp';
import { createAdaptersFromEnv, memoryChannels } from './from-env';
import { HttpSmsAdapter, toMsisdn } from './sms-http';
import { CloudWhatsAppAdapter } from './whatsapp/cloud';

interface Call {
  url: string;
  init: RequestInit;
}
function fakeFetch(status = 200, body: unknown = {}) {
  const calls: Call[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { impl, calls };
}
const json = (c: Call) => JSON.parse(String(c.init.body)) as Record<string, unknown>;
const headers = (c: Call) => c.init.headers as Record<string, string>;
const BASE_ENV = { NODE_ENV: 'test', JWT_SECRET: 'x'.repeat(40) };

describe('DLT SMS gateway adapter (FR-INT-01, P21-T02)', () => {
  const settings = { url: 'https://sms.example/send', apiKey: 'k-123', senderId: 'KHELUP' };
  const templates = async () => ({ otp: '1707000000000000001' });

  it('posts the DLT template ID, sender and an international number', async () => {
    const f = fakeFetch();
    await new HttpSmsAdapter(f.impl, settings, templates).send('9876543210', 'otp', 'Your code is 123456');
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]!.url).toBe('https://sms.example/send');
    expect(headers(f.calls[0]!).authorization).toBe('Bearer k-123');
    expect(json(f.calls[0]!)).toEqual({
      sender: 'KHELUP',
      to: '919876543210',
      templateId: '1707000000000000001',
      text: 'Your code is 123456',
    });
  });

  it('refuses a template without a DLT ID and reports gateway errors', async () => {
    const ok = fakeFetch();
    await expect(
      new HttpSmsAdapter(ok.impl, settings, templates).send('9876543210', 'digest', 'x'),
    ).rejects.toThrow('no_dlt_template:digest');
    expect(ok.calls).toHaveLength(0);
    const down = fakeFetch(500);
    await expect(
      new HttpSmsAdapter(down.impl, settings, templates).send('9876543210', 'otp', 'x'),
    ).rejects.toThrow('http_500');
  });

  it('normalises +91 and spaced numbers', () => {
    expect(toMsisdn('+91 98765 43210')).toBe('919876543210');
    expect(toMsisdn('9876543210')).toBe('919876543210');
  });
});

describe('WhatsApp Cloud API adapter (FR-INT-02, P21-T02)', () => {
  const settings = { apiBase: 'https://graph.example/v21.0/', token: 't-1', phoneNumberId: '555' };
  const templates = async () => ({ case_opened: 'khel_case_opened_v1' });

  it('sends only approved templates, with the body parameters in order', async () => {
    const f = fakeFetch(200, { messages: [{ id: 'wamid.ABC' }] });
    const out = await new CloudWhatsAppAdapter(f.impl, settings, templates).send({
      to: '9876543210',
      template: 'case_opened',
      lang: 'hi',
      params: ['Ravi', '12-12-2026'],
      text: 'unused by the API',
    });
    expect(out).toEqual({ ref: 'wamid.ABC' });
    expect(f.calls[0]!.url).toBe('https://graph.example/v21.0/555/messages');
    expect(headers(f.calls[0]!).authorization).toBe('Bearer t-1');
    expect(json(f.calls[0]!)).toEqual({
      messaging_product: 'whatsapp',
      to: '919876543210',
      type: 'template',
      template: {
        name: 'khel_case_opened_v1',
        language: { code: 'hi' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: 'Ravi' },
              { type: 'text', text: '12-12-2026' },
            ],
          },
        ],
      },
    });
  });

  it('refuses a template that is not approved', async () => {
    const f = fakeFetch();
    await expect(
      new CloudWhatsAppAdapter(f.impl, settings, templates).send({
        to: '9876543210',
        template: 'digest',
        lang: 'en',
        params: [],
        text: '',
      }),
    ).rejects.toThrow('template_not_approved:digest');
    expect(f.calls).toHaveLength(0);
  });
});

describe('SMTP email adapter (FR-DSH-04, P21-T02)', () => {
  it('hands the report and its attachment to the transport', async () => {
    const sent: Parameters<MailTransport['sendMail']>[0][] = [];
    const transport: MailTransport = { sendMail: async (m) => void sent.push(m) };
    await new SmtpEmailAdapter(transport, 'reports@khel.example').send({
      to: ['dso@up.example'],
      subject: 'District monthly',
      text: 'Attached.',
      attachments: [{ fileName: 'r.pdf', mimeType: 'application/pdf', bytes: new Uint8Array([1, 2, 3]) }],
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      from: 'reports@khel.example',
      to: ['dso@up.example'],
      subject: 'District monthly',
    });
    expect([...sent[0]!.attachments[0]!.content]).toEqual([1, 2, 3]);
  });
});

describe('provider selection from the environment (P21-T02)', () => {
  const config = { get: async <T>() => ({}) as T };

  it('keeps memory adapters by default and accepts the old "console" value', () => {
    const env = loadEnv({ ...BASE_ENV, SMS_PROVIDER: 'console', WHATSAPP_PROVIDER: 'console' });
    const a = createAdaptersFromEnv(env, config);
    expect([a.sms.name, a.whatsapp.name, a.email.name]).toEqual(['memory', 'memory', 'memory']);
    expect(memoryChannels(a)).toEqual(['SMS', 'WhatsApp', 'email']);
  });

  it('builds the real adapters when configured', () => {
    const env = loadEnv({
      ...BASE_ENV,
      SMS_PROVIDER: 'http',
      SMS_API_URL: 'https://sms.example/send',
      SMS_API_KEY: 'k',
      SMS_SENDER_ID: 'KHELUP',
      WHATSAPP_PROVIDER: 'cloud',
      WHATSAPP_API_TOKEN: 't',
      WHATSAPP_PHONE_NUMBER_ID: '555',
      EMAIL_PROVIDER: 'smtp',
      SMTP_URL: 'smtp://relay.example:587',
      EMAIL_FROM: 'reports@khel.example',
    });
    const a = createAdaptersFromEnv(env, config);
    expect([a.sms.name, a.whatsapp.name, a.email.name]).toEqual(['http', 'whatsapp_cloud', 'smtp']);
    expect(memoryChannels(a)).toEqual([]);
  });

  it('refuses a provider without its credentials, naming each missing variable', () => {
    expect(() => loadEnv({ ...BASE_ENV, SMS_PROVIDER: 'http' })).toThrow(
      /SMS_API_URL, SMS_API_KEY, SMS_SENDER_ID/,
    );
    expect(() => loadEnv({ ...BASE_ENV, EMAIL_PROVIDER: 'smtp', SMTP_URL: 'smtp://x' })).toThrow(
      /EMAIL_FROM/,
    );
  });
});
