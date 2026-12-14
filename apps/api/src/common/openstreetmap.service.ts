import { Injectable, Logger } from '@nestjs/common';

export interface OsmPlace {
  id: string;
  name: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  mapsUrl: string;
  types: string[];
  website?: string | null;
  distanceMeters?: number;
}

export interface OsmPharmacyLookup {
  available: boolean;
  source: 'openstreetmap';
  pharmacies: OsmPlace[];
  message?: string;
}

interface OverpassElement {
  id?: number;
  type?: string;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
}

interface NominatimPlace {
  place_id?: number | string;
  osm_type?: string;
  osm_id?: number | string;
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
  category?: string;
  type?: string;
  extratags?: Record<string, string>;
  address?: Record<string, string>;
}

const USER_AGENT = 'MedicareAI/2.0 (pharmacy lookup; contact support@medicare.ai)';
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

@Injectable()
export class OpenStreetMapService {
  private readonly logger = new Logger(OpenStreetMapService.name);
  private readonly cache = new Map<string, { expires: number; value: unknown }>();
  private lastCall = 0;

  async geocode(query: string): Promise<{ latitude: number; longitude: number; label: string } | null> {
    const trimmed = query.trim();
    if (!trimmed) return null;
    const key = `geocode:${trimmed.toLowerCase()}`;
    const cached = this.cache.get(key);
    if (cached && cached.expires > Date.now()) {
      return cached.value as { latitude: number; longitude: number; label: string } | null;
    }
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('limit', '1');
    url.searchParams.set('countrycodes', 'in');
    url.searchParams.set('q', trimmed);
    try {
      const data = await this.nominatim<NominatimPlace[]>(url);
      const first = data?.[0];
      const latitude = Number(first?.lat);
      const longitude = Number(first?.lon);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
      const value = { latitude, longitude, label: first?.display_name || trimmed };
      this.cache.set(key, { expires: Date.now() + 24 * 60 * 60_000, value });
      return value;
    } catch (error) {
      this.logger.warn(`OpenStreetMap geocoding failed: ${(error as Error).message}`);
      return null;
    }
  }

  async searchPharmacies(
    query: string,
    origin?: { latitude: number; longitude: number },
  ): Promise<OsmPharmacyLookup> {
    const trimmed = query.trim();
    if (!trimmed) {
      return { available: false, source: 'openstreetmap', pharmacies: [], message: 'Enter a city or area.' };
    }
    const key = `pharmacy-search:${trimmed.toLowerCase()}:${origin ? `${origin.latitude.toFixed(2)},${origin.longitude.toFixed(2)}` : ''}`;
    const cached = this.cache.get(key);
    if (cached && cached.expires > Date.now()) return cached.value as OsmPharmacyLookup;

    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('limit', '15');
    url.searchParams.set('countrycodes', 'in');
    url.searchParams.set('addressdetails', '1');
    url.searchParams.set('extratags', '1');
    url.searchParams.set('q', `pharmacy in ${trimmed}`);
    try {
      const data = await this.nominatim<NominatimPlace[]>(url);
      const pharmacies = (data ?? [])
        .filter((place) => this.isPharmacy(place))
        .map((place) => this.fromNominatim(place, origin))
        .filter((place): place is OsmPlace => !!place)
        .sort((a, b) => (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0))
        .slice(0, 12);
      const value: OsmPharmacyLookup = {
        available: true,
        source: 'openstreetmap',
        pharmacies,
        message: pharmacies.length ? undefined : 'No pharmacies were found in OpenStreetMap for this area.',
      };
      this.cache.set(key, { expires: Date.now() + 10 * 60_000, value });
      return value;
    } catch (error) {
      this.logger.warn(`OpenStreetMap pharmacy search failed: ${(error as Error).message}`);
      return {
        available: false,
        source: 'openstreetmap',
        pharmacies: [],
        message: 'Pharmacy search is temporarily unavailable. Open Google Maps or call a local pharmacy.',
      };
    }
  }

  async nearbyPharmacies(latitude: number, longitude: number, radiusMeters = 4000): Promise<OsmPharmacyLookup> {
    const key = `pharmacies:${latitude.toFixed(3)}:${longitude.toFixed(3)}:${radiusMeters}`;
    const cached = this.cache.get(key);
    if (cached && cached.expires > Date.now()) return cached.value as OsmPharmacyLookup;

    const query = `[out:json][timeout:15];
(
  node["amenity"="pharmacy"](around:${radiusMeters},${latitude},${longitude});
  way["amenity"="pharmacy"](around:${radiusMeters},${latitude},${longitude});
  relation["amenity"="pharmacy"](around:${radiusMeters},${latitude},${longitude});
);
out center tags 20;`;
    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': USER_AGENT,
          },
          body: `data=${encodeURIComponent(query)}`,
          signal: AbortSignal.timeout(12_000),
        });
        if (!response.ok || !response.headers.get('content-type')?.includes('json')) continue;
        const data = (await response.json()) as { elements?: OverpassElement[] };
        const pharmacies = (data.elements ?? [])
          .map((element) => this.toPlace(element, latitude, longitude))
          .filter((place): place is OsmPlace => !!place)
          .sort((a, b) => (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0))
          .slice(0, 12);
        if (pharmacies.length) {
          const value: OsmPharmacyLookup = { available: true, source: 'openstreetmap', pharmacies };
          this.cache.set(key, { expires: Date.now() + 10 * 60_000, value });
          return value;
        }
      } catch (error) {
        this.logger.warn(`Overpass ${endpoint} failed: ${(error as Error).message}`);
      }
    }

    const city = await this.reverseGeocodeCity(latitude, longitude);
    if (city) {
      const fallback = await this.searchPharmacies(city, { latitude, longitude });
      if (fallback.pharmacies.length) {
        const value: OsmPharmacyLookup = {
          ...fallback,
          message: 'Nearby results are city-level because the map index did not return a local list.',
        };
        this.cache.set(key, { expires: Date.now() + 5 * 60_000, value });
        return value;
      }
    }
    return {
      available: false,
      source: 'openstreetmap',
      pharmacies: [],
      message: 'Nearby pharmacy search is temporarily unavailable. Open Google Maps or call a local pharmacy.',
    };
  }

  private async reverseGeocodeCity(latitude: number, longitude: number): Promise<string | null> {
    const url = new URL('https://nominatim.openstreetmap.org/reverse');
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('lat', String(latitude));
    url.searchParams.set('lon', String(longitude));
    url.searchParams.set('zoom', '14');
    url.searchParams.set('addressdetails', '1');
    try {
      const data = await this.nominatim<{ address?: Record<string, string> }>(url);
      const address = data?.address ?? {};
      return address.city || address.town || address.village || address.suburb || address.county || address.state_district || null;
    } catch {
      return null;
    }
  }

  private async nominatim<T>(url: URL): Promise<T | null> {
    const waitFor = this.lastCall + 1_100 - Date.now();
    if (waitFor > 0) await new Promise((resolve) => setTimeout(resolve, waitFor));
    this.lastCall = Date.now();
    const response = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  }

  private isPharmacy(place: NominatimPlace): boolean {
    const name = place.name || place.display_name || '';
    if (/pet clinic|veterinary|animal hospital/i.test(name)) return false;
    if (place.category === 'amenity' && place.type === 'pharmacy') return true;
    return /pharmac|medical|chemist|drug store|medicine/i.test(name);
  }

  private fromNominatim(place: NominatimPlace, origin?: { latitude: number; longitude: number }): OsmPlace | null {
    const latitude = Number(place.lat);
    const longitude = Number(place.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    const address = place.display_name || '';
    return {
      id: `osm:${place.osm_type || 'node'}/${place.osm_id || place.place_id || `${latitude},${longitude}`}`,
      name: place.name || address.split(',')[0] || 'Pharmacy',
      address,
      latitude,
      longitude,
      phone: place.extratags?.phone || place.extratags?.['contact:phone'] || null,
      mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`,
      types: ['pharmacy'],
      website: place.extratags?.website || place.extratags?.['contact:website'] || null,
      distanceMeters: origin ? Math.round(haversineMeters(origin.latitude, origin.longitude, latitude, longitude)) : undefined,
    };
  }

  private toPlace(element: OverpassElement, originLat: number, originLng: number): OsmPlace | null {
    const tags = element.tags ?? {};
    const latitude = element.lat ?? element.center?.lat ?? null;
    const longitude = element.lon ?? element.center?.lon ?? null;
    if (latitude == null || longitude == null) return null;
    const address = [
      tags['addr:housenumber'],
      tags['addr:street'],
      tags['addr:suburb'],
      tags['addr:city'],
      tags['addr:postcode'],
    ]
      .filter(Boolean)
      .join(', ');
    return {
      id: `osm:${element.type || 'node'}/${element.id ?? `${latitude},${longitude}`}`,
      name: tags.name || tags.brand || 'Pharmacy',
      address,
      latitude,
      longitude,
      phone: tags.phone || tags['contact:phone'] || null,
      mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`,
      types: ['pharmacy'],
      website: tags.website || tags['contact:website'] || null,
      distanceMeters: Math.round(haversineMeters(originLat, originLng, latitude, longitude)),
    };
  }
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const radius = 6371000;
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * radius * Math.asin(Math.sqrt(a));
}
