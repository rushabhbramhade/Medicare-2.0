import { Module } from '@nestjs/common';
import { AuthGuard } from '../common/auth.guard';
import { HospitalsController } from './hospitals.controller';
import { HospitalsService } from './hospitals.service';
import { GooglePlacesProvider } from './providers/google-places.provider';
import { OsmProvider } from './providers/osm.provider';

@Module({
  controllers: [HospitalsController],
  providers: [HospitalsService, GooglePlacesProvider, OsmProvider, AuthGuard],
})
export class HospitalsModule {}
