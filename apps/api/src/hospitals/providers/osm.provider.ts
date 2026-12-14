import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { safeWebsite } from '../hospital-utils';
import { GeoPoint, HospitalResult, ProviderUnavailable } from '../types';
import { haversine } from './google-places.provider';

const NOMINATIM = 'https://nominatim.openstreetmap.org';
const OVERPASS_ENDPOINTS = ['https://overpass-api.de/api/interpreter'];
const USER_AGENT = 'MedicareAI/1.0 (patient healthcare app; support@medicare.ai)';

interface CacheEntry<T> {
  expires: number;
  value: T;
}

/**
 * OpenStreetMap provider. Nominatim is used for geocoding and fast bounded POI
 * search; Overpass is a slower fallback. Data is explicitly labelled as
 * OpenStreetMap data and never presented as verified clinical capacity.
 */
@Injectable()
export class OsmProvider {
  private readonly logger = new Logger(OsmProvider.name);
  private readonly cache = new Map<string, CacheEntry<unknown>>();

  constructor(private readonly config: ConfigService) {}

  private get language(): string {
    return this.config.get<string>('GOOGLE_MAPS_LANGUAGE') || 'en';
  }

  async geocode(location: string): Promise<GeoPoint> {
    const key = `geocode:${location.toLowerCase()}`;
    const cached = this.read<GeoPoint>(key);
    if (cached) return cached;

    const params = new URLSearchParams({
      q: location,
      format: 'jsonv2',
      limit: '1',
      'accept-language': this.language,
    });
    const results = await this.fetchJson<any[]>(`${NOMINATIM}/search?${params}`, 12000);
    if (!Array.isArray(results) || results.length === 0) {
      throw new ProviderUnavailable(`Could not find a location for "${location}".`);
    }
    const first = results[0];
    const point: GeoPoint = {
      lat: Number(first.lat),
      lng: Number(first.lon),
      label: first.display_name,
      osmType: first.osm_type,
      osmId: first.osm_id != null ? String(first.osm_id) : undefined,
      category: first.category,
      type: first.type,
    };
    this.write(key, point, 60 * 60 * 1000);
    return point;
  }

  async searchNearby(lat: number, lng: number, radius: number, limit: number): Promise<HospitalResult[]> {
    const key = `nearby:${lat.toFixed(3)}:${lng.toFixed(3)}:${radius}:${limit}`;
    const cached = this.read<HospitalResult[]>(key);
    if (cached) return cached;

    let results: HospitalResult[] = [];
    try {
      results = await this.nominatimPoi(lat, lng, radius, limit);
    } catch (err) {
      this.logger.warn(`Nominatim POI search failed: ${(err as Error).message}`);
    }

    if (results.length === 0) {
      try {
        results = await this.overpassNearby(lat, lng, radius, limit);
      } catch (err) {
        this.logger.warn(`Overpass search failed: ${(err as Error).message}`);
      }
    }

    if (results.length === 0) {
      throw new ProviderUnavailable('No hospital results could be retrieved from OpenStreetMap.');
    }

    results.sort((a, b) => (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0));
    this.write(key, results, 5 * 60 * 1000);
    return results.slice(0, limit);
  }

  async details(osmType: string, osmId: string, originLat?: number, originLng?: number): Promise<HospitalResult | null> {
    const prefix = osmType.charAt(0).toUpperCase();
    const params = new URLSearchParams({
      osm_ids: `${prefix}${osmId}`,
      format: 'jsonv2',
      extratags: '1',
      addressdetails: '1',
      'accept-language': this.language,
    });
    const [lookup, overpass] = await Promise.allSettled([
      this.fetchJson<any[]>(`${NOMINATIM}/lookup?${params}`, 12000),
      this.overpassElement(osmType, osmId),
    ]);

    const place = lookup.status === 'fulfilled' && Array.isArray(lookup.value) ? lookup.value[0] : null;
    const extra = overpass.status === 'fulfilled' ? overpass.value : null;
    if (!place && !extra) return null;
    if (!place) return extra;
    const mapped = this.mapNominatim(place, originLat ?? Number(place.lat), originLng ?? Number(place.lon));
    return extra ? this.mergeHospital(mapped, extra) : mapped;
  }

  private async overpassElement(osmType: string, osmId: string): Promise<HospitalResult | null> {
    const type = ['node', 'way', 'relation'].includes(osmType) ? osmType : 'node';
    const query = `[out:json][timeout:5];${type}(${Number(osmId)});out center tags;`;
    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        const body = new URLSearchParams({ data: query });
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT },
          body: body.toString(),
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (!res.ok) continue;
        const data = (await res.json()) as { elements?: any[] };
        const element = data.elements?.[0];
        if (element) {
          const lat = element.lat ?? element.center?.lat;
          const lng = element.lon ?? element.center?.lon;
          if (typeof lat === 'number' && typeof lng === 'number') {
            return this.mapOverpass(element, lat, lng);
          }
        }
      } catch (err) {
        this.logger.debug(`Overpass detail endpoint ${endpoint} failed: ${(err as Error).message}`);
      }
    }
    return null;
  }

  private async nominatimPoi(lat: number, lng: number, radius: number, limit: number): Promise<HospitalResult[]> {
    const deltaLat = radius / 111320;
    const deltaLng = radius / (111320 * Math.max(Math.cos((lat * Math.PI) / 180), 0.2));
    const viewbox = [lng - deltaLng, lat + deltaLat, lng + deltaLng, lat - deltaLat].join(',');
    const params = new URLSearchParams({
      q: 'hospital',
      format: 'jsonv2',
      limit: String(Math.min(Math.max(limit * 3, 10), 40)),
      bounded: '1',
      viewbox,
      extratags: '1',
      addressdetails: '1',
      'accept-language': this.language,
    });
    const results = await this.fetchJson<any[]>(`${NOMINATIM}/search?${params}`, 12000);
    if (!Array.isArray(results)) return [];

    return results
      .filter((r) => this.isMedicalPlace(r))
      .map((r) => this.mapNominatim(r, lat, lng))
      .filter((r) => (r.distanceMeters ?? 0) <= radius + 150);
  }

  private isMedicalPlace(place: any): boolean {
    const type = String(place.type || '').toLowerCase();
    const category = String(place.category || '').toLowerCase();
    const addresstype = String(place.addresstype || '').toLowerCase();
    return (
      type.includes('hospital') ||
      type.includes('clinic') ||
      addresstype.includes('hospital') ||
      addresstype.includes('clinic') ||
      (category === 'amenity' && ['hospital', 'clinic', 'doctors'].includes(type))
    );
  }

  private async overpassNearby(lat: number, lng: number, radius: number, limit: number): Promise<HospitalResult[]> {
    const query = `[out:json][timeout:20];nwr["amenity"~"^(hospital|clinic)$"](around:${Math.round(
      radius,
    )},${lat},${lng});out center ${Math.min(limit, 40)};`;

    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        const body = new URLSearchParams({ data: query });
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 20000);
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT },
          body: body.toString(),
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (!res.ok) continue;
        const data = (await res.json()) as { elements?: any[] };
        const mapped = (data.elements ?? [])
          .map((el) => this.mapOverpass(el, lat, lng))
          .filter((r): r is HospitalResult => Boolean(r));
        if (mapped.length > 0) {
          return mapped;
        }
      } catch (err) {
        this.logger.debug(`Overpass endpoint ${endpoint} failed: ${(err as Error).message}`);
      }
    }
    return [];
  }

  private mapNominatim(place: any, originLat: number, originLng: number): HospitalResult {
    const tags = place.extratags ?? {};
    const lat = Number(place.lat);
    const lng = Number(place.lon);
    const displayName: string = place.display_name ?? '';
    const name = place.name || displayName.split(',')[0] || 'Hospital';
    return {
      id: `osm:${place.osm_type}:${place.osm_id}`,
      name,
      address: displayName,
      lat,
      lng,
      ...this.tagDetails(tags),
      types: [place.type || 'hospital'].filter(Boolean),
      distanceMeters: Math.round(haversine(originLat, originLng, lat, lng)),
      source: 'openstreetmap',
      retrievedAt: new Date().toISOString(),
    };
  }

  private mapOverpass(el: any, originLat: number, originLng: number): HospitalResult | null {
    const tags = el.tags ?? {};
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (typeof lat !== 'number' || typeof lng !== 'number') return null;
    const addressParts = [
      tags['addr:housenumber'],
      tags['addr:street'],
      tags['addr:suburb'],
      tags['addr:city'],
      tags['addr:postcode'],
    ].filter(Boolean);
    return {
      id: `osm:${el.type}:${el.id}`,
      name: tags.name || 'Unnamed hospital',
      address: addressParts.join(', ') || tags['addr:full'] || '',
      lat,
      lng,
      ...this.tagDetails(tags),
      types: [tags.amenity || tags.healthcare || 'hospital'],
      distanceMeters: Math.round(haversine(originLat, originLng, lat, lng)),
      source: 'openstreetmap',
      retrievedAt: new Date().toISOString(),
    };
  }

  private tagDetails(tags: any): Pick<
    HospitalResult,
    'phone' | 'email' | 'website' | 'operator' | 'emergencyDepartment' | 'beds' | 'specialties' | 'openingHoursText'
  > {
    const emergency = String(tags.emergency ?? '').toLowerCase();
    const emergencyDepartment = ['yes', 'true', '1', 'emergency'].includes(emergency)
      ? true
      : ['no', 'false', '0'].includes(emergency)
        ? false
        : undefined;
    const beds = Number(tags.beds);
    const specialties = String(tags['healthcare:speciality'] ?? tags.speciality ?? '')
      .split(';')
      .map((item) => item.trim().replace(/_/g, ' '))
      .filter(Boolean);
    return {
      phone: tags.phone || tags['contact:phone'] || tags.mobile || tags['contact:mobile'] || tags['phone:mobile'],
      email: tags.email || tags['contact:email'],
      website: safeWebsite(tags.website || tags['contact:website']),
      operator: tags.operator || undefined,
      emergencyDepartment,
      beds: Number.isFinite(beds) && beds > 0 ? beds : undefined,
      specialties: specialties.length ? [...new Set(specialties)] : undefined,
      openingHoursText:
        typeof tags.opening_hours === 'string' && tags.opening_hours.trim() ? tags.opening_hours.trim() : undefined,
    };
  }

  private mergeHospital(primary: HospitalResult, extra: HospitalResult): HospitalResult {
    return {
      ...primary,
      name: primary.name || extra.name,
      address: primary.address || extra.address,
      phone: primary.phone || extra.phone,
      email: primary.email || extra.email,
      website: primary.website || extra.website,
      operator: primary.operator || extra.operator,
      emergencyDepartment: primary.emergencyDepartment ?? extra.emergencyDepartment,
      beds: primary.beds ?? extra.beds,
      specialties: primary.specialties?.length ? primary.specialties : extra.specialties,
      openingHoursText: primary.openingHoursText || extra.openingHoursText,
      types: [...new Set([...primary.types, ...extra.types])],
    };
  }

  private async fetchJson<T>(url: string, timeoutMs: number): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new ProviderUnavailable(`OpenStreetMap returned ${res.status}.`);
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  private read<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (entry && entry.expires > Date.now()) return entry.value as T;
    if (entry) this.cache.delete(key);
    return null;
  }

  private write<T>(key: string, value: T, ttlMs: number): void {
    this.cache.set(key, { value, expires: Date.now() + ttlMs });
    if (this.cache.size > 200) {
      const oldest = this.cache.keys().next().value;
      if (oldest) this.cache.delete(oldest);
    }
  }
}
