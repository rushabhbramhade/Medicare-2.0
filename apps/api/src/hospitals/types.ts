export type HospitalSource = 'google' | 'openstreetmap';

export interface HospitalResult {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  rating?: number;
  openNow?: boolean;
  phone?: string;
  website?: string;
  types: string[];
  distanceMeters?: number;
  source: HospitalSource;
}

export interface GeoPoint {
  lat: number;
  lng: number;
  label?: string;
}

export interface SearchOutcome {
  results: HospitalResult[];
  center: GeoPoint;
  source: HospitalSource;
  count: number;
  degraded: boolean;
  notice: string;
}

/** Thrown by a provider when it cannot serve the request; callers may fall back. */
export class ProviderUnavailable extends Error {}
