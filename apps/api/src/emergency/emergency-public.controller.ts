import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { EmergencyService } from './emergency.service';

@Controller('api/v1/emergency/share')
export class EmergencyPublicController {
  constructor(private readonly emergency: EmergencyService) {}

  @Get(':token')
  @Header('Cache-Control', 'no-store')
  getShared(@Param('token') token: string, @Query('refresh') refresh?: string) {
    return this.emergency.getSharedEvent(token, refresh !== '1');
  }
}
