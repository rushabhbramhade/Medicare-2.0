import { Controller, Get, UseGuards } from '@nestjs/common';
import { AdminGuard } from '../common/admin.guard';
import { AuthGuard } from '../common/auth.guard';
import { EmergencyService } from './emergency.service';

@Controller('api/v1/admin/emergency')
@UseGuards(AuthGuard, AdminGuard)
export class EmergencyAdminController {
  constructor(private readonly emergency: EmergencyService) {}

  @Get('provider-status')
  providerStatus() {
    return this.emergency.providerStatus();
  }
}
