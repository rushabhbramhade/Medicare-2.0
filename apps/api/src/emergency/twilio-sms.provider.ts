import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import twilio, { Twilio } from 'twilio';
import { JsonStoreService } from '../common/json-store.service';
import type { EmergencyEvent } from './emergency.types';

export type TwilioSmsStatus =
  | 'NOT_CONFIGURED'
  | 'DRY_RUN'
  | 'BLOCKED_BY_TEST_LIMIT'
  | 'BLOCKED_BY_SEGMENT_LIMIT'
  | 'PROVIDER_ACCEPTED'
  | 'FAILED_TEMPORARY'
  | 'FAILED_PERMANENT'
  | 'UNKNOWN';

export interface TwilioSmsSendResult {
  accepted: boolean;
  status: TwilioSmsStatus;
  providerMessageId: string | null;
  providerStatus: string | null;
  safeDescription: string;
  errorCode: string | null;
  segments: number;
  toMasked: string;
  testMode: boolean;
  dryRun: boolean;
  dailyCount: number;
  dailyCap: number;
}

interface SmsBudgetRecord {
  date: string;
  count: number;
  eventIds: string[];
  entries: Array<{ eventId: string; toMasked: string; at: string; sid: string | null }>;
}

const BUDGET_KEY = 'twilio-sms-budget';
const E164 = /^\+[1-9]\d{6,15}$/;

@Injectable()
export class TwilioSmsProvider {
  private readonly logger = new Logger(TwilioSmsProvider.name);
  private client: Twilio | null = null;
  private verifiedCache: { expires: number; numbers: Set<string> } | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly store: JsonStoreService,
  ) {}

  get enabled(): boolean {
    return this.config.get<string>('TWILIO_ENABLED') === 'true';
  }

  get testMode(): boolean {
    return this.config.get<string>('TWILIO_TEST_MODE') !== 'false';
  }

  get dryRun(): boolean {
    return this.config.get<string>('TWILIO_DRY_RUN') !== 'false';
  }

  get configured(): boolean {
    return this.enabled && !!this.accountSid && !!this.authToken && !!this.fromNumber;
  }

  get fromNumber(): string {
    return (this.config.get<string>('TWILIO_PHONE_NUMBER') || '').trim();
  }

  get maxSegments(): number {
    return this.positiveInt('TWILIO_MAX_SEGMENTS_PER_MESSAGE', 6);
  }

  get maxPerSos(): number {
    return this.positiveIntAny(
      ['TWILIO_MAX_SMS_PER_SOS', 'TWILIO_TEST_MAX_MESSAGES_PER_SOS'],
      1,
    );
  }

  get allowlist(): string[] {
    return (this.config.get<string>('TWILIO_TEST_ALLOWED_RECIPIENTS') || '')
      .split(',')
      .map((value) => normalizePhone(value))
      .filter((value): value is string => !!value);
  }

  get statusCallbackUrl(): string {
    return (this.config.get<string>('TWILIO_STATUS_CALLBACK_URL') || '').trim();
  }

  async getStatus() {
    const budget = await this.readBudget();
    const cap = this.dailyCap;
    return {
      provider: 'Twilio',
      sdk: 'twilio',
      enabled: this.enabled,
      configured: this.configured,
      testMode: this.testMode,
      dryRun: this.dryRun,
      senderMasked: maskPhone(this.fromNumber),
      accountSidSuffix: this.accountSid ? this.accountSid.slice(-4) : null,
      dailyCount: budget.count,
      dailyCap: cap,
      allowlistConfigured: this.allowlist.length > 0,
      allowlistCount: this.allowlist.length,
      statusCallbackConfigured: !!this.statusCallbackUrl,
      maxSegments: this.maxSegments,
      maxPerSos: this.maxPerSos,
      message: !this.enabled
        ? 'Twilio SMS is disabled by configuration.'
        : !this.configured
          ? 'Twilio SMS credentials are incomplete.'
          : this.dryRun
            ? 'Twilio SMS is configured in dry-run mode. No real SMS will be sent.'
            : this.testMode
              ? 'Twilio SMS is configured in test mode with an allowlist and daily cap.'
              : 'Twilio SMS is configured for production sending.',
    };
  }

  async sendEmergencySms(
    event: EmergencyEvent,
    link: string,
  ): Promise<TwilioSmsSendResult> {
    const to = normalizePhone(event.helperPhone);
    const toMasked = maskPhone(to || event.helperPhone);
    const budget = await this.readBudget();
    const base: TwilioSmsSendResult = {
      accepted: false,
      status: 'NOT_CONFIGURED',
      providerMessageId: null,
      providerStatus: null,
      safeDescription: '',
      errorCode: null,
      segments: 0,
      toMasked,
      testMode: this.testMode,
      dryRun: this.dryRun,
      dailyCount: budget.count,
      dailyCap: this.dailyCap,
    };

    if (!to || !E164.test(to)) {
      return {
        ...base,
        status: 'FAILED_PERMANENT',
        errorCode: 'INVALID_TO',
        safeDescription: 'The saved helper phone number is not a valid E.164 number. Update the helper contact and try SOS again.',
      };
    }
    if (!this.enabled) {
      return {
        ...base,
        status: 'NOT_CONFIGURED',
        errorCode: 'DISABLED',
        safeDescription: 'Twilio SMS is disabled by configuration.',
      };
    }
    if (!this.configured) {
      return {
        ...base,
        status: 'NOT_CONFIGURED',
        errorCode: 'NOT_CONFIGURED',
        safeDescription: 'Twilio SMS credentials are incomplete.',
      };
    }

    const body = this.buildBody(event, link);
    const segments = estimateSegments(body);
    if (segments > this.maxSegments) {
      return {
        ...base,
        status: 'BLOCKED_BY_SEGMENT_LIMIT',
        errorCode: 'SEGMENT_LIMIT',
        segments,
        safeDescription: `The SMS would use ${segments} segments; the configured limit is ${this.maxSegments}.`,
      };
    }
    if (this.dryRun) {
      return {
        ...base,
        status: 'DRY_RUN',
        segments,
        safeDescription:
          'Dry-run is enabled. The SMS was simulated and no request was sent to Twilio.',
      };
    }
    if (this.testMode && !this.allowlist.includes(to)) {
      return {
        ...base,
        status: 'BLOCKED_BY_TEST_LIMIT',
        errorCode: 'TEST_ALLOWLIST',
        segments,
        safeDescription:
          'Test mode blocked this SMS because the helper number is not in TWILIO_TEST_ALLOWED_RECIPIENTS.',
      };
    }
    if (this.testMode) {
      const verified = await this.verifiedDestinations();
      if (verified && !verified.has(to)) {
        return {
          ...base,
          status: 'BLOCKED_BY_TEST_LIMIT',
          errorCode: 'TRIAL_UNVERIFIED',
          segments,
          safeDescription:
            'The Twilio trial account cannot send to this helper number because it is not verified. Verify the helper number in Twilio Console > Phone Numbers > Verified Caller IDs, or upgrade the account. Call 112 and your helper directly now.',
        };
      }
    }

    const reservation = await this.reserveBudget(event.id, toMasked);
    if (!reservation.allowed) {
      return {
        ...base,
        status: 'BLOCKED_BY_TEST_LIMIT',
        errorCode: reservation.reason,
        segments,
        dailyCount: reservation.count,
        safeDescription: reservation.reason === 'DAILY_CAP'
          ? `The daily SMS cap of ${this.dailyCap} has been reached.`
          : 'An SMS send was already reserved for this SOS event.',
      };
    }

    try {
      const message = await this.clientOrThrow().messages.create({
        to,
        from: this.fromNumber,
        body,
        ...(this.statusCallbackUrl ? { statusCallback: this.statusCallbackUrl } : {}),
      });
      return {
        ...base,
        accepted: true,
        status: 'PROVIDER_ACCEPTED',
        providerMessageId: message.sid || null,
        providerStatus: message.status || 'queued',
        segments: Number(message.numSegments) || segments,
        dailyCount: reservation.count,
        safeDescription:
          'Twilio accepted the SMS request. This is not proof that the helper received or read it.',
      };
    } catch (error) {
      const classified = classifyTwilioError(error);
      this.logger.warn(`Twilio SMS send failed: ${classified.code}`);
      await this.releaseBudget(event.id);
      return {
        ...base,
        status: classified.temporary ? 'FAILED_TEMPORARY' : 'FAILED_PERMANENT',
        errorCode: classified.code,
        segments,
        dailyCount: Math.max(0, reservation.count - 1),
        safeDescription: classified.message,
      };
    }
  }

  async releaseBudget(eventId: string): Promise<void> {
    const today = new Date().toISOString().slice(0, 10);
    await this.store.update<SmsBudgetRecord>(
      BUDGET_KEY,
      { date: today, count: 0, eventIds: [], entries: [] },
      (current) => {
        const record =
          !current || current.date !== today
            ? { date: today, count: 0, eventIds: [], entries: [] }
            : current;
        if (!record.eventIds.includes(eventId)) return record;
        return {
          ...record,
          count: Math.max(0, record.count - 1),
          eventIds: record.eventIds.filter((id) => id !== eventId),
          entries: record.entries.filter((entry) => entry.eventId !== eventId),
        };
      },
    );
  }

  validateSignature(signature: string | undefined, payload: Record<string, unknown>): boolean {
    const token = this.authToken;
    const url = this.statusCallbackUrl;
    if (!token || !url || !signature) return false;
    const params: Record<string, string> = {};
    for (const [key, value] of Object.entries(payload)) {
      if (value != null) params[key] = String(value);
    }
    try {
      return twilio.validateRequest(token, signature, url, params);
    } catch {
      return false;
    }
  }

  private get accountSid(): string {
    return (this.config.get<string>('TWILIO_ACCOUNT_SID') || '').trim();
  }

  private get authToken(): string {
    return (this.config.get<string>('TWILIO_AUTH_TOKEN') || '').trim();
  }

  private get dailyCap(): number {
    return this.positiveIntAny(
      this.testMode
        ? ['TWILIO_MAX_TEST_SMS_PER_DAY', 'TWILIO_TEST_MAX_MESSAGES_PER_DAY']
        : ['TWILIO_MAX_SMS_PER_DAY', 'TWILIO_MAX_MESSAGES_PER_DAY'],
      this.testMode ? 3 : 50,
    );
  }

  private positiveInt(name: string, fallback: number): number {
    return this.positiveIntAny([name], fallback);
  }

  private positiveIntAny(names: string[], fallback: number): number {
    for (const name of names) {
      const raw = this.config.get<string>(name);
      if (raw == null || raw === '') continue;
      const value = Number(raw);
      if (Number.isFinite(value) && value > 0) return Math.floor(value);
    }
    return fallback;
  }

  private clientOrThrow(): Twilio {
    if (this.client) return this.client;
    this.client = twilio(this.accountSid, this.authToken);
    return this.client;
  }

  private async verifiedDestinations(): Promise<Set<string> | null> {
    if (this.verifiedCache && this.verifiedCache.expires > Date.now()) {
      return this.verifiedCache.numbers;
    }
    try {
      const numbers = await this.clientOrThrow().outgoingCallerIds.list({ limit: 100 });
      const verified = new Set(numbers.map((item) => normalizePhone(item.phoneNumber)).filter(Boolean));
      this.verifiedCache = { expires: Date.now() + 10 * 60_000, numbers: verified };
      return verified;
    } catch (error) {
      this.logger.warn(`Twilio verified-number lookup failed: ${(error as Error).message}`);
      return null;
    }
  }

  private buildBody(event: EmergencyEvent, link: string): string {
    return buildEmergencySmsBody(event, link);
  }

  private async readBudget(): Promise<SmsBudgetRecord> {
    const today = new Date().toISOString().slice(0, 10);
    const record = await this.store.read<SmsBudgetRecord | null>(BUDGET_KEY, null);
    if (!record || record.date !== today) {
      return { date: today, count: 0, eventIds: [], entries: [] };
    }
    return {
      date: record.date,
      count: Number(record.count) || 0,
      eventIds: Array.isArray(record.eventIds) ? record.eventIds : [],
      entries: Array.isArray(record.entries) ? record.entries : [],
    };
  }

  private async reserveBudget(
    eventId: string,
    toMasked: string,
  ): Promise<{ allowed: boolean; count: number; reason: string | null }> {
    const today = new Date().toISOString().slice(0, 10);
    let result: { allowed: boolean; count: number; reason: string | null } = {
      allowed: false,
      count: 0,
      reason: 'UNKNOWN',
    };
    await this.store.update<SmsBudgetRecord>(BUDGET_KEY, { date: today, count: 0, eventIds: [], entries: [] }, (current) => {
      const record =
        !current || current.date !== today
          ? { date: today, count: 0, eventIds: [], entries: [] }
          : current;
      if (record.eventIds.includes(eventId)) {
        result = { allowed: false, count: record.count, reason: 'DUPLICATE_EVENT' };
        return record;
      }
      if (record.count >= this.dailyCap) {
        result = { allowed: false, count: record.count, reason: 'DAILY_CAP' };
        return record;
      }
      const next: SmsBudgetRecord = {
        date: today,
        count: record.count + 1,
        eventIds: [...record.eventIds, eventId],
        entries: [
          ...record.entries,
          { eventId, toMasked, at: new Date().toISOString(), sid: null },
        ].slice(-100),
      };
      result = { allowed: true, count: next.count, reason: null };
      return next;
    });
    return result;
  }
}

export function buildEmergencySmsBody(event: EmergencyEvent, link: string): string {
  const name = (event.patientName || 'Patient')
    .replace(/[^\w .'-]/g, '')
    .trim()
    .slice(0, 24) || 'Patient';
  const phone = normalizePhone(event.patientPhone || '') || 'Not available';
  return [
    `MEDICARE AI SOS: ${name} needs urgent help.`,
    `Call: ${phone}`,
    `Location & hospital: ${link}`,
    'Ambulance: 108',
  ].join('\n');
}

export function normalizePhone(value: string): string {
  const compact = (value || '').replace(/[^\d+]/g, '');
  if (!compact) return '';
  if (compact.startsWith('+')) return compact;
  if (compact.length === 10) return `+91${compact}`;
  if (compact.length === 12 && compact.startsWith('91')) return `+${compact}`;
  return compact;
}

export function maskPhone(value: string): string {
  const compact = normalizePhone(value);
  if (compact.length < 4) return '****';
  return `${compact.slice(0, 3)}****${compact.slice(-3)}`;
}

export function estimateSegments(body: string): number {
  if (!body) return 1;
  // Concatenated SMS reserves space for the user-data header, so use the multipart limits.
  const unicode = /[^\x00-\x7F]/.test(body);
  const size = unicode ? 67 : 153;
  return Math.max(1, Math.ceil(body.length / size));
}

function classifyTwilioError(error: unknown): { temporary: boolean; code: string; message: string } {
  const candidate = error as {
    code?: number | string;
    status?: number;
    message?: string;
    moreInfo?: string;
  };
  const code = candidate?.code != null ? String(candidate.code) : 'TWILIO_ERROR';
  const status = Number(candidate?.status || 0);
  const temporary = status === 429 || status >= 500 || ['20429', '30001', '30002'].includes(code);
  if (code === '21608') {
    return {
      temporary: false,
      code,
      message:
        'The Twilio trial account cannot send to this helper number because it is not verified. Verify the helper number in Twilio Console > Phone Numbers > Verified Caller IDs, or upgrade the account. Call 112 and your helper directly now.',
    };
  }
  if (code === '21211') {
    return {
      temporary: false,
      code,
      message: 'Twilio rejected the helper phone number. Update the saved helper number to a valid E.164 number and try SOS again.',
    };
  }
  if (code === '21614') {
    return {
      temporary: false,
      code,
      message: 'Twilio reports that the helper number is not a mobile number that can receive SMS. Update the helper contact and try SOS again.',
    };
  }
  if (code === '21612' || code === '21610') {
    return {
      temporary: false,
      code,
      message: 'Twilio cannot deliver SMS to this helper number. Update the helper contact or contact the carrier, then try SOS again.',
    };
  }
  return {
    temporary,
    code,
    message: temporary
      ? 'Twilio could not be reached or returned a temporary error. The SMS was not retried automatically. Call 112 and your helper directly.'
      : 'Twilio rejected the SMS request. Check the Twilio account, sender, destination and trial restrictions. Call 112 and your helper directly.',
  };
}
