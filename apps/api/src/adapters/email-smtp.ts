import type { EmailAdapter, EmailMessage } from './email';

/** The part of a nodemailer transport this adapter uses (a fake in tests). */
export interface MailTransport {
  sendMail(mail: {
    from: string;
    to: string[];
    subject: string;
    text: string;
    attachments: { filename: string; contentType: string; content: Buffer }[];
  }): Promise<unknown>;
}

/** Scheduled reports by email through the department's SMTP relay (FR-DSH-04). */
export class SmtpEmailAdapter implements EmailAdapter {
  readonly name = 'smtp';
  constructor(
    private readonly transport: MailTransport,
    private readonly from: string,
  ) {}

  async send(message: EmailMessage): Promise<void> {
    await this.transport.sendMail({
      from: this.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      attachments: message.attachments.map((a) => ({
        filename: a.fileName,
        contentType: a.mimeType,
        content: Buffer.from(a.bytes),
      })),
    });
  }
}
