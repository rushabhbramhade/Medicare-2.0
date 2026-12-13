export type HospitalSource = 'google' | 'openstreetmap';

export interface HospitalResult {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  rating?: number;
  ratingCount?: number;
  openNow?: boolean;
  openingHours?: string[];
  openingHoursText?: string;
  phone?: string;
  email?: string;
  website?: string;
  operator?: string;
  emergencyDepartment?: boolean;
  beds?: number;
  specialties?: string[];
  types: string[];
  distanceMeters?: number;
  source: HospitalSource;
  businessStatus?: string;
  retrievedAt: string;
}

export interface GeoPoint {
  lat: number;
  lng: number;
  label?: string;
  osmType?: string;
  osmId?: string;
  category?: string;
  type?: string;
}

export interface SearchOutcome {
  results: HospitalResult[];
  center: GeoPoint;
  source: HospitalSource;
  count: number;
  degraded: boolean;
  notice: string;
  retrievedAt: string;
}

/** Thrown by a provider when it cannot serve the request; callers may fall back. */
export class ProviderUnavailable extends Error {}
