import { toMsisdn } from '../sms-http';
import type { WhatsAppAdapter, WhatsAppMessage } from './index';

export interface CloudWhatsAppSettings {
  /** e.g. https://graph.facebook.com/v21.0 */
  apiBase: string;
  token: string;
  phoneNumberId: string;
}

/** Internal template code → the name of a template Meta has approved, read from config at send time. */
export type ApprovedTemplates = () => Promise<Record<string, string>>;

/**
 * WhatsApp Business messages through the WhatsApp Cloud API (FR-INT-02). Only approved templates may be
 * sent: a template code with no approved name is refused. Opt-outs are checked by the caller before this
 * is reached (NotificationService.dispatch).
 */
export class CloudWhatsAppAdapter implements WhatsAppAdapter {
  readonly name = 'whatsapp_cloud';
  constructor(
    private readonly fetchImpl: typeof fetch,
    private readonly settings: CloudWhatsAppSettings,
    private readonly templates: ApprovedTemplates,
  ) {}

  async send(message: WhatsAppMessage): Promise<{ ref: string | null }> {
    const name = (await this.templates())[message.template];
    if (!name) throw new Error(`template_not_approved:${message.template}`);
    const res = await this.fetchImpl(
      `${this.settings.apiBase.replace(/\/$/, '')}/${this.settings.phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.settings.token}`,
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: toMsisdn(message.to),
          type: 'template',
          template: {
            name,
            language: { code: message.lang },
            components: message.params.length
              ? [{ type: 'body', parameters: message.params.map((text) => ({ type: 'text', text })) }]
              : [],
          },
        }),
      },
    );
    if (!res.ok) throw new Error(`http_${res.status}`);
    const body = (await res.json().catch(() => ({}))) as { messages?: { id?: string }[] };
    return { ref: body.messages?.[0]?.id ?? null };
  }
}
