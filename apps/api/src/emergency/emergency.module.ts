import { Module } from '@nestjs/common';
import { AmbulanceAdminController } from './ambulance-admin.controller';
import { EmergencyController } from './emergency.controller';
import { EmergencyPublicController } from './emergency-public.controller';
import { EmergencyService } from './emergency.service';
import { NotificationsController } from './notifications.controller';

@Module({
  controllers: [
    EmergencyController,
    EmergencyPublicController,
    NotificationsController,
    AmbulanceAdminController,
  ],
  providers: [EmergencyService],
})
export class EmergencyModule {}
