import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '../common/supabase.service';

type CheckState = 'ok' | 'degraded' | 'down';

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly config: ConfigService,
  ) {}

  liveness() {
    return {
      status: 'ok',
      service: 'medicare-api',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
    };
  }

  async readiness() {
    const [storage, ai] = await Promise.all([this.checkStorage(), this.checkAi()]);
    const checks = { supabase: storage.supabase, storage: storage.storage, ai };
    const status: CheckState = Object.values(checks).every((c) => c === 'ok') ? 'ok' : 'degraded';
    return { status, checks, timestamp: new Date().toISOString() };
  }

  private async checkStorage(): Promise<{ supabase: CheckState; storage: CheckState; detail?: string }> {
    try {
      const { data, error } = await this.supabase.admin.storage.getBucket(this.supabase.bucket);
      if (error) {
        return { supabase: 'ok', storage: 'down', detail: error.message };
      }
      return { supabase: 'ok', storage: data ? 'ok' : 'down' };
    } catch (err) {
      return { supabase: 'down', storage: 'down', detail: (err as Error).message };
    }
  }

  private async checkAi(): Promise<CheckState> {
    const base = this.config.get<string>('AI_SERVICE_URL');
    if (!base) {
      return 'down';
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(`${base.replace(/\/$/, '')}/health`, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) {
        return 'down';
      }
      const body = (await res.json()) as { configured?: boolean };
      return body.configured ? 'ok' : 'degraded';
    } catch (err) {
      this.logger.warn(`AI readiness check failed: ${(err as Error).message}`);
      return 'down';
    }
  }
}
