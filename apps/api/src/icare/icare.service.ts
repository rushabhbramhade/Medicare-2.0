import {
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IcareChatDto } from './icare.dto';

@Injectable()
export class IcareService {
  private readonly logger = new Logger(IcareService.name);

  constructor(private readonly config: ConfigService) {}

  private get baseUrl(): string {
    return (this.config.get<string>('AI_SERVICE_URL') || '').replace(/\/$/, '');
  }

  private get internalToken(): string {
    return this.config.get<string>('INTERNAL_SERVICE_TOKEN') || '';
  }

  async chat(dto: IcareChatDto) {
    if (!this.baseUrl || !this.internalToken) {
      throw new ServiceUnavailableException('iCare AI is not configured.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);
    try {
      const res = await fetch(`${this.baseUrl}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-token': this.internalToken,
        },
        body: JSON.stringify({
          message: dto.message,
          language: dto.language ?? 'en',
          history: dto.history ?? [],
        }),
        signal: controller.signal,
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        const message =
          data?.error?.message ||
          (typeof data?.detail === 'string' ? data.detail : undefined) ||
          'iCare AI could not answer right now. Please try again.';
        const code = data?.error?.code;
        const status = res.status === 422 ? 422 : res.status === 503 ? 503 : 502;
        throw new HttpException({ message, code }, status);
      }

      return data;
    } catch (err) {
      if (err instanceof HttpException) throw err;
      this.logger.warn(`iCare chat request failed: ${(err as Error).message}`);
      throw new ServiceUnavailableException('iCare AI is temporarily unavailable. Please try again.');
    } finally {
      clearTimeout(timer);
    }
  }

  async status() {
    if (!this.baseUrl) {
      return { available: false, provider: 'gemini', models: [] };
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(`${this.baseUrl}/health`, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) {
        return { available: false, provider: 'gemini', models: [] };
      }
      const body = (await res.json()) as { configured?: boolean; models?: string[]; provider?: string };
      return {
        available: Boolean(body.configured),
        provider: body.provider ?? 'gemini',
        models: body.models ?? [],
      };
    } catch {
      return { available: false, provider: 'gemini', models: [] };
    }
  }
}
