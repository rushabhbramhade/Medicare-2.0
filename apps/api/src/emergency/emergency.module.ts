import { Module } from '@nestjs/common';
import { AmbulanceAdminController } from './ambulance-admin.controller';
import { EmergencyAdminController } from './emergency-admin.controller';
import { EmergencyController } from './emergency.controller';
import { EmergencyPublicController } from './emergency-public.controller';
import { EmergencyService } from './emergency.service';
import { TwilioSmsProvider } from './twilio-sms.provider';
import { TwilioWebhookController } from './twilio-webhook.controller';

@Module({
  controllers: [
    EmergencyController,
    EmergencyPublicController,
    TwilioWebhookController,
    AmbulanceAdminController,
    EmergencyAdminController,
  ],
  providers: [EmergencyService, TwilioSmsProvider],
})
export class EmergencyModule {}
