'use client';

import { useEffect, useState } from 'react';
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

  useEffect(() => {
    if (!token) {
      setError('This emergency link is invalid.');
      setLoading(false);
      return;
    }
    const base = process.env.NEXT_PUBLIC_API_BASE || '/backend';
    fetch(`${base}/emergency/share/${encodeURIComponent(token)}`)
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(data?.message || 'This emergency link is invalid or has expired.');
        }
        setEvent(data as SharedEmergencyEvent);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'This emergency link is invalid or has expired.'))
      .finally(() => setLoading(false));
  }, [token]);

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
            <Card className={`p-5 ${event.status === 'ACTIVE' ? 'border-error/30' : 'border-border'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${event.status === 'ACTIVE' ? 'bg-error-bg text-error' : 'bg-page text-muted'}`}>
                  {event.status}
                </span>
                <span className="text-xs text-muted">Event {event.publicId}</span>
                <span className="text-xs text-muted">{formatDate(event.createdAt)}</span>
              </div>
              <h1 className="mt-3 text-2xl font-bold text-navy">{event.patientName} needs help</h1>
              <p className="mt-2 text-sm leading-relaxed text-body">
                {event.status === 'ACTIVE'
                  ? 'This is a shared emergency alert. Call the patient, use the map link, and contact emergency services if needed.'
                  : 'This emergency event is no longer active. Confirm directly with the patient.'}
              </p>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-border bg-page p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Location</p>
                  <p className="mt-1 text-sm text-body">
                    {event.locationStatus === 'CAPTURED'
                      ? event.formattedAddress || `${event.latitude?.toFixed(5)}, ${event.longitude?.toFixed(5)}`
                      : 'Location was not available'}
                  </p>
                  {event.accuracyMeters != null ? <p className="mt-1 text-xs text-muted">Accuracy about {Math.round(event.accuracyMeters)} m</p> : null}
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
                  <a href="tel:112" className="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-error">
                    <Phone className="h-4 w-4" /> Call 112
                  </a>
                </div>
              </div>

              <div className="mt-4 rounded-lg border border-border p-3 text-xs text-muted">
                <p className="font-semibold text-navy">Notification status</p>
                <p className="mt-1">{event.notificationMessage}</p>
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
