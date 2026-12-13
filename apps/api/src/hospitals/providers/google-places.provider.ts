import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { safeWebsite } from '../hospital-utils';
import { HospitalResult, ProviderUnavailable } from '../types';

const ENDPOINT = 'https://places.googleapis.com/v1/places:searchNearby';
const TEXT_ENDPOINT = 'https://places.googleapis.com/v1/places:searchText';
const DETAILS = 'https://places.googleapis.com/v1/places';
const FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.rating',
  'places.userRatingCount',
  'places.currentOpeningHours.openNow',
  'places.currentOpeningHours.weekdayDescriptions',
  'places.regularOpeningHours.openNow',
  'places.regularOpeningHours.weekdayDescriptions',
  'places.types',
  'places.internationalPhoneNumber',
  'places.websiteUri',
  'places.businessStatus',
].join(',');
const DETAILS_FIELD_MASK = FIELD_MASK.split(',')
  .map((field) => field.replace(/^places\./, ''))
  .join(',');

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

  private get referer(): string | undefined {
    const value = this.config.get<string>('GOOGLE_MAPS_REFERER');
    return value && value.trim() ? value.trim() : undefined;
  }

  private requestHeaders(key: string): Record<string, string> {
    return {
      'X-Goog-Api-Key': key,
      ...(this.referer ? { Referer: this.referer } : {}),
    };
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
          'X-Goog-FieldMask': FIELD_MASK,
          ...this.requestHeaders(key),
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

  async searchByText(
    query: string,
    lat: number,
    lng: number,
    radius: number,
    limit: number,
  ): Promise<HospitalResult[]> {
    if (!this.configured) {
      throw new ProviderUnavailable('Google Places is not configured.');
    }
    const key = this.config.get<string>('GOOGLE_MAPS_SERVER_API_KEY')!;
    const trimmed = query.trim();
    const textQuery = /hospital|clinic|medical cent/i.test(trimmed) ? trimmed : `${trimmed} hospitals`;
    const body = {
      textQuery,
      includedType: 'hospital',
      maxResultCount: Math.min(limit, 20),
      languageCode: this.config.get<string>('GOOGLE_MAPS_LANGUAGE') || 'en',
      regionCode: this.config.get<string>('GOOGLE_MAPS_REGION') || 'IN',
      locationBias: {
        circle: { center: { latitude: lat, longitude: lng }, radius: Math.min(Math.max(radius, 500), 50000) },
      },
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(TEXT_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-FieldMask': FIELD_MASK,
          ...this.requestHeaders(key),
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text();
        this.logger.warn(`Google Places text search ${res.status}: ${text.slice(0, 200)}`);
        throw new ProviderUnavailable('Google Places request failed.');
      }
      const data = (await res.json()) as { places?: any[] };
      return (data.places ?? [])
        .map((place) => this.normalize(place, lat, lng))
        .filter((place) => (place.distanceMeters ?? Number.MAX_SAFE_INTEGER) <= radius);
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
      headers: { 'X-Goog-FieldMask': DETAILS_FIELD_MASK, ...this.requestHeaders(key) },
    });
    if (!res.ok) {
      const text = await res.text();
      this.logger.warn(`Google Places details ${res.status}: ${text.slice(0, 200)}`);
      throw new ProviderUnavailable(`Google Places details failed (${res.status}).`);
    }
    const place = (await res.json()) as any;
    return this.normalize(place, place?.location?.latitude ?? 0, place?.location?.longitude ?? 0);
  }

  private normalize(place: any, originLat: number, originLng: number): HospitalResult {
    const lat = place?.location?.latitude ?? 0;
    const lng = place?.location?.longitude ?? 0;
    const openNow =
      typeof place?.currentOpeningHours?.openNow === 'boolean'
        ? place.currentOpeningHours.openNow
        : typeof place?.regularOpeningHours?.openNow === 'boolean'
          ? place.regularOpeningHours.openNow
          : undefined;
    const hours = place?.currentOpeningHours?.weekdayDescriptions ?? place?.regularOpeningHours?.weekdayDescriptions;
    return {
      id: `google:${place.id}`,
      name: place?.displayName?.text ?? 'Hospital',
      address: place?.formattedAddress ?? '',
      lat,
      lng,
      rating: typeof place.rating === 'number' ? place.rating : undefined,
      ratingCount: typeof place?.userRatingCount === 'number' ? place.userRatingCount : undefined,
      openNow,
      openingHours: this.stringList(hours),
      phone: typeof place?.internationalPhoneNumber === 'string' ? place.internationalPhoneNumber : undefined,
      website: safeWebsite(place?.websiteUri),
      types: Array.isArray(place?.types) ? place.types : [],
      distanceMeters: Math.round(haversine(originLat, originLng, lat, lng)),
      source: 'google',
      businessStatus: typeof place?.businessStatus === 'string' ? place.businessStatus : undefined,
      retrievedAt: new Date().toISOString(),
    };
  }

  private stringList(value: unknown): string[] | undefined {
    if (!Array.isArray(value)) return undefined;
    const lines = value.filter((line): line is string => typeof line === 'string' && line.trim().length > 0);
    return lines.length ? lines : undefined;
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
