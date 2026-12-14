import { Body, Controller, Get, Headers, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../common/auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser } from '../common/types';
import {
  CancelEmergencyEventDto,
  CreateEmergencyEventDto,
  EmergencyProfileDto,
  GeocodeLocationDto,
} from './emergency.dto';
import { EmergencyService } from './emergency.service';

@Controller('api/v1/emergency')
@UseGuards(AuthGuard)
export class EmergencyController {
  constructor(private readonly emergency: EmergencyService) {}

  @Get('profile')
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.emergency.getProfile(user);
  }

  @Put('profile')
  saveProfile(@CurrentUser() user: AuthenticatedUser, @Body() dto: EmergencyProfileDto) {
    return this.emergency.saveProfile(user, dto);
  }

  @Post('geocode')
  geocode(@Body() dto: GeocodeLocationDto) {
    return this.emergency.geocodeLocation(dto.query);
  }

  @Get('sms-status')
  smsStatus() {
    return this.emergency.getSmsStatus();
  }

  @Post('events')
  createEvent(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateEmergencyEventDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.emergency.createEvent(user, dto, idempotencyKey);
  }

  @Post('events/:id/retry-sms')
  retrySms(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.emergency.retrySms(user, id);
  }

  @Get('events')
  listEvents(@CurrentUser() user: AuthenticatedUser) {
    return this.emergency.listEvents(user);
  }

  @Get('events/:id')
  getEvent(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.emergency.getEvent(user, id);
  }

  @Get('incidents/:id')
  getIncident(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.emergency.getIncident(user, id);
  }

  @Post('events/:id/cancel')
  cancelEvent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CancelEmergencyEventDto,
  ) {
    return this.emergency.cancelEvent(user, id, dto);
  }

  @Get('events/:id/hospitals')
  hospitals(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.emergency.getHospitals(user, id);
  }

  @Get('ambulances')
  ambulances(@CurrentUser() user: AuthenticatedUser, @Query('eventId') eventId?: string) {
    return this.emergency.getAmbulances(user, eventId);
  }

  @Post('events/:id/share-token')
  shareToken(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.emergency.issueShareToken(user, id);
  }
}
