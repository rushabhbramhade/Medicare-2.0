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

  async geocodeAddress(address: string): Promise<{ latitude: number; longitude: number; formattedAddress: string } | null> {
    if (!this.key) return null;
    const query = address.trim();
    if (!query) return null;
    const referer = this.config.get<string>('GOOGLE_MAPS_REFERER')?.trim();
    try {
      const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      url.searchParams.set('address', query);
      url.searchParams.set('key', this.key);
      url.searchParams.set('language', this.config.get<string>('GOOGLE_MAPS_LANGUAGE') || 'en');
      url.searchParams.set('region', this.config.get<string>('GOOGLE_MAPS_REGION') || 'IN');
      const response = await fetch(url, {
        headers: referer ? { Referer: referer } : {},
        signal: AbortSignal.timeout(7000),
      });
      if (response.ok) {
        const data = (await response.json()) as {
          status?: string;
          results?: Array<{
            formatted_address?: string;
            geometry?: { location?: { lat?: number; lng?: number } };
          }>;
        };
        const first = data.results?.[0];
        const latitude = first?.geometry?.location?.lat;
        const longitude = first?.geometry?.location?.lng;
        if (latitude != null && longitude != null) {
          return { latitude, longitude, formattedAddress: first?.formatted_address || query };
        }
      }
    } catch (error) {
      this.logger.warn(`Geocoding API unavailable, trying Places text search: ${(error as Error).message}`);
    }
    return this.geocodeWithPlaces(query);
  }

  private async geocodeWithPlaces(query: string): Promise<{ latitude: number; longitude: number; formattedAddress: string } | null> {
    try {
      const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': this.key,
          'X-Goog-FieldMask': 'places.id,places.formattedAddress,places.location',
          ...(this.config.get<string>('GOOGLE_MAPS_REFERER')?.trim()
            ? { Referer: this.config.get<string>('GOOGLE_MAPS_REFERER')!.trim() }
            : {}),
        },
        body: JSON.stringify({
          textQuery: query,
          maxResultCount: 1,
          languageCode: this.config.get<string>('GOOGLE_MAPS_LANGUAGE') || 'en',
          regionCode: this.config.get<string>('GOOGLE_MAPS_REGION') || 'IN',
        }),
        signal: AbortSignal.timeout(7000),
      });
      if (!response.ok) return null;
      const data = (await response.json()) as {
        places?: Array<{ formattedAddress?: string; location?: { latitude?: number; longitude?: number } }>;
      };
      const first = data.places?.[0];
      const latitude = first?.location?.latitude;
      const longitude = first?.location?.longitude;
      if (latitude == null || longitude == null) return null;
      return { latitude, longitude, formattedAddress: first?.formattedAddress || query };
    } catch (error) {
      this.logger.warn(`Places text geocoding unavailable: ${(error as Error).message}`);
      return null;
    }
  }

  async reverseGeocode(latitude: number, longitude: number): Promise<string | null> {
    if (!this.key) return null;
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.searchParams.set('latlng', `${latitude},${longitude}`);
    url.searchParams.set('key', this.key);
    url.searchParams.set('language', this.config.get<string>('GOOGLE_MAPS_LANGUAGE') || 'en');
    url.searchParams.set('region', this.config.get<string>('GOOGLE_MAPS_REGION') || 'IN');
    try {
      const response = await fetch(url, {
        headers: {
          ...(this.config.get<string>('GOOGLE_MAPS_REFERER')?.trim()
            ? { Referer: this.config.get<string>('GOOGLE_MAPS_REFERER')!.trim() }
            : {}),
        },
        signal: AbortSignal.timeout(7000),
      });
      if (!response.ok) return this.reverseGeocodeWithPlaces(latitude, longitude);
      const data = (await response.json()) as {
        status?: string;
        results?: Array<{ formatted_address?: string }>;
      };
      return data.results?.[0]?.formatted_address ?? (await this.reverseGeocodeWithPlaces(latitude, longitude));
    } catch (error) {
      this.logger.warn(`Reverse geocoding unavailable: ${(error as Error).message}`);
      return this.reverseGeocodeWithPlaces(latitude, longitude);
    }
  }

  private async reverseGeocodeWithPlaces(latitude: number, longitude: number): Promise<string | null> {
    try {
      const response = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': this.key,
          'X-Goog-FieldMask': 'places.formattedAddress,places.displayName,places.types',
          ...(this.config.get<string>('GOOGLE_MAPS_REFERER')?.trim()
            ? { Referer: this.config.get<string>('GOOGLE_MAPS_REFERER')!.trim() }
            : {}),
        },
        body: JSON.stringify({
          includedTypes: ['locality'],
          maxResultCount: 1,
          languageCode: this.config.get<string>('GOOGLE_MAPS_LANGUAGE') || 'en',
          regionCode: this.config.get<string>('GOOGLE_MAPS_REGION') || 'IN',
          locationRestriction: {
            circle: {
              center: { latitude, longitude },
              radius: 1000,
            },
          },
        }),
        signal: AbortSignal.timeout(7000),
      });
      if (!response.ok) return null;
      const data = (await response.json()) as {
        places?: Array<{ formattedAddress?: string; displayName?: { text?: string } }>;
      };
      const place = data.places?.[0];
      return place?.formattedAddress || place?.displayName?.text || null;
    } catch (error) {
      this.logger.warn(`Places locality fallback unavailable: ${(error as Error).message}`);
      return null;
    }
  }

  nearbyHospitals(
    latitude: number,
    longitude: number,
    radiusMeters = 5000,
    options: { maxResults?: number; includePhone?: boolean } = {},
  ): Promise<PlaceLookup> {
    return this.nearby(latitude, longitude, radiusMeters, 'hospital', 'hospitals', options);
  }

  nearbyPharmacies(
    latitude: number,
    longitude: number,
    radiusMeters = 4000,
    options: { maxResults?: number; includePhone?: boolean } = {},
  ): Promise<PlaceLookup> {
    return this.nearby(latitude, longitude, radiusMeters, 'pharmacy', 'pharmacies', options);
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
    options: { maxResults?: number; includePhone?: boolean } = {},
  ): Promise<PlaceLookup> {
    const maxResults = Math.min(Math.max(options.maxResults ?? 12, 1), 20);
    const includePhone = options.includePhone !== false;
    if (!this.key) {
      return {
        available: false,
        source: 'google_places',
        [field]: [],
        message: 'Google Maps is not configured. Use the Google Maps link or call emergency services.',
      } as PlaceLookup;
    }
    const cacheKey = `${includedType}:${latitude.toFixed(3)}:${longitude.toFixed(3)}:${radiusMeters}:${maxResults}:${includePhone}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expires > Date.now()) return cached.value;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-FieldMask': [
            'places.id',
            'places.displayName',
            'places.formattedAddress',
            'places.location',
            ...(includePhone ? ['places.nationalPhoneNumber', 'places.internationalPhoneNumber'] : []),
            'places.googleMapsUri',
            'places.types',
          ].join(','),
          'X-Goog-Api-Key': this.key,
          ...(this.config.get<string>('GOOGLE_MAPS_REFERER')?.trim()
            ? { Referer: this.config.get<string>('GOOGLE_MAPS_REFERER')!.trim() }
            : {}),
        },
        body: JSON.stringify({
          includedTypes: [includedType],
          maxResultCount: maxResults,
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
        phone: includePhone ? place.internationalPhoneNumber || place.nationalPhoneNumber || null : null,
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
