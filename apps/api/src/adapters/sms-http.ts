import type { SmsAdapter } from './index';

export interface HttpSmsSettings {
  /** The gateway's send endpoint (a DLT-registered Indian SMS gateway) [C]. */
  url: string;
  apiKey: string;
  /** The DLT-registered six-letter sender ID (header). */
  senderId: string;
}

/** Template code → DLT content-template ID, read from config at send time so admins can edit it. */
export type DltTemplates = () => Promise<Record<string, string>>;

/** 10-digit Indian mobile (optionally +91) → 91XXXXXXXXXX, the form gateways expect. */
export const toMsisdn = (phone: string) => `91${phone.replace(/\D/g, '').slice(-10)}`;

/**
 * SMS through an HTTP gateway (FR-INT-01). Indian DLT rules reject text that is not registered as a
 * content template, so a message whose template has no DLT ID is refused here rather than sent and
 * silently dropped by the operator. A non-2xx answer throws, so the caller logs the failure.
 */
export class HttpSmsAdapter implements SmsAdapter {
  readonly name = 'http';
  constructor(
    private readonly fetchImpl: typeof fetch,
    private readonly settings: HttpSmsSettings,
    private readonly templates: DltTemplates,
  ) {}

  async send(to: string, template: string, text: string): Promise<void> {
    const templateId = (await this.templates())[template];
    if (!templateId) throw new Error(`no_dlt_template:${template}`);
    const res = await this.fetchImpl(this.settings.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        authorization: `Bearer ${this.settings.apiKey}`,
      },
      body: JSON.stringify({ sender: this.settings.senderId, to: toMsisdn(to), templateId, text }),
    });
    if (!res.ok) throw new Error(`http_${res.status}`);
  }
}
