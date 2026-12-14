import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../common/auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser } from '../common/types';
import {
  DoctorPlacesDto,
  DoctorProfileDto,
  DoctorSearchDto,
  RecommendSpecialtyDto,
  ScheduleExceptionDto,
  ScheduleRuleDto,
  UpdateScheduleRuleDto,
} from './doctor.dto';
import { DoctorService } from './doctor.service';

@Controller('api/v1/doctor-intelligence')
@UseGuards(AuthGuard)
export class DoctorController {
  constructor(private readonly doctors: DoctorService) {}

  @Get('doctors')
  search(@Query() query: DoctorSearchDto) {
    return this.doctors.search(query);
  }

  @Get('doctors/:id')
  get(@Param('id') id: string) {
    return this.doctors.get(id);
  }

  @Get('places')
  places(@Query() query: DoctorPlacesDto) {
    return this.doctors.publicPlaces(query);
  }

  @Get('specialties')
  specialties() {
    return this.doctors.specialties();
  }

  @Get('doctors/:id/availability')
  availability(@Param('id') id: string) {
    return this.doctors.availability(id);
  }

  @Get('doctors/:id/locations')
  locations(@Param('id') id: string) {
    return this.doctors.locations(id);
  }

  @Post('recommend-specialty')
  recommend(@Body() dto: RecommendSpecialtyDto) {
    return this.doctors.recommendSpecialty(dto);
  }

  @Get('sources/status')
  sources() {
    return { items: this.doctors.sourceStatuses(0) };
  }

  @Get('doctor-provider/me')
  providerMe(@CurrentUser() user: AuthenticatedUser) {
    return this.doctors.providerProfile(user);
  }

  @Post('doctor-provider/apply')
  providerApply(@CurrentUser() user: AuthenticatedUser, @Body() dto: DoctorProfileDto) {
    return this.doctors.upsertDoctorProfile(user, dto);
  }

  @Patch('doctor-provider/me')
  providerUpdate(@CurrentUser() user: AuthenticatedUser, @Body() dto: DoctorProfileDto) {
    return this.doctors.upsertDoctorProfile(user, dto);
  }

  @Get('doctor-provider/me/schedules')
  providerSchedules(@CurrentUser() user: AuthenticatedUser) {
    return this.doctors.providerSchedules(user);
  }

  @Post('doctor-provider/me/schedules')
  addSchedule(@CurrentUser() user: AuthenticatedUser, @Body() dto: ScheduleRuleDto) {
    return this.doctors.addScheduleRule(user, dto);
  }

  @Patch('doctor-provider/me/schedules/:id')
  updateSchedule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateScheduleRuleDto,
  ) {
    return this.doctors.updateScheduleRule(user, id, dto);
  }

  @Delete('doctor-provider/me/schedules/:id')
  deleteSchedule(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.doctors.deleteScheduleRule(user, id);
  }

  @Post('doctor-provider/me/exceptions')
  addException(@CurrentUser() user: AuthenticatedUser, @Body() dto: ScheduleExceptionDto) {
    return this.doctors.addScheduleException(user, dto);
  }

  @Delete('doctor-provider/me/exceptions/:id')
  deleteException(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.doctors.deleteScheduleException(user, id);
  }

  @Post('doctor/profile')
  submitProfile(@CurrentUser() user: AuthenticatedUser, @Body() dto: DoctorProfileDto) {
    return this.doctors.upsertDoctorProfile(user, dto);
  }

  @Patch('doctor/profile')
  updateProfile(@CurrentUser() user: AuthenticatedUser, @Body() dto: DoctorProfileDto) {
    return this.doctors.upsertDoctorProfile(user, dto);
  }

  @Get('doctor/appointments')
  doctorAppointments(@CurrentUser() user: AuthenticatedUser) {
    return this.doctors.doctorAppointments(user);
  }
}
