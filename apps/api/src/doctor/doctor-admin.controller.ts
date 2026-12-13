import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AdminGuard } from '../common/admin.guard';
import { AuthGuard } from '../common/auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser } from '../common/types';
import { AddAvailabilityDto, DoctorStatusDto, VerifyDoctorDto } from './doctor.dto';
import { DoctorService } from './doctor.service';

@Controller('api/v1/admin')
@UseGuards(AuthGuard, AdminGuard)
export class DoctorAdminController {
  constructor(private readonly doctors: DoctorService) {}

  @Get('doctors')
  list() {
    return this.doctors.adminDoctors();
  }

  @Get('verification-queue')
  queue() {
    return this.doctors.verificationQueue();
  }

  @Post('doctors/:id/verification')
  verify(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: VerifyDoctorDto,
  ) {
    return this.doctors.verifyDoctor(user, id, dto);
  }

  @Patch('doctors/:id/status')
  status(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: DoctorStatusDto,
  ) {
    return this.doctors.setDoctorStatus(user, id, dto);
  }

  @Post('doctors/:id/availability')
  availability(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AddAvailabilityDto,
  ) {
    return this.doctors.addAvailability(user, id, dto);
  }

  @Get('audit-logs')
  audit() {
    return this.doctors.auditLog();
  }
}
