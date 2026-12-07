/**
 * WhatsApp Business messages may only use pre-approved templates, and only to people who opted in
 * (FR-ALR-06). The provider (a BSP) is configured by environment in production [C].
 */
export interface WhatsAppMessage {
  to: string;
  template: string;
  lang: 'en' | 'hi';
  params: string[];
  /** The rendered text, for the delivery log. */
  text: string;
}

export interface WhatsAppAdapter {
  readonly name: string;
  send(message: WhatsAppMessage): Promise<{ ref: string | null }>;
}

/** Development / test adapter: keeps messages in memory. */
export class MemoryWhatsAppAdapter implements WhatsAppAdapter {
  readonly name = 'memory';
  readonly sent: WhatsAppMessage[] = [];
  async send(message: WhatsAppMessage): Promise<{ ref: string | null }> {
    this.sent.push(message);
    return { ref: `wa-${this.sent.length}` };
  }
}
