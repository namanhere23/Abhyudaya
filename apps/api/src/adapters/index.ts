import type { EmailAdapter } from './email';
import type { NarrativeWriter } from './llm';
import type { SelectionReviewWriter } from './llm/selection-review';
import type { OtpVerifier } from './otp';
import type { PushAdapter } from './push';
import type { SheetExtractor } from './sheet-extractor';
import type { FileStorage } from './storage';
import type { WhatsAppAdapter } from './whatsapp';

export * from './email';
export * from './llm';
export * from './otp';
export * from './push';
export * from './sheet-extractor';
export * from './storage';
export * from './whatsapp';

/**
 * Outbound channels sit behind interfaces so tests and development never send real messages
 * (AGENTS.md §1). Production adapters (SMS gateway, WhatsApp BSP, push) are added in P13.
 */
export interface SmsMessage {
  to: string;
  text: string;
  template: string;
  at: Date;
}

export interface SmsAdapter {
  readonly name: string;
  send(to: string, template: string, text: string): Promise<void>;
}

/** Development / test adapter: keeps messages in memory and logs them. */
export class MemorySmsAdapter implements SmsAdapter {
  readonly name = 'memory';
  readonly sent: SmsMessage[] = [];
  constructor(private readonly log?: (msg: string) => void) {}
  async send(to: string, template: string, text: string): Promise<void> {
    this.sent.push({ to, template, text, at: new Date() });
    this.log?.(`[sms:${template}] → ${to.slice(0, 2)}******${to.slice(-2)}`);
  }
  last(to: string): SmsMessage | undefined {
    return [...this.sent].reverse().find((m) => m.to === to);
  }
}

export interface Adapters {
  sms: SmsAdapter;
  /** File storage; when absent the app uses FILE_STORAGE_DIR, or memory when that is not set. */
  storage?: FileStorage;
  /** Result-sheet reader; when absent the app uses Claude if ANTHROPIC_API_KEY is set, else CSV/text only. */
  sheetExtractor?: SheetExtractor;
  /** Push notifications; memory unless PUSH_PROVIDER=expo. */
  push?: PushAdapter;
  /** WhatsApp templates; memory until a BSP adapter is configured [C]. */
  whatsapp?: WhatsAppAdapter;
  /** Email for scheduled reports; memory until a relay is configured [C]. */
  email?: EmailAdapter;
  /** AI narrative writer; Claude when ANTHROPIC_API_KEY is set, otherwise none and templates are used. */
  narrativeWriter?: NarrativeWriter;
  selectionReviewWriter?: SelectionReviewWriter;
  /** One-time codes owned by an outside service (Twilio Verify); absent means the API's own codes. */
  otp?: OtpVerifier;
}

export const createDevAdapters = (log?: (msg: string) => void): Adapters => ({
  sms: new MemorySmsAdapter(log),
});
