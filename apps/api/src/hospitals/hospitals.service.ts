import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { SearchHospitalsDto } from './hospitals.dto';
import { GooglePlacesProvider } from './providers/google-places.provider';
import { OsmProvider } from './providers/osm.provider';
import { GeoPoint, HospitalResult, SearchOutcome } from './types';

const NOTICE =
  'Hospital information is based on available map/place data (Google Places or OpenStreetMap). ' +
  'It is not verified bed availability, staffing or emergency capacity. Confirm services directly with the hospital.';

@Injectable()
export class HospitalsService {
  private readonly logger = new Logger(HospitalsService.name);

  constructor(
    private readonly google: GooglePlacesProvider,
    private readonly osm: OsmProvider,
  ) {}

  async search(dto: SearchHospitalsDto): Promise<SearchOutcome> {
    const radius = dto.radius ?? 5000;
    const limit = dto.limit ?? 20;

    const center = await this.resolveCenter(dto);
    let results: HospitalResult[] = [];
    let source: 'google' | 'openstreetmap' = 'openstreetmap';
    let degraded = false;

    if (this.google.configured) {
      try {
        results = await this.google.searchNearby(center.lat, center.lng, radius, limit);
        source = 'google';
      } catch (err) {
        degraded = true;
        this.logger.warn(`Google Places unavailable, using OpenStreetMap: ${(err as Error).message}`);
      }
    } else {
      degraded = true;
    }

    if (results.length === 0) {
      try {
        results = await this.osm.searchNearby(center.lat, center.lng, radius, limit);
        source = 'openstreetmap';
      } catch (err) {
        this.logger.warn(`OpenStreetMap unavailable: ${(err as Error).message}`);
        if (results.length === 0) {
          throw new ServiceUnavailableException(
            'Hospital search is temporarily unavailable. Please try again in a moment.',
          );
        }
      }
    }

    results.sort((a, b) => (a.distanceMeters ?? Number.MAX_SAFE_INTEGER) - (b.distanceMeters ?? Number.MAX_SAFE_INTEGER));

    return {
      results: results.slice(0, limit),
      center,
      source,
      count: results.length,
      degraded,
      notice: NOTICE,
    };
  }

  async details(placeId: string): Promise<HospitalResult> {
    try {
      if (placeId.startsWith('google:')) {
        const result = await this.google.details(placeId.slice('google:'.length));
        if (result) return result;
      } else if (placeId.startsWith('osm:')) {
        const [, type, id] = placeId.split(':');
        const result = await this.osm.details(type, id);
        if (result) return result;
      }
    } catch (err) {
      this.logger.warn(`Hospital details lookup failed: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Hospital details are temporarily unavailable.');
    }
    throw new NotFoundException('Hospital not found.');
  }

  private async resolveCenter(dto: SearchHospitalsDto): Promise<GeoPoint> {
    if (typeof dto.lat === 'number' && typeof dto.lng === 'number') {
      return { lat: dto.lat, lng: dto.lng, label: dto.location };
    }
    if (dto.location && dto.location.trim()) {
      return this.osm.geocode(dto.location.trim());
    }
    throw new BadRequestException('Provide a location or latitude/longitude.');
  }
}
