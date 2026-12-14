import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../common/auth.guard';
import { DetailsQueryDto, SearchHospitalsDto } from './hospitals.dto';
import { HospitalsService } from './hospitals.service';

@Controller('api/v1/hospitals')
@UseGuards(AuthGuard)
export class HospitalsController {
  constructor(private readonly hospitals: HospitalsService) {}

  @Get('search')
  search(@Query() dto: SearchHospitalsDto) {
    return this.hospitals.search(dto);
  }

  @Get(':placeId')
  details(@Param('placeId') placeId: string, @Query() query: DetailsQueryDto) {
    return this.hospitals.details(placeId, query.lat, query.lng);
  }
}
