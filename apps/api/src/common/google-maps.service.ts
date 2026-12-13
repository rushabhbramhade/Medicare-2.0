import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface GooglePlace {
  id: string;
  name: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  mapsUrl: string;
  types: string[];
  rating?: number;
  ratingCount?: number;
  website?: string | null;
  openNow?: boolean;
  openingHours?: string[];
}

export interface PlaceLookup {
  available: boolean;
  source: 'google_places';
  hospitals?: GooglePlace[];
  pharmacies?: GooglePlace[];
  message?: string;
}

@Injectable()
export class GoogleMapsService {
  private readonly logger = new Logger(GoogleMapsService.name);
  private readonly cache = new Map<string, { expires: number; value: PlaceLookup }>();
  private readonly textCache = new Map<string, { expires: number; value: GooglePlace[] }>();

  constructor(private readonly config: ConfigService) {}

  private get key(): string {
    return this.config.get<string>('GOOGLE_MAPS_SERVER_API_KEY') || '';
  }

  get configured(): boolean {
    return !!this.key;
  }

  mapsUrl(latitude: number, longitude: number): string {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`;
  }

  async reverseGeocode(latitude: number, longitude: number): Promise<string | null> {
    if (!this.key) return null;
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.searchParams.set('latlng', `${latitude},${longitude}`);
    url.searchParams.set('key', this.key);
    url.searchParams.set('language', this.config.get<string>('GOOGLE_MAPS_LANGUAGE') || 'en');
    url.searchParams.set('region', this.config.get<string>('GOOGLE_MAPS_REGION') || 'IN');
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(7000) });
      if (!response.ok) return null;
      const data = (await response.json()) as { results?: Array<{ formatted_address?: string }> };
      return data.results?.[0]?.formatted_address ?? null;
    } catch (error) {
      this.logger.warn(`Reverse geocoding unavailable: ${(error as Error).message}`);
      return null;
    }
  }

  nearbyHospitals(latitude: number, longitude: number, radiusMeters = 5000): Promise<PlaceLookup> {
    return this.nearby(latitude, longitude, radiusMeters, 'hospital', 'hospitals');
  }

  nearbyPharmacies(latitude: number, longitude: number, radiusMeters = 4000): Promise<PlaceLookup> {
    return this.nearby(latitude, longitude, radiusMeters, 'pharmacy', 'pharmacies');
  }

  async searchTextPlaces(
    query: string,
    includedType: 'doctor' | 'medical_clinic' | 'hospital',
    limit = 12,
  ): Promise<GooglePlace[]> {
    if (!this.key) return [];
    const textQuery = query.trim();
    if (!textQuery) return [];
    const cacheKey = `${includedType}:${textQuery.toLowerCase()}:${limit}`;
    const cached = this.textCache.get(cacheKey);
    if (cached && cached.expires > Date.now()) return cached.value;

    const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-FieldMask': [
          'places.id',
          'places.displayName',
          'places.formattedAddress',
          'places.location',
          'places.nationalPhoneNumber',
          'places.internationalPhoneNumber',
          'places.googleMapsUri',
          'places.websiteUri',
          'places.types',
          'places.rating',
          'places.userRatingCount',
          'places.regularOpeningHours.openNow',
          'places.regularOpeningHours.weekdayDescriptions',
        ].join(','),
        'X-Goog-Api-Key': this.key,
        ...(this.config.get<string>('GOOGLE_MAPS_REFERER')?.trim()
          ? { Referer: this.config.get<string>('GOOGLE_MAPS_REFERER')!.trim() }
          : {}),
      },
      body: JSON.stringify({
        textQuery,
        includedType,
        maxResultCount: Math.min(Math.max(limit, 1), 20),
        languageCode: this.config.get<string>('GOOGLE_MAPS_LANGUAGE') || 'en',
        regionCode: this.config.get<string>('GOOGLE_MAPS_REGION') || 'IN',
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      this.logger.warn(`Google Places text search ${response.status}`);
      return [];
    }
    const data = (await response.json()) as { places?: any[] };
    const places = (data.places ?? []).map((place, index) => ({
      id: place.id || `${includedType}-${index}`,
      name: place.displayName?.text || 'Unnamed place',
      address: place.formattedAddress || '',
      latitude: place.location?.latitude ?? null,
      longitude: place.location?.longitude ?? null,
      phone: place.internationalPhoneNumber || place.nationalPhoneNumber || null,
      mapsUrl:
        place.googleMapsUri ||
        (place.location?.latitude != null && place.location?.longitude != null
          ? this.mapsUrl(place.location.latitude, place.location.longitude)
          : ''),
      types: place.types ?? [],
      rating: typeof place.rating === 'number' ? place.rating : undefined,
      ratingCount: typeof place.userRatingCount === 'number' ? place.userRatingCount : undefined,
      website: typeof place.websiteUri === 'string' ? place.websiteUri : null,
      openNow: typeof place.regularOpeningHours?.openNow === 'boolean' ? place.regularOpeningHours.openNow : undefined,
      openingHours: Array.isArray(place.regularOpeningHours?.weekdayDescriptions)
        ? place.regularOpeningHours.weekdayDescriptions.filter((line: unknown) => typeof line === 'string')
        : undefined,
    }));
    this.textCache.set(cacheKey, { expires: Date.now() + 10 * 60_000, value: places });
    return places;
  }

  private async nearby(
    latitude: number,
    longitude: number,
    radiusMeters: number,
    includedType: 'hospital' | 'pharmacy',
    field: 'hospitals' | 'pharmacies',
  ): Promise<PlaceLookup> {
    if (!this.key) {
      return {
        available: false,
        source: 'google_places',
        [field]: [],
        message: 'Google Maps is not configured. Use the Google Maps link or call emergency services.',
      } as PlaceLookup;
    }
    const cacheKey = `${includedType}:${latitude.toFixed(3)}:${longitude.toFixed(3)}:${radiusMeters}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expires > Date.now()) return cached.value;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-FieldMask':
            'places.id,places.displayName,places.formattedAddress,places.location,places.nationalPhoneNumber,places.internationalPhoneNumber,places.googleMapsUri,places.types',
          'X-Goog-Api-Key': this.key,
          ...(this.config.get<string>('GOOGLE_MAPS_REFERER')?.trim()
            ? { Referer: this.config.get<string>('GOOGLE_MAPS_REFERER')!.trim() }
            : {}),
        },
        body: JSON.stringify({
          includedTypes: [includedType],
          maxResultCount: 12,
          languageCode: this.config.get<string>('GOOGLE_MAPS_LANGUAGE') || 'en',
          regionCode: this.config.get<string>('GOOGLE_MAPS_REGION') || 'IN',
          locationRestriction: {
            circle: {
              center: { latitude, longitude },
              radius: Math.min(Math.max(radiusMeters, 200), 20000),
            },
          },
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const message =
          response.status === 403
            ? 'Google Maps rejected the server key. Hospital lookup is unavailable; use the Google Maps link or call emergency services.'
            : 'Nearby places could not be loaded right now. Use the Google Maps link or call emergency services.';
        const value: PlaceLookup = { available: false, source: 'google_places', [field]: [], message } as PlaceLookup;
        this.cache.set(cacheKey, { expires: Date.now() + 60_000, value });
        return value;
      }

      const data = (await response.json()) as {
        places?: Array<{
          id?: string;
          displayName?: { text?: string };
          formattedAddress?: string;
          location?: { latitude?: number; longitude?: number };
          nationalPhoneNumber?: string;
          internationalPhoneNumber?: string;
          googleMapsUri?: string;
          types?: string[];
        }>;
      };
      const places: GooglePlace[] = (data.places ?? []).map((place, index) => ({
        id: place.id || `${includedType}-${index}`,
        name: place.displayName?.text || 'Unnamed place',
        address: place.formattedAddress || '',
        latitude: place.location?.latitude ?? null,
        longitude: place.location?.longitude ?? null,
        phone: place.internationalPhoneNumber || place.nationalPhoneNumber || null,
        mapsUrl:
          place.googleMapsUri ||
          (place.location?.latitude != null && place.location?.longitude != null
            ? this.mapsUrl(place.location.latitude, place.location.longitude)
            : ''),
        types: place.types ?? [],
      }));
      const value: PlaceLookup = { available: true, source: 'google_places', [field]: places } as PlaceLookup;
      this.cache.set(cacheKey, { expires: Date.now() + 5 * 60_000, value });
      return value;
    } catch (error) {
      this.logger.warn(`Nearby ${includedType} lookup failed: ${(error as Error).message}`);
      return {
        available: false,
        source: 'google_places',
        [field]: [],
        message: 'Nearby places could not be loaded right now. Use the Google Maps link or call emergency services.',
      } as PlaceLookup;
    } finally {
      clearTimeout(timer);
    }
  }
}
