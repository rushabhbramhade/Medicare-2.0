import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HospitalResult, ProviderUnavailable } from '../types';

const ENDPOINT = 'https://places.googleapis.com/v1/places:searchNearby';
const DETAILS = 'https://places.googleapis.com/v1/places';
const FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.rating',
  'places.currentOpeningHours.openNow',
  'places.types',
  'places.internationalPhoneNumber',
  'places.websiteUri',
  'places.businessStatus',
].join(',');

/**
 * Google Places API (New). Only used when a server key is configured and the
 * Places API is enabled for the project; otherwise the service falls back to
 * OpenStreetMap. Never reports bed availability or clinical capacity.
 */
@Injectable()
export class GooglePlacesProvider {
  private readonly logger = new Logger(GooglePlacesProvider.name);

  constructor(private readonly config: ConfigService) {}

  get configured(): boolean {
    return Boolean(this.config.get<string>('GOOGLE_MAPS_SERVER_API_KEY'));
  }

  async searchNearby(lat: number, lng: number, radius: number, limit: number): Promise<HospitalResult[]> {
    if (!this.configured) {
      throw new ProviderUnavailable('Google Places is not configured.');
    }
    const key = this.config.get<string>('GOOGLE_MAPS_SERVER_API_KEY')!;
    const body = {
      includedTypes: ['hospital'],
      maxResultCount: Math.min(limit, 20),
      rankPreference: 'DISTANCE',
      locationRestriction: {
        circle: { center: { latitude: lat, longitude: lng }, radius },
      },
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': key,
          'X-Goog-FieldMask': FIELD_MASK,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text();
        this.logger.warn(`Google Places ${res.status}: ${text.slice(0, 200)}`);
        throw new ProviderUnavailable('Google Places request failed.');
      }
      const data = (await res.json()) as { places?: any[] };
      return (data.places ?? []).map((place) => this.normalize(place, lat, lng));
    } catch (err) {
      if (err instanceof ProviderUnavailable) throw err;
      throw new ProviderUnavailable((err as Error).message);
    } finally {
      clearTimeout(timer);
    }
  }

  async details(placeId: string): Promise<HospitalResult | null> {
    if (!this.configured) {
      throw new ProviderUnavailable('Google Places is not configured.');
    }
    const key = this.config.get<string>('GOOGLE_MAPS_SERVER_API_KEY')!;
    const res = await fetch(`${DETAILS}/${encodeURIComponent(placeId)}`, {
      headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': FIELD_MASK },
    });
    if (!res.ok) {
      throw new ProviderUnavailable(`Google Places details failed (${res.status}).`);
    }
    const place = (await res.json()) as any;
    return this.normalize(place, place?.location?.latitude ?? 0, place?.location?.longitude ?? 0);
  }

  private normalize(place: any, originLat: number, originLng: number): HospitalResult {
    const lat = place?.location?.latitude ?? 0;
    const lng = place?.location?.longitude ?? 0;
    return {
      id: `google:${place.id}`,
      name: place?.displayName?.text ?? 'Hospital',
      address: place?.formattedAddress ?? '',
      lat,
      lng,
      rating: typeof place.rating === 'number' ? place.rating : undefined,
      openNow: place?.currentOpeningHours?.openNow,
      phone: place?.internationalPhoneNumber,
      website: place?.websiteUri,
      types: Array.isArray(place?.types) ? place.types : [],
      distanceMeters: Math.round(haversine(originLat, originLng, lat, lng)),
      source: 'google',
    };
  }
}

export function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
