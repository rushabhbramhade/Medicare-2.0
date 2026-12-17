import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { dedupeHospitals } from './hospital-utils';
import { SearchHospitalsDto } from './hospitals.dto';
import { GooglePlacesProvider, haversine } from './providers/google-places.provider';
import { OsmProvider } from './providers/osm.provider';
import { GeoPoint, HospitalResult, SearchOutcome } from './types';

const NOTICE =
  'Hospital information comes from Google Places or OpenStreetMap. Phone, website, opening hours and services ' +
  'are shown only when the provider supplies them; a missing field does not mean the hospital lacks that service. ' +
  'This is not verified bed availability, staffing or emergency capacity. Call the hospital before travelling for emergency care.';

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
        results = dto.location?.trim()
          ? await this.google.searchByText(dto.location.trim(), center.lat, center.lng, radius, limit)
          : await this.google.searchNearby(center.lat, center.lng, radius, limit);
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

    if (source === 'openstreetmap' && center.osmId && this.isHealthcarePlace(center)) {
      try {
        const exact = await this.osm.details(center.osmType ?? 'node', center.osmId, center.lat, center.lng);
        if (exact && !results.some((item) => item.id === exact.id)) {
          results.unshift(exact);
        }
      } catch (err) {
        this.logger.warn(`Could not resolve the searched hospital directly: ${(err as Error).message}`);
      }
    }

    results.sort((a, b) => (a.distanceMeters ?? Number.MAX_SAFE_INTEGER) - (b.distanceMeters ?? Number.MAX_SAFE_INTEGER));
    results = dedupeHospitals(results);

    return {
      results: results.slice(0, limit),
      center,
      source,
      count: results.length,
      degraded,
      notice: NOTICE,
      retrievedAt: new Date().toISOString(),
    };
  }

  async details(placeId: string, lat?: number, lng?: number): Promise<HospitalResult> {
    try {
      let result: HospitalResult | null = null;
      if (placeId.startsWith('google:')) {
        result = await this.google.details(placeId.slice('google:'.length));
      } else if (placeId.startsWith('osm:')) {
        const [, type, id] = placeId.split(':');
        result = await this.osm.details(type, id, lat, lng);
      }
      if (result) {
        if (typeof lat === 'number' && typeof lng === 'number') {
          result.distanceMeters = Math.round(haversine(lat, lng, result.lat, result.lng));
        }
        return result;
      }
    } catch (err) {
      this.logger.warn(`Hospital details lookup failed: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Hospital details are temporarily unavailable.');
    }
    throw new NotFoundException('Hospital not found.');
  }

  private isHealthcarePlace(place: GeoPoint): boolean {
    if (place.category === 'amenity') {
      return ['hospital', 'clinic', 'doctors', 'health_centre'].includes(place.type ?? '');
    }
    if (place.category === 'healthcare') {
      return ['hospital', 'clinic', 'doctor', 'health_centre'].includes(place.type ?? '');
    }
    return false;
  }

  private async resolveCenter(dto: SearchHospitalsDto): Promise<GeoPoint> {
    if (typeof dto.lat === 'number' && typeof dto.lng === 'number') {
      return { lat: dto.lat, lng: dto.lng, label: dto.location };
    }
    if (dto.location && dto.location.trim()) {
      const location = dto.location.trim();
      const center = await this.osm.geocode(location);
      if (!center) {
        throw new BadRequestException(`We could not find a location for "${location}". Try a city, area or PIN code.`);
      }
      return center;
    }
    throw new BadRequestException('Provide a location or latitude/longitude.');
  }
}
