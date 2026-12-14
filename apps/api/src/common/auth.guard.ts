import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { SupabaseService } from './supabase.service';
import { AuthenticatedUser } from './types';

/**
 * Verifies the Supabase-issued bearer token and attaches the identity to the
 * request. Ownership is always derived from this verified identity, never from
 * client-supplied ids.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly supabase: SupabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const header = request.headers.authorization;

    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing bearer token.');
    }

    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      throw new UnauthorizedException('Missing bearer token.');
    }

    const user = await this.supabase.verifyToken(token);
    if (!user) {
      throw new UnauthorizedException('Invalid or expired session.');
    }

    request.user = {
      id: user.id,
      email: user.email ?? null,
      phone: user.phone ?? null,
      userMetadata: (user.user_metadata ?? {}) as Record<string, unknown>,
      appMetadata: (user.app_metadata ?? {}) as Record<string, unknown>,
    };
    return true;
  }
}
