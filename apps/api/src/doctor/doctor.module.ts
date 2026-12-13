import { Module } from '@nestjs/common';
import { AppointmentsController } from './appointments.controller';
import { DoctorAdminController } from './doctor-admin.controller';
import { DoctorController } from './doctor.controller';
import { DoctorService } from './doctor.service';
import { HprAdapter } from './sources/hpr.adapter';
import { NmrAdapter } from './sources/nmr.adapter';
import { UhiAdapter } from './sources/uhi.adapter';

@Module({
  controllers: [DoctorController, AppointmentsController, DoctorAdminController],
  providers: [DoctorService, HprAdapter, UhiAdapter, NmrAdapter],
})
export class DoctorModule {}
