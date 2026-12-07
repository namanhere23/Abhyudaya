/**
 * Email for scheduled reports (FR-DSH-04). Memory until the department's mail relay is known [C]; the
 * interface carries attachments so a relay adapter needs no other change.
 */
export interface EmailAttachment {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
}

export interface EmailMessage {
  to: string[];
  subject: string;
  text: string;
  attachments: EmailAttachment[];
}

export interface EmailAdapter {
  readonly name: string;
  send(message: EmailMessage): Promise<void>;
}

/** Development / test adapter: keeps messages in memory. */
export class MemoryEmailAdapter implements EmailAdapter {
  readonly name = 'memory';
  readonly sent: (EmailMessage & { at: Date })[] = [];
  async send(message: EmailMessage): Promise<void> {
    this.sent.push({ ...message, at: new Date() });
  }
}
