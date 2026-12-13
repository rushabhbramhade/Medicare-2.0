import { Controller, Get, Param } from '@nestjs/common';
import { EmergencyService } from './emergency.service';

@Controller('api/v1/emergency/share')
export class EmergencyPublicController {
  constructor(private readonly emergency: EmergencyService) {}

  @Get(':token')
  getShared(@Param('token') token: string) {
    return this.emergency.getSharedEvent(token);
  }
}
