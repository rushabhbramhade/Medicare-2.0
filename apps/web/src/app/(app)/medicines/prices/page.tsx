'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ExternalLink, MapPin, Navigation, Phone } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { apiFetch, ApiError } from '@/lib/api';
import type { EmergencyPlace, PriceReferenceResponse } from '@/lib/types';

interface PharmacyResponse {
  available: boolean;
  source: string;
  pharmacies?: EmergencyPlace[];
  message?: string;
  mapsUrl?: string;
  disclaimer?: string;
}

export default function MedicinePricesPage() {
  const [data, setData] = useState<PriceReferenceResponse | null>(null);
  const [pharmacies, setPharmacies] = useState<PharmacyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<PriceReferenceResponse>('/medicine-intelligence/prices/india')
      .then(setData)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Price references could not be loaded.'))
      .finally(() => setLoading(false));
  }, []);

  function findPharmacies() {
    if (!navigator.geolocation) {
      setError('Location is not available in this browser. Open Google Maps instead.');
      return;
    }
    setLocating(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const result = await apiFetch<PharmacyResponse>(
            `/medicine-intelligence/pharmacies?lat=${position.coords.latitude}&lng=${position.coords.longitude}`,
          );
          setPharmacies(result);
        } catch (err) {
          setError(err instanceof ApiError ? err.message : 'Pharmacy search is unavailable.');
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setError('Location permission was denied. Open Google Maps to search for a pharmacy.');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  return (
    <div className="space-y-6">
      <Link href="/medicines" className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal">
        <ArrowLeft className="h-4 w-4" /> Back to medicines
      </Link>
      <PageHeader
        title="Prices and pharmacies"
        description="Open the official NPPA price portal and search for nearby pharmacies. Medicare AI does not invent prices, stock, or opening hours."
      />

      {error ? <Alert variant="error" title="Something needs attention">{error}</Alert> : null}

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
            <p className="mt-1 text-sm text-muted">Nearby results come from Google Places when the server key is configured. A listing does not confirm stock, price or current hours. Call before travelling.</p>
          </div>
          <Button onClick={findPharmacies} loading={locating}>
            <Navigation className="h-4 w-4" /> Use my location
          </Button>
        </div>

        {pharmacies ? (
          pharmacies.available ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {(pharmacies.pharmacies ?? []).map((pharmacy) => (
                <div key={pharmacy.id} className="rounded-lg border border-border p-3">
                  <p className="text-sm font-semibold text-navy">{pharmacy.name}</p>
                  <p className="mt-1 text-xs text-muted">{pharmacy.address || 'Address not provided'}</p>
                  {pharmacy.phone ? <p className="mt-1 text-xs text-body">Phone: {pharmacy.phone}</p> : <p className="mt-1 text-xs text-muted">Phone not provided</p>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {pharmacy.phone ? <a href={`tel:${pharmacy.phone}`} className="inline-flex items-center gap-1 text-xs font-semibold text-teal"><Phone className="h-3 w-3" /> Call</a> : null}
                    {pharmacy.mapsUrl ? <a href={pharmacy.mapsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-teal"><MapPin className="h-3 w-3" /> Maps</a> : null}
                  </div>
                </div>
              ))}
              {(pharmacies.pharmacies ?? []).length === 0 ? <p className="text-sm text-muted">No pharmacy results were returned.</p> : null}
            </div>
          ) : (
            <Alert variant="warning" className="mt-4">{pharmacies.message || 'Pharmacy search is unavailable.'}</Alert>
          )
        ) : (
          <p className="mt-4 text-sm text-muted">Share your location to search, or open Google Maps directly.</p>
        )}

        <a href="https://www.google.com/maps/search/pharmacy" target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-teal">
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
