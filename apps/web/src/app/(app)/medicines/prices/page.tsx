'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ExternalLink, MapPin, Navigation, Phone, Search } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { apiFetch, ApiError } from '@/lib/api';
import type { EmergencyPlace, PriceReferenceResponse } from '@/lib/types';

type PharmacyPlace = EmergencyPlace & { distanceMeters?: number; website?: string | null };

interface PharmacyResponse {
  available: boolean;
  source: string;
  pharmacies?: PharmacyPlace[];
  items?: PharmacyPlace[];
  message?: string;
  mapsUrl?: string;
  disclaimer?: string;
  locationLabel?: string;
}

export default function MedicinePricesPage() {
  const [data, setData] = useState<PriceReferenceResponse | null>(null);
  const [pharmacies, setPharmacies] = useState<PharmacyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [city, setCity] = useState('');

  useEffect(() => {
    apiFetch<PriceReferenceResponse>('/medicine-intelligence/prices/india')
      .then(setData)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Price references could not be loaded.'))
      .finally(() => setLoading(false));
  }, []);

  async function searchByCity() {
    const term = city.trim();
    if (term.length < 2) {
      setNotice('Enter a city, area or PIN code to search for pharmacies.');
      return;
    }
    setLocating(true);
    setError('');
    setNotice('');
    try {
      const result = await apiFetch<PharmacyResponse>(
        `/medicine-intelligence/pharmacies?city=${encodeURIComponent(term)}`,
      );
      setPharmacies(result);
      if (!result.available && result.message) setNotice(result.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Pharmacy search is unavailable.');
    } finally {
      setLocating(false);
    }
  }

  function findPharmacies() {
    if (!navigator.geolocation) {
      setNotice('Location is not available in this browser. Enter a city or area instead.');
      if (city.trim().length >= 2) void searchByCity();
      return;
    }
    setLocating(true);
    setError('');
    setNotice('');
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const result = await apiFetch<PharmacyResponse>(
            `/medicine-intelligence/pharmacies?lat=${position.coords.latitude}&lng=${position.coords.longitude}`,
          );
          setPharmacies(result);
          if (!result.available && result.message) setNotice(result.message);
        } catch (err) {
          setError(err instanceof ApiError ? err.message : 'Pharmacy search is unavailable.');
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setNotice('Location access is off. Enter a city or area to search, or open Google Maps.');
        if (city.trim().length >= 2) void searchByCity();
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  const mapsSearchUrl = city.trim()
    ? `https://www.google.com/maps/search/pharmacy+in+${encodeURIComponent(city.trim())}`
    : 'https://www.google.com/maps/search/pharmacy';

  return (
    <div className="space-y-6">
      <Link href="/medicines" className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal">
        <ArrowLeft className="h-4 w-4" /> Back to medicines
      </Link>
      <PageHeader
        title="Prices and pharmacies"
        description="Open the official NPPA price portal and search for nearby pharmacies. Medicare AI does not invent prices, stock, or opening hours."
      />

      {error ? <Alert variant="error" title="Pharmacy search needs attention">{error}</Alert> : null}
      {notice ? <Alert variant="info" title="Location access is optional">{notice}</Alert> : null}

      <Card className="p-5">
        <h2 className="text-base font-semibold text-navy">Official Indian price sources</h2>
        <p className="mt-1 text-sm text-muted">NPPA Pharma Sahi Daam is the primary official price checker. Medicare opens the portal; it does not display or generate a price.</p>
        <a href="https://nppaipdms.gov.in/NPPA/PharmaSahiDaam/searchMedicine" target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 rounded-lg bg-teal px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-dark">
          Open NPPA Pharma Sahi Daam <ExternalLink className="h-4 w-4" />
        </a>
        {loading ? <p className="mt-3 text-sm text-muted">Loading references…</p> : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {data?.references.map((reference) => (
              <a key={reference.url} href={reference.url} target="_blank" rel="noreferrer" className="rounded-lg border border-border p-4 transition hover:border-teal/50 hover:bg-page">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-navy">{reference.name}</p>
                  <ExternalLink className="h-4 w-4 text-muted" />
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">{reference.description}</p>
              </a>
            ))}
          </div>
        )}
        {data?.disclaimer ? <p className="mt-3 text-xs text-muted">{data.disclaimer}</p> : null}
      </Card>

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-navy">Nearby pharmacies</h2>
            <p className="mt-1 text-sm text-muted">Search by city, area or PIN code. Results use Google Places when available and fall back to OpenStreetMap. A listing does not confirm stock, price or current hours. Call before travelling.</p>
          </div>
          <Button onClick={findPharmacies} loading={locating} variant="secondary">
            <Navigation className="h-4 w-4" /> Use my location
          </Button>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void searchByCity();
          }}
          className="mt-3 flex flex-wrap gap-2"
        >
          <label className="sr-only" htmlFor="pharmacy-city">City, area or PIN code</label>
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              id="pharmacy-city"
              value={city}
              onChange={(event) => setCity(event.target.value)}
              placeholder="City, area or PIN code — for example Mumbai or 400001"
              className="w-full rounded-lg border border-border bg-white py-2.5 pl-9 pr-3 text-sm text-body outline-none focus:border-teal focus:ring-2 focus:ring-teal/20"
            />
          </div>
          <Button type="submit" loading={locating}>Find pharmacies</Button>
        </form>
        <p className="mt-2 text-xs text-muted">Location access is optional. City search uses OpenStreetMap and does not need your browser location.</p>

        {pharmacies ? (
          pharmacies.available ? (
            <div className="mt-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <span>
                  {pharmacies.locationLabel ? `Near ${pharmacies.locationLabel}` : 'Nearby results'}
                  {' · '}
                  {pharmacies.source === 'openstreetmap' ? 'OpenStreetMap' : 'Google Places'}
                </span>
                <span>{(pharmacies.pharmacies ?? pharmacies.items ?? []).length} result(s)</span>
              </div>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                {(pharmacies.pharmacies ?? pharmacies.items ?? []).map((pharmacy) => (
                  <div key={pharmacy.id} className="rounded-lg border border-border p-3">
                    <p className="text-sm font-semibold text-navy">{pharmacy.name}</p>
                    <p className="mt-1 text-xs text-muted">{pharmacy.address || 'Address not provided'}</p>
                    {pharmacy.phone ? <p className="mt-1 text-xs text-body">Phone: {pharmacy.phone}</p> : <p className="mt-1 text-xs text-muted">Phone not provided</p>}
                    {pharmacy.distanceMeters ? <p className="mt-1 text-xs text-muted">About {(pharmacy.distanceMeters / 1000).toFixed(1)} km away</p> : null}
                    <div className="mt-2 flex flex-wrap gap-2">
                      {pharmacy.phone ? <a href={`tel:${pharmacy.phone}`} className="inline-flex items-center gap-1 text-xs font-semibold text-teal"><Phone className="h-3 w-3" /> Call</a> : null}
                      {pharmacy.mapsUrl ? <a href={pharmacy.mapsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-teal"><MapPin className="h-3 w-3" /> Maps</a> : null}
                      {pharmacy.website ? <a href={pharmacy.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-teal"><ExternalLink className="h-3 w-3" /> Website</a> : null}
                    </div>
                  </div>
                ))}
                {(pharmacies.pharmacies ?? pharmacies.items ?? []).length === 0 ? <p className="text-sm text-muted">No pharmacy results were returned for this area.</p> : null}
              </div>
              {pharmacies.disclaimer ? <p className="mt-3 text-xs text-muted">{pharmacies.disclaimer}</p> : null}
            </div>
          ) : (
            <Alert variant="info" className="mt-4">{pharmacies.message || 'Enter a city or area to search for pharmacies.'}</Alert>
          )
        ) : (
          <p className="mt-4 text-sm text-muted">Enter a city or use your location to search. You can also open Google Maps directly.</p>
        )}

        <a href={pharmacies?.mapsUrl || mapsSearchUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-teal">
          Search pharmacies in Google Maps <ExternalLink className="h-4 w-4" />
        </a>
      </Card>

      <Alert variant="info">
        Medicine prices, stock, and pharmacy availability change. Medicare AI does not guarantee any price or
        availability and does not recommend a medicine. Ask a licensed pharmacist.
      </Alert>
    </div>
  );
}
