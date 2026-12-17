'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ExternalLink,
  Globe,
  HelpCircle,
  Info,
  List,
  LocateFixed,
  Map as MapIcon,
  Phone,
  Search,
  Star,
  Stethoscope,
  XCircle,
} from 'lucide-react';
import { HospitalDetails } from '@/components/hospital-details';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/form';
import { ApiError, apiFetch } from '@/lib/api';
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
import type { HospitalResult, Profile, SearchResponse } from '@/lib/types';
import { cn } from '@/lib/utils';

const HospitalMap = dynamic(() => import('@/components/hospital-map').then((mod) => mod.HospitalMap), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-sm text-muted">Loading map…</div>
  ),
});

type Status = 'idle' | 'loading' | 'ready' | 'error';

const statusBadge: Record<HospitalStatusTone, { className: string; icon: React.ReactNode }> = {
  open: { className: 'bg-success-bg text-success', icon: <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> },
  closed: { className: 'bg-error-bg text-error', icon: <XCircle className="h-3 w-3" aria-hidden="true" /> },
  unknown: { className: 'bg-warning-bg text-warning', icon: <HelpCircle className="h-3 w-3" aria-hidden="true" /> },
};

function HospitalCard({
  hospital,
  selected,
  onSelect,
  onDetails,
}: {
  hospital: HospitalResult;
  selected: boolean;
  onSelect: () => void;
  onDetails: () => void;
}) {
  const status = hospitalStatus(hospital);
  const badge = statusBadge[status.tone];
  const coordsOk = hasValidCoordinates(hospital);
  const phoneOk = isValidPhone(hospital.phone);
  const websiteOk = isValidWebsite(hospital.website);

  return (
    <div
      className={cn(
        'rounded-xl border p-4 transition',
        selected ? 'border-teal bg-teal-soft/40' : 'border-border bg-surface hover:border-teal/40',
      )}
    >
      <button type="button" onClick={onSelect} className="w-full text-left">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold leading-snug text-navy">{hospital.name}</h3>
          {hospital.distanceMeters != null ? (
            <span className="shrink-0 text-xs font-medium text-muted">{formatDistance(hospital.distanceMeters)}</span>
          ) : null}
        </div>
        <p className="mt-1 line-clamp-2 text-sm text-muted">{hospital.address || 'Address not available'}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          {hospital.rating != null ? (
            <span className="inline-flex items-center gap-1">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
              {hospital.rating.toFixed(1)}
              {hospital.ratingCount != null ? <span>({hospital.ratingCount})</span> : null}
            </span>
          ) : null}
          <span className={cn('inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-medium', badge.className)}>
            {badge.icon}
            {status.label}
          </span>
          <span className="rounded bg-page px-1.5 py-0.5">
            {hospital.source === 'google' ? 'Google Places' : 'OpenStreetMap'}
          </span>
          {hospital.emergencyDepartment === true ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-error-bg px-1.5 py-0.5 font-medium text-error">
              <Activity className="h-3 w-3" aria-hidden="true" /> Emergency dept listed
            </span>
          ) : null}
        </div>
        {hospital.specialties?.length ? (
          <p className="mt-2 inline-flex items-center gap-1 text-xs text-muted">
            <Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />
            {hospital.specialties.slice(0, 3).join(' · ')}
          </p>
        ) : null}
      </button>

      <div className="mt-3 flex flex-wrap gap-2">
        {coordsOk ? (
          <a
            href={directionsUrl(hospital)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-dark"
          >
            Directions <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        ) : null}
        {phoneOk ? (
          <a
            href={`tel:${hospital.phone}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs font-medium text-navy hover:bg-page"
          >
            <Phone className="h-3.5 w-3.5" aria-hidden="true" /> Call
          </a>
        ) : null}
        {websiteOk ? (
          <a
            href={hospital.website}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs font-medium text-navy hover:bg-page"
          >
            <Globe className="h-3.5 w-3.5" aria-hidden="true" /> Website
          </a>
        ) : null}
        <button
          type="button"
          onClick={onDetails}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs font-medium text-navy hover:bg-page"
        >
          <Info className="h-3.5 w-3.5" aria-hidden="true" /> More details
        </button>
      </div>
    </div>
  );
}

export default function HospitalsPage() {
  const [location, setLocation] = useState('');
  const [radius, setRadius] = useState(5000);
  const [status, setStatus] = useState<Status>('idle');
  const [data, setData] = useState<SearchResponse | null>(null);
  const [error, setError] = useState('');
  const [lastQuery, setLastQuery] = useState('');
  const [geoError, setGeoError] = useState('');
  const [locating, setLocating] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<'list' | 'map'>('list');

  async function runSearch(query: string) {
    setLastQuery(query);
    setStatus('loading');
    setError('');
    try {
      const response = await apiFetch<SearchResponse>(`/hospitals/search?${query}`);
      setData(response);
      setSelectedId(response.results[0]?.id ?? null);
      setDetailsId(null);
      setStatus('ready');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      setStatus('error');
    }
  }

  function onManualSearch(event: React.FormEvent) {
    event.preventDefault();
    if (!location.trim()) {
      setError('Enter a location, or use your current location.');
      setStatus('error');
      return;
    }
    void runSearch(`location=${encodeURIComponent(location.trim())}&radius=${radius}&limit=20`);
  }

  async function useSavedCity(reason: string) {
    try {
      const profile = await apiFetch<Profile>('/profile');
      const city = profile.city.trim();
      if (!city) {
        setGeoError(`${reason} Enter a location manually.`);
        return;
      }
      setGeoError(
        `${reason} Showing hospitals near your saved city, ${city}. Allow location access in your browser for precise results.`,
      );
      await runSearch(`location=${encodeURIComponent(city)}&radius=${radius}&limit=20`);
    } catch {
      setGeoError(`${reason} Enter a location manually.`);
    }
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      void useSavedCity('Location is not available in this browser.');
      return;
    }
    setLocating(true);
    setGeoError('');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        void runSearch(
          `lat=${position.coords.latitude}&lng=${position.coords.longitude}&radius=${radius}&limit=20`,
        );
      },
      (geo) => {
        setLocating(false);
        void useSavedCity(
          geo.code === geo.PERMISSION_DENIED
            ? 'Location permission was denied.'
            : 'Could not get your current location.',
        );
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  const center: [number, number] = data
    ? [data.center.lat, data.center.lng]
    : [20.5937, 78.9629];
  const detailsHospital = data?.results.find((item) => item.id === detailsId) ?? null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Hospital Intelligence"
        description="Find hospitals near your current location or a place you enter. Results are based on available map data."
      />

      <Card className="p-4 sm:p-5">
        <form onSubmit={onManualSearch} className="grid gap-3 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-5">
            <Field label="Location" htmlFor="location">
              <Input
                id="location"
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                placeholder="e.g. Mumbai, or a postcode"
              />
            </Field>
          </div>
          <div className="sm:col-span-3">
            <Field label="Search radius" htmlFor="radius">
              <Select
                id="radius"
                value={radius}
                onChange={(event) => setRadius(Number(event.target.value))}
              >
                <option value={2000}>2 km</option>
                <option value={5000}>5 km</option>
                <option value={10000}>10 km</option>
                <option value={20000}>20 km</option>
              </Select>
            </Field>
          </div>
          <div className="flex gap-2 sm:col-span-4">
            <Button type="submit" loading={status === 'loading'} className="flex-1">
              <Search className="h-4 w-4" aria-hidden="true" /> Search
            </Button>
            <Button type="button" variant="secondary" onClick={useMyLocation} loading={locating}>
              <LocateFixed className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Use my location</span>
              <span className="sm:hidden">Locate</span>
            </Button>
          </div>
        </form>
        {geoError ? (
          <Alert variant="warning" className="mt-3">
            {geoError}
          </Alert>
        ) : null}
      </Card>

      {status === 'idle' ? (
        <Card className="p-8 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-teal-soft text-teal">
            <MapIcon className="h-6 w-6" aria-hidden="true" />
          </span>
          <h2 className="mt-3 text-base font-semibold text-navy">Search for nearby hospitals</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            Allow location access to find hospitals near you, or enter a location manually. You can also pick a
            search radius.
          </p>
        </Card>
      ) : null}

      {status === 'error' ? (
        <div className="space-y-3">
          <Alert variant="error" title="Hospital search failed">
            {error}
          </Alert>
          <Button variant="secondary" onClick={() => void runSearch(lastQuery)} disabled={!lastQuery}>
            Retry search
          </Button>
        </div>
      ) : null}

      {status === 'loading' ? (
        <div className="grid gap-4 lg:grid-cols-5">
          <div className="space-y-3 lg:col-span-2">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="h-28 animate-pulse rounded-xl border border-border bg-surface" />
            ))}
          </div>
          <div className="h-72 animate-pulse rounded-xl border border-border bg-surface lg:col-span-3 lg:h-[560px]" />
        </div>
      ) : null}

      {status === 'ready' && data ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted">
              <span className="font-semibold text-navy">{data.count}</span> hospital
              {data.count === 1 ? '' : 's'} found
              {data.center.label ? ` near ${data.center.label.split(',')[0]}` : ''} ·{' '}
              {data.source === 'google' ? 'Google Places' : 'OpenStreetMap'}
              {data.retrievedAt ? ` · updated ${formatRetrieved(data.retrievedAt)}` : ''}
            </p>
            <div className="inline-flex rounded-lg border border-border bg-surface p-0.5 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileView('list')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold',
                  mobileView === 'list' ? 'bg-teal text-white' : 'text-muted',
                )}
              >
                <List className="h-3.5 w-3.5" /> List
              </button>
              <button
                type="button"
                onClick={() => setMobileView('map')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold',
                  mobileView === 'map' ? 'bg-teal text-white' : 'text-muted',
                )}
              >
                <MapIcon className="h-3.5 w-3.5" /> Map
              </button>
            </div>
          </div>

          <Alert variant="info" title="About this hospital data">
            {data.notice}
          </Alert>

          {data.results.length === 0 ? (
            <Card className="p-8 text-center text-sm text-muted">
              No hospitals were found for this area. Try a larger radius or a different location.
            </Card>
          ) : (
            <div className="grid gap-4 lg:grid-cols-5">
              <div
                className={cn(
                  'space-y-3 lg:col-span-2 lg:block',
                  mobileView === 'list' ? 'block' : 'hidden',
                )}
              >
                <div className="max-h-[560px] space-y-3 overflow-y-auto pr-1 scroll-slim">
                  {data.results.map((hospital) => (
                    <HospitalCard
                      key={hospital.id}
                      hospital={hospital}
                      selected={hospital.id === selectedId}
                      onSelect={() => setSelectedId(hospital.id)}
                      onDetails={() => {
                        setSelectedId(hospital.id);
                        setDetailsId(hospital.id);
                      }}
                    />
                  ))}
                </div>
              </div>
              <div
                className={cn(
                  'overflow-hidden rounded-xl border border-border bg-surface lg:col-span-3 lg:block',
                  mobileView === 'map' ? 'block' : 'hidden',
                )}
              >
                <div className="h-[420px] sm:h-[560px]">
                  <HospitalMap
                    center={center}
                    results={data.results}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                  />
                </div>
              </div>
            </div>
          )}

          <HospitalDetails hospital={detailsHospital} onClose={() => setDetailsId(null)} />
        </div>
      ) : null}
    </div>
  );
}
