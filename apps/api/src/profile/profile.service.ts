import { Injectable, Logger } from '@nestjs/common';
import { RolesService } from '../common/roles.service';
import { SupabaseService } from '../common/supabase.service';
import { AuthenticatedUser } from '../common/types';
import { UpdateProfileDto } from './profile.dto';

export interface ProfileView {
  id: string;
  email: string | null;
  fullName: string;
  phone: string;
  city: string;
  preferredLanguage: 'en' | 'hi' | 'mr';
  avatarUrl: string;
  createdAt: string | null;
  updatedAt: string | null;
  source: 'database' | 'metadata';
  roles: { isAdmin: boolean; isDoctor: boolean };
}

const LANGS = new Set(['en', 'hi', 'mr']);

@Injectable()
export class ProfileService {
  private readonly logger = new Logger(ProfileService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly roles: RolesService,
  ) {}

  async get(user: AuthenticatedUser): Promise<ProfileView> {
    const { data, error } = await this.supabase.admin
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (!error && data) {
      return {
        id: user.id,
        email: user.email,
        fullName: data.full_name ?? '',
        phone: data.phone ?? '',
        city: data.city ?? '',
        preferredLanguage: this.normalizeLanguage(data.preferred_language),
        avatarUrl: data.avatar_url ?? '',
        createdAt: data.created_at ?? null,
        updatedAt: data.updated_at ?? null,
        source: 'database',
        roles: this.roleView(user),
      };
    }

    if (error) {
      this.logger.debug(`profiles table unavailable, using auth metadata: ${error.message}`);
    }
    return this.fromMetadata(user);
  }

  async update(user: AuthenticatedUser, dto: UpdateProfileDto): Promise<ProfileView> {
    const patch: Record<string, unknown> = {};
    if (dto.fullName !== undefined) patch.full_name = dto.fullName.trim();
    if (dto.phone !== undefined) patch.phone = dto.phone.trim();
    if (dto.city !== undefined) patch.city = dto.city.trim();
    if (dto.preferredLanguage !== undefined) patch.preferred_language = dto.preferredLanguage;
    if (dto.avatarUrl !== undefined) patch.avatar_url = dto.avatarUrl.trim();

    const mergedMetadata = { ...user.userMetadata, ...patch };
    const { error: metaError } = await this.supabase.admin.auth.admin.updateUserById(user.id, {
      user_metadata: mergedMetadata,
    });
    if (metaError) {
      this.logger.error(`Failed to update user metadata: ${metaError.message}`);
    }

    const { error: tableError } = await this.supabase.admin
      .from('profiles')
      .upsert({ id: user.id, ...patch, updated_at: new Date().toISOString() }, { onConflict: 'id' });

    if (metaError && tableError) {
      throw new Error('Unable to save profile changes.');
    }

    return this.get({ ...user, userMetadata: mergedMetadata });
  }

  private fromMetadata(user: AuthenticatedUser): ProfileView {
    const meta = user.userMetadata ?? {};
    return {
      id: user.id,
      email: user.email,
      fullName: this.str(meta.full_name),
      phone: this.str(meta.phone),
      city: this.str(meta.city),
      preferredLanguage: this.normalizeLanguage(meta.preferred_language),
      avatarUrl: this.str(meta.avatar_url),
      createdAt: this.str(meta.created_at) || null,
      updatedAt: this.str(meta.updated_at) || null,
      source: 'metadata',
      roles: this.roleView(user),
    };
  }

  private roleView(user: AuthenticatedUser) {
    return { isAdmin: this.roles.isAdmin(user), isDoctor: this.roles.isDoctor(user) };
  }

  private str(value: unknown): string {
    return typeof value === 'string' ? value : '';
  }

  private normalizeLanguage(value: unknown): 'en' | 'hi' | 'mr' {
    return typeof value === 'string' && LANGS.has(value) ? (value as 'en' | 'hi' | 'mr') : 'en';
  }
}
