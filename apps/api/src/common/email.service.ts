import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { JsonStoreService } from './json-store.service';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailResult {
  status: 'sent' | 'demo_outbox' | 'failed';
  message: string;
  messageId?: string;
}

interface OutboxEntry extends EmailMessage {
  id: string;
  status: string;
  createdAt: string;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly store: JsonStoreService,
  ) {}

  private get host(): string {
    return this.config.get<string>('MAIL_HOST') || '';
  }

  private get configured(): boolean {
    return !!(this.host && this.config.get<string>('MAIL_USER') && this.config.get<string>('MAIL_PASSWORD'));
  }

  async send(message: EmailMessage): Promise<EmailResult> {
    if (!this.configured) {
      await this.store.append<OutboxEntry>('email-outbox', {
        ...message,
        id: randomUUID(),
        status: 'demo_outbox',
        createdAt: new Date().toISOString(),
      });
      return {
        status: 'demo_outbox',
        message: 'Email is not configured. The message was saved to the demo outbox.',
      };
    }

    try {
      // Keep nodemailer optional so the app still runs without the dependency.
      const nodemailer = require('nodemailer');
      const transport = nodemailer.createTransport({
        host: this.host,
        port: Number(this.config.get<string>('MAIL_PORT') || 587),
        secure: (this.config.get<string>('MAIL_SECURE') || 'false') === 'true',
        auth: {
          user: this.config.get<string>('MAIL_USER'),
          pass: this.config.get<string>('MAIL_PASSWORD'),
        },
      });
      const info = await transport.sendMail({
        from: `"${this.config.get<string>('MAIL_FROM_NAME') || 'Medicare AI'}" <${this.config.get<string>('MAIL_FROM') || this.config.get<string>('MAIL_USER')}>`,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
      return { status: 'sent', message: 'Email sent.', messageId: info.messageId };
    } catch (error) {
      this.logger.warn(`Email delivery failed: ${(error as Error).message}`);
      await this.store.append<OutboxEntry>('email-outbox', {
        ...message,
        id: randomUUID(),
        status: 'failed',
        createdAt: new Date().toISOString(),
      });
      return { status: 'failed', message: 'Email delivery failed; the booking is still saved.' };
    }
  }
}
