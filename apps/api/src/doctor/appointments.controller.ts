import { Body, Controller, Get, Headers, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../common/auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser } from '../common/types';
import {
  AppointmentDecisionDto,
  CancelAppointmentDto,
  CreateAppointmentDto,
} from './doctor.dto';
import { DoctorService } from './doctor.service';

@Controller('api/v1/appointments')
@UseGuards(AuthGuard)
export class AppointmentsController {
  constructor(private readonly doctors: DoctorService) {}

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAppointmentDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.doctors.createAppointment(user, dto, idempotencyKey);
  }

  @Get('me')
  mine(@CurrentUser() user: AuthenticatedUser) {
    return this.doctors.myAppointments(user);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.doctors.getAppointment(user, id);
  }

  @Patch(':id/decision')
  decide(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AppointmentDecisionDto,
  ) {
    return this.doctors.decideAppointment(user, id, dto);
  }

  @Patch(':id/cancel')
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CancelAppointmentDto,
  ) {
    return this.doctors.cancelAppointment(user, id, dto);
  }
}
