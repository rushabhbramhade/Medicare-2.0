'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  BedDouble,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  HelpCircle,
  Mail,
  MapPin,
  Navigation,
  Phone,
  Star,
  Stethoscope,
  X,
  XCircle,
} from 'lucide-react';
import {
  directionsUrl,
  formatDistance,
  formatRetrieved,
  hasValidCoordinates,
  hospitalStatus,
  isValidPhone,
  isValidWebsite,
  type HospitalStatusTone,
} from '@/lib/hospital';
import { apiFetch } from '@/lib/api';
import type { HospitalResult } from '@/lib/types';
import { cn } from '@/lib/utils';

const statusStyles: Record<HospitalStatusTone, { wrap: string; icon: React.ReactNode }> = {
  open: { wrap: 'bg-success-bg text-success', icon: <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> },
  closed: { wrap: 'bg-error-bg text-error', icon: <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> },
  unknown: { wrap: 'bg-warning-bg text-warning', icon: <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" /> },
};

function StatusBadge({ hospital }: { hospital: HospitalResult }) {
  const status = hospitalStatus(hospital);
  const style = statusStyles[status.tone];
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold', style.wrap)}>
      {style.icon}
      {status.label}
    </span>
  );
}

export function HospitalDetails({ hospital, onClose }: { hospital: HospitalResult | null; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const [details, setDetails] = useState<HospitalResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const hospitalId = hospital?.id;
  const hospitalLat = hospital?.lat;
  const hospitalLng = hospital?.lng;

  useEffect(() => {
    if (!hospital) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [hospital, onClose]);

  useEffect(() => {
    if (!hospitalId || hospitalLat == null || hospitalLng == null) {
      setDetails(null);
      return;
    }
    let cancelled = false;
    setDetails(null);
    setDetailError('');
    setLoading(true);
    const params = new URLSearchParams({ lat: String(hospitalLat), lng: String(hospitalLng) });
    apiFetch<HospitalResult>(`/hospitals/${encodeURIComponent(hospitalId)}?${params}`)
      .then((result) => {
        if (!cancelled) setDetails(result);
      })
      .catch((error) => {
        if (!cancelled) setDetailError(error instanceof Error ? error.message : 'Additional details could not be loaded.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hospitalId, hospitalLat, hospitalLng]);

  if (!hospital) return null;

  const place = details ?? hospital;
  const coordsOk = hasValidCoordinates(place);
  const phoneOk = isValidPhone(place.phone);
  const websiteOk = isValidWebsite(place.website);
  const source = place.source === 'google' ? 'Google Places' : 'OpenStreetMap';
  const facilityTypes = (place.types ?? [])
    .filter((type) => !['point_of_interest', 'establishment', 'health', 'service'].includes(type))
    .map((type) => type.replaceAll('_', ' '))
    .slice(0, 5);
  const emergencyLabel =
    place.emergencyDepartment === true
      ? 'listed as available'
      : place.emergencyDepartment === false
        ? 'listed as not available'
        : place.source === 'google'
          ? 'not confirmed by Google Places'
          : 'not listed in OpenStreetMap';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-navy/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hospital-details-title"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-md flex-col bg-surface shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2 id="hospital-details-title" className="text-lg font-semibold leading-snug text-navy">
              {place.name}
            </h2>
            <p className="mt-1 text-xs text-muted">
              {source}
              {place.retrievedAt ? ` · retrieved ${formatRetrieved(place.retrievedAt)}` : ''}
            </p>
            {loading ? <p className="mt-1 text-xs text-muted">Loading additional source details…</p> : null}
            {detailError ? <p className="mt-1 text-xs text-muted">{detailError}</p> : null}
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-muted hover:bg-page hover:text-navy"
            aria-label="Close hospital details"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4 scroll-slim">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge hospital={place} />
            {place.rating != null ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-page px-2 py-1 text-xs font-medium text-navy">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                {place.rating.toFixed(1)}
                {place.ratingCount != null ? (
                  <span className="font-normal text-muted">({place.ratingCount} reviews)</span>
                ) : null}
              </span>
            ) : null}
            {place.distanceMeters != null ? (
              <span className="rounded-full bg-page px-2 py-1 text-xs font-medium text-muted">
                {formatDistance(place.distanceMeters)} away
              </span>
            ) : null}
          </div>

          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Address</h3>
            <p className="mt-1.5 flex items-start gap-2 text-sm text-body">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-teal" aria-hidden="true" />
              <span>{place.address || 'Address not available'}</span>
            </p>
          </section>

          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Contact</h3>
            <div className="mt-1.5 space-y-2 text-sm">
              {phoneOk ? (
                <a href={`tel:${place.phone}`} className="flex items-center gap-2 text-teal hover:underline">
                  <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {place.phone}
                </a>
              ) : (
                <p className="flex items-center gap-2 text-muted">
                  <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Phone not available
                </p>
              )}
              {websiteOk ? (
                <a
                  href={place.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 break-all text-teal hover:underline"
                >
                  <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {place.website}
                </a>
              ) : (
                <p className="flex items-center gap-2 text-muted">
                  <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Website not available
                </p>
              )}
              {place.email ? (
                <a href={`mailto:${place.email}`} className="flex items-center gap-2 break-all text-teal hover:underline">
                  <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {place.email}
                </a>
              ) : null}
            </div>
          </section>

          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Opening hours</h3>
            <div className="mt-1.5 flex items-start gap-2 text-sm text-body">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-teal" aria-hidden="true" />
              <div className="min-w-0">
                {place.openingHours?.length ? (
                  <ul className="space-y-1">
                    {place.openingHours.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                ) : place.openingHoursText ? (
                  <p className="break-words">{place.openingHoursText}</p>
                ) : (
                  <p className="text-muted">Hours unavailable</p>
                )}
                {place.openNow == null ? (
                  <p className="mt-1 text-xs text-muted">
                    Current open/closed status could not be confirmed from the provider.
                  </p>
                ) : null}
              </div>
            </div>
          </section>

          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Services and facility</h3>
            <div className="mt-1.5 space-y-2 text-sm text-body">
              <p className="flex items-start gap-2">
                <Activity className="mt-0.5 h-4 w-4 shrink-0 text-teal" aria-hidden="true" />
                <span>
                  Emergency care: {emergencyLabel}.
                  {place.emergencyDepartment == null ? ' Call the hospital to confirm before travelling.' : ''}
                </span>
              </p>
              {facilityTypes.length ? (
                <p className="flex items-start gap-2">
                  <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-teal" aria-hidden="true" />
                  <span className="capitalize">Facility type: {facilityTypes.join(', ')}</span>
                </p>
              ) : null}
              {place.specialties?.length ? (
                <p className="flex items-start gap-2">
                  <Stethoscope className="mt-0.5 h-4 w-4 shrink-0 text-teal" aria-hidden="true" />
                  <span className="capitalize">{place.specialties.join(', ')}</span>
                </p>
              ) : null}
              {place.beds != null ? (
                <p className="flex items-start gap-2">
                  <BedDouble className="mt-0.5 h-4 w-4 shrink-0 text-teal" aria-hidden="true" />
                  <span>{place.beds} beds listed</span>
                </p>
              ) : null}
              {place.operator ? (
                <p className="flex items-start gap-2">
                  <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-teal" aria-hidden="true" />
                  <span>{place.operator}</span>
                </p>
              ) : null}
            </div>
          </section>

          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Location</h3>
            <p className="mt-1.5 text-sm text-muted">
              {place.lat.toFixed(5)}, {place.lng.toFixed(5)}
            </p>
          </section>

          <div className="rounded-lg border border-border bg-page/70 p-3 text-xs leading-relaxed text-muted">
            Place data is supplied by {source} and may be incomplete or out of date. It is not verified bed
            availability, staffing or emergency capacity. A facility being open does not mean an emergency department
            is available. Confirm services directly with the place.
          </div>
        </div>

        <div className="flex flex-wrap gap-2 border-t border-border px-5 py-4">
          {coordsOk ? (
            <a
              href={directionsUrl(hospital)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal px-3 py-2 text-sm font-semibold text-white hover:bg-teal-dark"
            >
              <Navigation className="h-4 w-4" aria-hidden="true" /> Directions
            </a>
          ) : null}
          {phoneOk ? (
            <a
              href={`tel:${place.phone}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-2 text-sm font-medium text-navy hover:bg-page"
            >
              <Phone className="h-4 w-4" aria-hidden="true" /> Call
            </a>
          ) : null}
          {websiteOk ? (
            <a
              href={place.website}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-2 text-sm font-medium text-navy hover:bg-page"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" /> Website
            </a>
          ) : null}
        </div>
      </div>
    </div>
  );
}
