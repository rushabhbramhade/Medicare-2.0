import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { SupabaseModule } from './common/supabase.module';
import { HealthModule } from './health/health.module';
import { ProfileModule } from './profile/profile.module';
import { HospitalsModule } from './hospitals/hospitals.module';
import { VaultModule } from './vault/vault.module';
import { IcareModule } from './icare/icare.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    SupabaseModule,
    HealthModule,
    ProfileModule,
    HospitalsModule,
    VaultModule,
    IcareModule,
  ],
})
export class AppModule {}
