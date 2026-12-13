import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthenticatedUser } from './types';

@Injectable()
export class RolesService {
  constructor(private readonly config: ConfigService) {}

  private emails(key: string): string[] {
    return (this.config.get<string>(key) || '')
      .split(',')
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean);
  }

  isAdmin(user: AuthenticatedUser): boolean {
    const role = user.appMetadata?.role;
    return role === 'admin' || (!!user.email && this.emails('ADMIN_EMAILS').includes(user.email.toLowerCase()));
  }

  isDoctor(user: AuthenticatedUser): boolean {
    const role = user.appMetadata?.role;
    return (
      role === 'doctor' ||
      (!!user.email && this.emails('DOCTOR_EMAILS').includes(user.email.toLowerCase()))
    );
  }
}
