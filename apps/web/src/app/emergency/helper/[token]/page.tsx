'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { AlertTriangle, ExternalLink, MapPin, Phone, ShieldCheck } from 'lucide-react';
import { Brand } from '@/components/brand';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import type { SharedEmergencyEvent } from '@/lib/types';

function formatDate(value: string | null | undefined): string {
  if (!value) return 'Not recorded';
  try {
    return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
  } catch {
    return value;
  }
}

export default function EmergencyHelperPage() {
  const params = useParams<{ token: string }>();
  const token = typeof params.token === 'string' ? params.token : '';
  const [event, setEvent] = useState<SharedEmergencyEvent | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const loadEvent = useCallback(async (initial: boolean) => {
    const base = process.env.NEXT_PUBLIC_API_BASE || '/backend';
    const suffix = initial ? '' : '?refresh=1';
    const response = await fetch(`${base}/emergency/share/${encodeURIComponent(token)}${suffix}`);
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(data?.message || 'This emergency link is invalid or has expired.');
    }
    setEvent(data as SharedEmergencyEvent);
    setError('');
  }, [token]);

  useEffect(() => {
    if (!token) {
      setError('This emergency link is invalid.');
      setLoading(false);
      return;
    }
    setLoading(true);
    loadEvent(true)
      .catch((err) => setError(err instanceof Error ? err.message : 'This emergency link is invalid or has expired.'))
      .finally(() => setLoading(false));
  }, [token, loadEvent]);

  useEffect(() => {
    if (!token || !event || !['ACTIVE', 'LOCATION_PENDING', 'CREATED'].includes(event.status)) return;
    const refresh = () => {
      void loadEvent(false).catch(() => undefined);
    };
    const timer = window.setInterval(refresh, 5000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [token, event?.status, loadEvent]);

  const eventLive = !!event && ['ACTIVE', 'LOCATION_PENDING', 'CREATED'].includes(event.status);

  return (
    <div className="min-h-screen bg-page px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="flex items-center justify-between">
          <Brand />
          <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-muted">Helper view</span>
        </div>

        {loading ? (
          <Card className="p-6 text-sm text-muted">Loading emergency details…</Card>
        ) : error ? (
          <Card className="p-6">
            <Alert variant="error" title="Link unavailable">{error}</Alert>
            <p className="mt-4 text-sm text-muted">
              Ask the patient to create a new helper link from their Emergency SOS page. If this is a real emergency,
              call 112.
            </p>
            <a href="tel:112" className="mt-4 inline-flex items-center gap-2 rounded-lg bg-error px-4 py-2.5 text-sm font-semibold text-white">
              <Phone className="h-4 w-4" /> Call 112
            </a>
          </Card>
        ) : event ? (
          <>
            <Card className={`p-5 ${eventLive ? 'border-error/30' : 'border-border'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${eventLive ? 'bg-error-bg text-error' : 'bg-page text-muted'}`}>
                  {event.status}
                </span>
                <span className="text-xs text-muted">Event {event.publicId}</span>
                <span className="text-xs text-muted">{formatDate(event.createdAt)}</span>
              </div>
              <h1 className="mt-3 text-2xl font-bold text-navy">{event.patientName} needs help</h1>
              <p className="mt-2 text-sm leading-relaxed text-body">
                {eventLive
                  ? 'This is a shared emergency alert. Call the patient, use the map link, and contact emergency services if needed.'
                  : 'This emergency event is no longer active. Confirm directly with the patient.'}
              </p>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-border bg-page p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Location</p>
                  <p className="mt-1 text-sm text-body">
                    {event.locationStatus === 'CAPTURED'
                      ? event.formattedAddress || `${event.latitude?.toFixed(5)}, ${event.longitude?.toFixed(5)}`
                      : event.locationStatus === 'PENDING'
                        ? 'Location is being captured…'
                        : 'Location was not available. Call the patient and ask for their location.'}
                  </p>
                  {event.latitude != null && event.longitude != null ? (
                    <p className="mt-1 text-xs text-muted">
                      {event.latitude.toFixed(5)}, {event.longitude.toFixed(5)}
                      {event.accuracyMeters != null && event.accuracyMeters > 0 ? ` · accuracy about ${Math.round(event.accuracyMeters)} m` : ''}
                    </p>
                  ) : null}
                  {event.googleMapsUrl ? (
                    <a href={event.googleMapsUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-teal">
                      <MapPin className="h-4 w-4" /> Open Google Maps <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : null}
                </div>
                <div className="rounded-lg border border-border bg-page p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Contact</p>
                  {event.patientPhone ? (
                    <a href={`tel:${event.patientPhone}`} className="mt-2 inline-flex items-center gap-2 rounded-lg bg-teal px-3 py-2 text-sm font-semibold text-white">
                      <Phone className="h-4 w-4" /> Call {event.patientName}
                    </a>
                  ) : (
                    <p className="mt-2 text-sm text-muted">The patient did not share a phone number.</p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-3">
                    <a href="tel:112" className="inline-flex items-center gap-2 text-sm font-semibold text-error">
                      <Phone className="h-4 w-4" /> Call 112
                    </a>
                    <a href="tel:108" className="inline-flex items-center gap-2 text-sm font-semibold text-error">
                      <Phone className="h-4 w-4" /> Call Ambulance (108)
                    </a>
                  </div>
                </div>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Nearest hospital (Google Places)</p>
                  {event.nearestHospitalName ? (
                    <>
                      <p className="mt-1 text-sm font-semibold text-navy">{event.nearestHospitalName}</p>
                      <p className="mt-1 text-xs text-muted">{event.nearestHospitalAddress || 'Address not returned'}</p>
                      <div className="mt-2 flex flex-wrap gap-3">
                        {event.nearestHospitalPhone ? (
                          <a href={`tel:${event.nearestHospitalPhone}`} className="inline-flex items-center gap-1 text-sm font-semibold text-teal">
                            <Phone className="h-3.5 w-3.5" /> Call hospital
                          </a>
                        ) : (
                          <p className="text-xs text-muted">Hospital phone not returned. Confirm locally.</p>
                        )}
                        {event.nearestHospitalMapsUrl ? (
                          <a href={event.nearestHospitalMapsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-teal">
                            <MapPin className="h-3.5 w-3.5" /> Hospital map <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : null}
                      </div>
                    </>
                  ) : (
                    <p className="mt-1 text-xs text-muted">
                      No hospital result is available without a location. Call the patient to ask for their location, or
                      call 112.
                    </p>
                  )}
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Verified ambulance contact</p>
                  {event.ambulancePhone ? (
                    <>
                      <p className="mt-1 text-sm font-semibold text-navy">{event.ambulanceName || 'Verified directory contact'}</p>
                      <a href={`tel:${event.ambulancePhone}`} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-teal">
                        <Phone className="h-3.5 w-3.5" /> Call {event.ambulancePhone}
                      </a>
                      <p className="mt-1 text-xs text-muted">Last verified {formatDate(event.ambulanceLastVerifiedAt)}</p>
                    </>
                  ) : (
                    <p className="mt-1 text-xs text-muted">
                      Local ambulance matching needs a location. Call 108 or 112 now.
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-4 rounded-lg border border-border p-3 text-xs text-muted">
                <p className="font-semibold text-navy">Notification status</p>
                <p className="mt-1">SMS: {event.smsStatusMessage}</p>
                <p className="mt-2">This link expires {formatDate(event.expiresAt)}. Only limited event details are shown.</p>
              </div>

            </Card>

            <Alert variant="warning" title="What this link does not do">
              Medicare AI has not dispatched an ambulance and cannot confirm that anyone has been notified. Call the
              patient and local emergency services directly.
            </Alert>

            <Card className="flex items-start gap-3 p-4 text-sm text-body">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
              <p>{event.disclaimer}</p>
            </Card>
          </>
        ) : null}

        <p className="flex items-center justify-center gap-1.5 text-xs text-muted">
          <AlertTriangle className="h-3.5 w-3.5" /> Emergency information is time-limited and should be handled privately.
        </p>
      </div>
    </div>
  );
}
