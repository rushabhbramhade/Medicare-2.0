'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  Clock,
  Database,
  ExternalLink,
  Globe,
  MapPin,
  Phone,
  Scale,
  Search,
  Sparkles,
  Star,
  Stethoscope,
} from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { apiFetch, ApiError } from '@/lib/api';
import type {
  DoctorPlacesResponse,
  DoctorSearchResponse,
  DoctorSummary,
  Profile,
  Specialty,
  SpecialtyRecommendationResponse,
} from '@/lib/types';

function verificationLabel(doctor: DoctorSummary): { label: string; className: string } {
  if (doctor.verificationStatus === 'verified') {
    return { label: doctor.verificationLabel || 'Verified by reviewer', className: 'bg-success-bg text-success' };
  }
  if (doctor.verificationStatus === 'pending') return { label: 'Verification pending', className: 'bg-warning-bg text-warning' };
  if (doctor.verificationStatus === 'demo') return { label: 'Demo profile — not verified', className: 'bg-page text-muted' };
  return { label: 'Not verified', className: 'bg-error-bg text-error' };
}

export default function DoctorsPage() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [city, setCity] = useState('');
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [results, setResults] = useState<DoctorSearchResponse | null>(null);
  const [places, setPlaces] = useState<DoctorPlacesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [concern, setConcern] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [recommendation, setRecommendation] = useState<SpecialtyRecommendationResponse | null>(null);

  async function search(overrides?: { q?: string; specialty?: string; city?: string }) {
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    const term = overrides?.q ?? q;
    const spec = overrides?.specialty ?? specialty;
    const location = overrides?.city ?? city;
    if (term.trim()) params.set('q', term.trim());
    if (spec) params.set('specialty', spec);
    if (location.trim()) params.set('city', location.trim());
    params.set('limit', '20');
    try {
      const data = await apiFetch<DoctorSearchResponse>(`/doctor-intelligence/doctors?${params.toString()}`);
      setResults(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Doctor search is unavailable right now.');
    }
    const placeParams = new URLSearchParams();
    const specialtyName = specialties.find((item) => item.id === spec)?.name;
    placeParams.set('q', term.trim() || specialtyName || 'doctors');
    if (location.trim()) placeParams.set('city', location.trim());
    placeParams.set('limit', '9');
    try {
      const placeData = await apiFetch<DoctorPlacesResponse>(
        `/doctor-intelligence/places?${placeParams.toString()}`,
      );
      setPlaces(placeData);
    } catch {
      setPlaces(null);
    }
    setLoading(false);
  }

  useEffect(() => {
    apiFetch<{ items: Specialty[] }>('/doctor-intelligence/specialties')
      .then((data) => setSpecialties(data.items))
      .catch(() => undefined);
    apiFetch<Profile>('/profile')
      .then((profile) => {
        const initialCity = profile.city || '';
        setCity(initialCity);
        return search({ q: '', specialty: '', city: initialCity });
      })
      .catch(() => search({ q: '', specialty: '', city: '' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function suggestSpecialty() {
    if (concern.trim().length < 2) {
      setError('Describe your concern in a few words first.');
      return;
    }
    setAiLoading(true);
    setError('');
    setRecommendation(null);
    try {
      const data = await apiFetch<SpecialtyRecommendationResponse>('/doctor-intelligence/recommend-specialty', {
        method: 'POST',
        body: JSON.stringify({ concern: concern.trim(), language: 'en' }),
      });
      setRecommendation(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The specialty assistant is unavailable. Use manual search.');
    } finally {
      setAiLoading(false);
    }
  }

  function toggleCompare(id: string) {
    setSelected((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= 3) return current;
      return [...current, id];
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Find the right doctor"
        description="Search Medicare participating providers by name, specialty, language, system of medicine or city. Public Google Maps listings are shown separately and are never presented as verified providers."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/provider" className="inline-flex items-center gap-2 rounded-lg bg-teal px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-dark">
              <Stethoscope className="h-4 w-4" /> Provider portal
            </Link>
            <Link href="/appointments" className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-semibold text-navy hover:bg-page">
              <CalendarClock className="h-4 w-4" /> My appointments
            </Link>
          </div>
        }
      />

      <Card className="p-5">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void search();
          }}
          className="grid gap-3 lg:grid-cols-[1.4fr_1fr_1fr_auto]"
        >
          <label className="sr-only" htmlFor="doctor-q">Search doctors</label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input id="doctor-q" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Doctor name, specialty, or concern" className="w-full rounded-lg border border-border bg-white py-2.5 pl-9 pr-3 text-sm" />
          </div>
          <select value={specialty} onChange={(event) => setSpecialty(event.target.value)} aria-label="Specialty" className="rounded-lg border border-border bg-white px-3 py-2.5 text-sm">
            <option value="">All specialties</option>
            {specialties.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <input value={city} onChange={(event) => setCity(event.target.value)} placeholder="City or area" aria-label="City" className="rounded-lg border border-border bg-white px-3 py-2.5 text-sm" />
          <Button type="submit" loading={loading}>Search</Button>
        </form>
        <p className="mt-3 text-xs text-muted">Results include provider-submitted profiles only. HPR registry lookup and UHI network discovery are not configured. A verified badge records a credential check; it is not a guarantee of care.</p>
      </Card>

      <Card className="border-teal/30 bg-teal-soft/30 p-5">
        <div className="flex items-center gap-2 text-teal-dark">
          <Sparkles className="h-5 w-5" />
          <h2 className="text-base font-semibold">Not sure which specialist to consult?</h2>
        </div>
        <p className="mt-1 text-sm text-body">Describe a non-emergency concern. The assistant may suggest an approved specialty; it does not diagnose.</p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <textarea value={concern} onChange={(event) => setConcern(event.target.value)} rows={2} maxLength={1000} placeholder="For example: an itchy skin rash for a few days" className="min-h-[44px] flex-1 rounded-lg border border-border bg-white px-3 py-2 text-sm" />
          <Button onClick={suggestSpecialty} loading={aiLoading}>Suggest a specialty</Button>
        </div>
        <p className="mt-2 text-xs text-muted">For chest pain, breathing difficulty, severe bleeding, or another emergency, call 112 now.</p>
        {recommendation ? (
          <div className="mt-3">
            {recommendation.emergency ? (
              <Alert variant="error" title="This may need urgent care">{recommendation.emergencyGuidance}</Alert>
            ) : (
              <div className="space-y-2">
                {recommendation.suggestions.map((suggestion) => (
                  <div key={suggestion.specialtyId} className="flex flex-col gap-2 rounded-lg border border-border bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-sm font-semibold text-navy">{suggestion.name}</p>
                      <p className="text-xs text-muted">{suggestion.reason}</p>
                    </div>
                    <Button variant="secondary" onClick={() => { setSpecialty(suggestion.specialtyId); void search({ specialty: suggestion.specialtyId }); }}>Find doctors</Button>
                  </div>
                ))}
                <p className="text-xs text-muted">{recommendation.disclaimer} Source: {recommendation.provider}.</p>
              </div>
            )}
          </div>
        ) : null}
      </Card>

      {error ? <Alert variant="error" title="Search issue">{error}</Alert> : null}

      {places ? (
        <Card className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-navy">Doctors and clinics from Google Maps</h2>
              <p className="mt-1 text-sm text-muted">
                Public listings for &ldquo;{places.query}&rdquo;. These are not Medicare participating providers,
                their credentials are not verified here, and they cannot be booked in the app.
              </p>
            </div>
            <span className="rounded-full bg-page px-2.5 py-1 text-[11px] font-semibold text-muted">
              Google Places
            </span>
          </div>
          {places.items.length ? (
            <div className="mt-4 grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
              {places.items.map((place) => (
                <div key={place.id} className="flex flex-col rounded-lg border border-border p-4">
                  <h3 className="text-sm font-semibold text-navy">{place.name}</h3>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-body">{place.address}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                    {place.rating != null ? (
                      <span className="inline-flex items-center gap-1">
                        <Star className="h-3 w-3 text-warning" /> {place.rating}
                        {place.ratingCount ? ` (${place.ratingCount})` : ''}
                      </span>
                    ) : null}
                    {place.openNow != null ? (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" /> {place.openNow ? 'Open now' : 'Closed now'}
                      </span>
                    ) : null}
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3" /> Public listing
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {place.mapsUrl ? (
                      <a href={place.mapsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-navy hover:bg-page">
                        Google Maps <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : null}
                    {place.phone ? (
                      <a href={`tel:${place.phone}`} className="inline-flex items-center gap-1 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-navy hover:bg-page">
                        <Phone className="h-3 w-3" /> Call
                      </a>
                    ) : null}
                    {place.website ? (
                      <a href={place.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-navy hover:bg-page">
                        <Globe className="h-3 w-3" /> Website
                      </a>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 rounded-lg border border-dashed border-border p-4 text-sm text-muted">
              {places.message}
            </p>
          )}
        </Card>
      ) : null}

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-navy">Doctors</h2>
            <p className="mt-1 text-sm text-muted">{results ? `${results.total} published provider${results.total === 1 ? '' : 's'}` : 'Enter a filter or search.'}</p>
          </div>
          {selected.length >= 2 ? (
            <Button onClick={() => router.push(`/doctors/compare?ids=${selected.join(',')}`)}><Scale className="h-4 w-4" /> Compare selected ({selected.length})</Button>
          ) : <p className="text-xs text-muted">Select 2–3 profiles to compare.</p>}
        </div>

        {results?.sources?.length ? (
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {results.sources.map((source) => (
              <div key={source.id} className="rounded-lg border border-border bg-page px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-xs font-semibold text-navy">{source.name}</p>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${source.configured ? 'bg-success-bg text-success' : 'bg-warning-bg text-warning'}`}>{source.status.replace(/_/g, ' ')}</span>
                </div>
                <p className="mt-1 text-[11px] text-muted">{source.region}</p>
              </div>
            ))}
          </div>
        ) : null}
        {loading && !results ? <p className="mt-4 text-sm text-muted">Loading providers…</p> : results && results.items.length ? (
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {results.items.map((doctor) => {
              const verification = verificationLabel(doctor);
              const clinic = doctor.clinics[0];
              return (
                <div key={doctor.id} className={`rounded-lg border p-4 ${selected.includes(doctor.id) ? 'border-teal bg-teal-soft/20' : 'border-border'}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-navy">{doctor.name}</h3>
                      <p className="mt-1 text-xs text-muted">{doctor.specialties.join(', ')} · {doctor.experienceYears} yrs experience{doctor.systemOfMedicine ? ` · ${doctor.systemOfMedicine}` : ''}</p>
                    </div>
                    <span className={`rounded-full px-2 py-1 text-[11px] font-semibold ${verification.className}`}>{verification.label}</span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-body">{doctor.bio}</p>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                    <span>₹{doctor.consultationFee} consultation</span>
                    {clinic ? <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" /> {clinic.city}</span> : null}
                    <span className="inline-flex items-center gap-1"><BadgeCheck className="h-3 w-3" /> {doctor.consultationTypes.join(' / ')}</span>
                    <span className="inline-flex items-center gap-1"><Database className="h-3 w-3" /> {doctor.sourceType === 'demo' ? 'Demo source' : 'Provider record'}</span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link href={`/doctors/${doctor.id}`} className="inline-flex items-center gap-1 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-navy hover:bg-page">View profile <ArrowRight className="h-3 w-3" /></Link>
                    <button type="button" onClick={() => toggleCompare(doctor.id)} className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${selected.includes(doctor.id) ? 'bg-teal text-white' : 'border border-border bg-white text-navy hover:bg-page'}`}><Scale className="h-3 w-3" /> {selected.includes(doctor.id) ? 'Selected' : 'Compare'}</button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mt-4 rounded-lg border border-dashed border-border p-6 text-center">
            <Stethoscope className="mx-auto h-8 w-8 text-muted" />
            <p className="mt-2 text-sm font-medium text-navy">No participating providers match</p>
            <p className="mt-1 text-sm text-muted">This is an honest empty result, not a placeholder list. Try a different specialty or city. Providers can submit a profile through the provider portal.</p>
            <Button variant="secondary" className="mt-3" onClick={() => { setQ(''); setSpecialty(''); setCity(''); void search({ q: '', specialty: '', city: '' }); }}>Clear filters</Button>
          </div>
        )}
      </Card>

      <Alert variant="warning" title="What verification means here">
        A verification badge records that an authorized reviewer checked the submitted registration evidence against an
        official source on a stated date. It is not a guarantee of clinical competence, current good standing, fees, or
        availability. HPR/UHI checks are not configured in this environment.
      </Alert>
    </div>
  );
}
