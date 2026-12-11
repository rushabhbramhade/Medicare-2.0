import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient, User } from '@supabase/supabase-js';

@Injectable()
export class SupabaseService implements OnModuleInit {
  private readonly logger = new Logger(SupabaseService.name);
  readonly admin: SupabaseClient;

  constructor(private readonly config: ConfigService) {
    const url = this.config.get<string>('SUPABASE_URL');
    const key =
      this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY') ||
      this.config.get<string>('SUPABASE_SECRET_KEY');

    if (!url || !key) {
      this.logger.error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing.');
    }

    this.admin = createClient(url ?? '', key ?? '', {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }

  onModuleInit(): void {
    this.logger.log('Supabase admin client initialised.');
  }

  get bucket(): string {
    return this.config.get<string>('SUPABASE_STORAGE_BUCKET') || 'medical-records-private';
  }

  /** Verify a Supabase access token against the Auth server and return the user. */
  async verifyToken(token: string): Promise<User | null> {
    const { data, error } = await this.admin.auth.getUser(token);
    if (error || !data?.user) {
      return null;
    }
    return data.user;
  }
}
