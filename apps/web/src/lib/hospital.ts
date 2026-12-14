import type { HospitalResult } from './types';

export function formatDistance(meters?: number): string {
  if (meters == null) return '';
  return meters < 1000 ? `${meters} m` : `${(meters / 1000).toFixed(1)} km`;
}

export function hasValidCoordinates(hospital: Pick<HospitalResult, 'lat' | 'lng'>): boolean {
  const { lat, lng } = hospital;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  return !(lat === 0 && lng === 0);
}

export function isValidWebsite(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isValidPhone(phone?: string): boolean {
  if (!phone) return false;
  return phone.replace(/[^\d]/g, '').length >= 5;
}

export function directionsUrl(hospital: Pick<HospitalResult, 'lat' | 'lng'>): string {
  const destination = encodeURIComponent(`${hospital.lat},${hospital.lng}`);
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}`;
}

export type HospitalStatusTone = 'open' | 'closed' | 'unknown';

export function hospitalStatus(hospital: HospitalResult): { label: string; tone: HospitalStatusTone } {
  if (hospital.openNow === true) return { label: 'Open now', tone: 'open' };
  if (hospital.openNow === false) return { label: 'Closed now', tone: 'closed' };
  if (hospital.openingHours?.length || hospital.openingHoursText) {
    return { label: 'Status unavailable', tone: 'unknown' };
  }
  return { label: 'Hours/status unavailable', tone: 'unknown' };
}

export function formatRetrieved(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
