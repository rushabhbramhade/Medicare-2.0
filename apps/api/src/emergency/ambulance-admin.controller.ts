import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AdminGuard } from '../common/admin.guard';
import { AuthGuard } from '../common/auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser } from '../common/types';
import { AmbulanceDto, UpdateAmbulanceDto, VerifyAmbulanceDto } from './emergency.dto';
import { EmergencyService } from './emergency.service';

@Controller('api/v1/admin/ambulances')
@UseGuards(AuthGuard, AdminGuard)
export class AmbulanceAdminController {
  constructor(private readonly emergency: EmergencyService) {}

  @Get()
  list() {
    return this.emergency.listAmbulancesAdmin();
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: AmbulanceDto) {
    return this.emergency.createAmbulance(user, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateAmbulanceDto,
  ) {
    return this.emergency.updateAmbulance(user, id, dto);
  }

  @Post(':id/verify')
  verify(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: VerifyAmbulanceDto,
  ) {
    return this.emergency.verifyAmbulance(user, id, dto);
  }

  @Delete(':id')
  disable(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.emergency.disableAmbulance(user, id);
  }
}
