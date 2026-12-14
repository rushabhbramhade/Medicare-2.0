import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CommonModule } from './common/common.module';
import { SupabaseModule } from './common/supabase.module';
import { HealthModule } from './health/health.module';
import { ProfileModule } from './profile/profile.module';
import { HospitalsModule } from './hospitals/hospitals.module';
import { VaultModule } from './vault/vault.module';
import { IcareModule } from './icare/icare.module';
import { EmergencyModule } from './emergency/emergency.module';
import { MedicineModule } from './medicine/medicine.module';
import { DoctorModule } from './doctor/doctor.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    SupabaseModule,
    CommonModule,
    HealthModule,
    ProfileModule,
    HospitalsModule,
    VaultModule,
    IcareModule,
    EmergencyModule,
    MedicineModule,
    DoctorModule,
  ],
})
export class AppModule {}
