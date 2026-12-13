import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IcareAttachmentDto, IcareChatDto } from './icare.dto';
import { SymptomIntakeDto } from './symptom.dto';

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

  async chatWithAttachments(file: Express.Multer.File, dto: IcareAttachmentDto) {
    if (!dto.consent) {
      throw new BadRequestException(
        'Explicit consent is required before an attachment is sent to the AI provider.',
      );
    }
    if (!this.baseUrl || !this.internalToken) {
      throw new ServiceUnavailableException('iCare AI is not configured.');
    }

    const form = new FormData();
    const bytes = new Uint8Array(file.buffer);
    form.append(
      'file',
      new Blob([bytes], { type: file.mimetype || 'application/octet-stream' }),
      file.originalname,
    );
    form.append('message', dto.message);
    form.append('language', dto.language ?? 'en');
    form.append('history', JSON.stringify(dto.history ?? []));
    form.append('consent', 'true');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90_000);
    try {
      const res = await fetch(`${this.baseUrl}/icare/chat-with-attachments`, {
        method: 'POST',
        headers: { 'x-internal-token': this.internalToken },
        body: form,
        signal: controller.signal,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message =
          data?.error?.message ||
          (typeof data?.detail === 'string' ? data.detail : undefined) ||
          'iCare AI could not process this attachment. Please try again.';
        const code = data?.error?.code;
        const status =
          res.status === 413 ? 413 : res.status === 422 ? 422 : res.status === 503 ? 503 : 502;
        throw new HttpException({ message, code }, status);
      }
      return data;
    } catch (err) {
      if (err instanceof HttpException) throw err;
      this.logger.warn(`iCare attachment request failed: ${(err as Error).message}`);
      throw new ServiceUnavailableException('iCare AI is temporarily unavailable. Please try again.');
    } finally {
      clearTimeout(timer);
    }
  }

  async symptomIntake(dto: SymptomIntakeDto) {
    if (!this.baseUrl || !this.internalToken) {
      throw new ServiceUnavailableException('iCare AI is not configured.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const res = await fetch(`${this.baseUrl}/icare/symptom-intake`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-token': this.internalToken,
        },
        body: JSON.stringify({
          message: dto.message,
          language: dto.language ?? 'en',
          history: dto.history ?? [],
          askedQuestions: dto.askedQuestions ?? [],
        }),
        signal: controller.signal,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message =
          data?.error?.message ||
          (typeof data?.detail === 'string' ? data.detail : undefined) ||
          'The symptom check could not be completed.';
        const status = res.status === 422 ? 422 : res.status === 503 ? 503 : 502;
        throw new HttpException({ message }, status);
      }
      return data;
    } catch (err) {
      if (err instanceof HttpException) throw err;
      this.logger.warn(`Symptom intake request failed: ${(err as Error).message}`);
      throw new ServiceUnavailableException(
        'The symptom check is temporarily unavailable. Please try again.',
      );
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
