import { Body, Controller, Headers, HttpCode, Post } from '@nestjs/common';
import { EmergencyService } from './emergency.service';

@Controller('api/v1/webhooks/twilio')
export class TwilioWebhookController {
  constructor(private readonly emergency: EmergencyService) {}

  @Post('message-status')
  @HttpCode(200)
  messageStatus(
    @Headers('x-twilio-signature') signature: string | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    return this.emergency.handleTwilioStatusCallback(signature, body);
  }
}
