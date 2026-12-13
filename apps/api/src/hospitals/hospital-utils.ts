import { HospitalResult } from './types';

/** Accept only http(s) URLs; add https:// when the provider omitted a scheme. */
export function safeWebsite(value?: string | null): string | undefined {
  if (!value) return undefined;
  const raw = value.trim();
  if (!raw) return undefined;
  const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(candidate);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.toString();
  } catch {
    return undefined;
  }
  return undefined;
}

/**
 * Remove duplicate provider records without merging unrelated places.
 * Same provider id, or the same normalized name at the same ~11 m point.
 */
export function dedupeHospitals(items: HospitalResult[]): HospitalResult[] {
  const seenIds = new Set<string>();
  const seenPlaces = new Set<string>();
  const unique: HospitalResult[] = [];
  for (const item of items) {
    if (seenIds.has(item.id)) continue;
    const name = item.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const key = `${name}|${item.lat.toFixed(4)}|${item.lng.toFixed(4)}`;
    if (seenPlaces.has(key)) continue;
    seenIds.add(item.id);
    seenPlaces.add(key);
    unique.push(item);
  }
  return unique;
}
