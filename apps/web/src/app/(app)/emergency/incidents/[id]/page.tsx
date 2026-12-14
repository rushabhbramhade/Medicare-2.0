'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { AlertTriangle, Ambulance, Bell, ExternalLink, MapPin, Phone } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { apiFetch, ApiError } from '@/lib/api';
import type { HelperEmergencyIncident } from '@/lib/types';

function formatDate(value: string | null | undefined): string {
  if (!value) return 'Not recorded';
  try {
    return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
  } catch {
    return value;
  }
}

export default function HelperIncidentPage() {
  const params = useParams<{ id: string }>();
  const id = typeof params.id === 'string' ? params.id : '';
  const [incident, setIncident] = useState<HelperEmergencyIncident | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) return;
    let active = true;
    const load = () =>
      apiFetch<HelperEmergencyIncident>(`/emergency/incidents/${encodeURIComponent(id)}`)
        .then((data) => {
          if (active) setIncident(data);
        })
        .catch((err) => {
          if (active) setError(err instanceof ApiError ? err.message : 'The emergency details could not be loaded.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    void load();
    const timer = window.setInterval(load, 10_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [id]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Emergency alert"
        description="This view is limited to the patient who created the alert, an admin, or a helper whose account phone matches the saved helper phone."
        actions={
          <a href="tel:112" className="inline-flex items-center gap-2 rounded-lg bg-error px-4 py-2.5 text-sm font-semibold text-white hover:bg-error/90">
            <Phone className="h-4 w-4" /> Call 112
          </a>
        }
      />

      {error ? <Alert variant="error" title="Alert unavailable">{error}</Alert> : null}

      {loading ? (
        <Card className="p-6 text-sm text-muted">Loading emergency details…</Card>
      ) : incident ? (
        <>
          <Card className={`p-5 ${incident.status === 'ACTIVE' ? 'border-error/30' : 'border-border'}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${incident.status === 'ACTIVE' ? 'bg-error-bg text-error' : 'bg-page text-muted'}`}>
                {incident.status}
              </span>
              <span className="text-xs text-muted">Event {incident.publicId}</span>
              <span className="text-xs text-muted">{formatDate(incident.createdAt)}</span>
            </div>
            <h1 className="mt-3 text-2xl font-bold text-navy">{incident.patientName} needs help</h1>
            <p className="mt-2 text-sm leading-relaxed text-body">
              {incident.status === 'ACTIVE'
                ? 'Call the patient, use the map link, and contact emergency services if needed.'
                : 'This emergency event is no longer active. Confirm directly with the patient.'}
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border bg-page p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Location</p>
                <p className="mt-1 text-sm text-body">
                  {incident.locationStatus === 'CAPTURED'
                    ? incident.formattedAddress || `${incident.latitude?.toFixed(5)}, ${incident.longitude?.toFixed(5)}`
                    : 'Location was not available'}
                </p>
                {incident.accuracyMeters != null ? <p className="mt-1 text-xs text-muted">Accuracy about {Math.round(incident.accuracyMeters)} m</p> : null}
                {incident.googleMapsUrl ? (
                  <a href={incident.googleMapsUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-teal">
                    <MapPin className="h-4 w-4" /> Open Google Maps <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : null}
              </div>
              <div className="rounded-lg border border-border bg-page p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Contact</p>
                <div className="mt-2 flex flex-col items-start gap-2">
                  {incident.patientPhone ? (
                    <a href={`tel:${incident.patientPhone}`} className="inline-flex max-w-full items-center gap-2 rounded-lg bg-teal px-3 py-2 text-sm font-semibold text-white">
                      <Phone className="h-4 w-4 shrink-0" /> <span className="truncate">Call {incident.patientName}</span>
                    </a>
                  ) : (
                    <p className="text-sm text-muted">The patient did not share a phone number.</p>
                  )}
                  <a href="tel:112" className="inline-flex items-center gap-2 text-sm font-semibold text-error">
                    <Phone className="h-4 w-4" /> Call 112
                  </a>
                </div>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Nearest hospital</p>
                {incident.nearestHospitalName ? (
                  <>
                    <p className="mt-1 text-sm font-semibold text-navy">{incident.nearestHospitalName}</p>
                    <p className="mt-1 text-xs text-muted">{incident.nearestHospitalAddress || 'Address not returned'}</p>
                    <p className="mt-1 text-xs text-body">
                      {incident.nearestHospitalPhone ? `Phone: ${incident.nearestHospitalPhone}` : 'Hospital phone not returned'}
                      {incident.nearestHospitalDistanceMeters != null ? ` · about ${(incident.nearestHospitalDistanceMeters / 1000).toFixed(1)} km` : ''}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {incident.nearestHospitalPhone ? <a href={`tel:${incident.nearestHospitalPhone}`} className="text-xs font-semibold text-teal">Call hospital</a> : null}
                      {incident.nearestHospitalMapsUrl ? <a href={incident.nearestHospitalMapsUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold text-teal">Google Maps</a> : null}
                    </div>
                  </>
                ) : (
                  <p className="mt-1 text-xs text-muted">Hospital lookup is unavailable. Call 112.</p>
                )}
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Ambulance contact</p>
                {incident.ambulanceName ? (
                  <>
                    <p className="mt-1 text-sm font-semibold text-navy">{incident.ambulanceName}</p>
                    <p className="mt-1 text-xs text-muted">Last verified {formatDate(incident.ambulanceLastVerifiedAt)}</p>
                    {incident.ambulancePhone ? (
                      <a href={`tel:${incident.ambulancePhone}`} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-teal">
                        <Ambulance className="h-4 w-4" /> Call {incident.ambulancePhone}
                      </a>
                    ) : null}
                  </>
                ) : (
                  <p className="mt-1 text-xs text-muted">No verified ambulance contact is available. Call 108 or 112.</p>
                )}
              </div>
            </div>

            <div className="mt-4 rounded-lg border border-border p-3">
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
                <Bell className="h-3.5 w-3.5" /> Notification status
              </p>
              <p className="mt-1 text-sm text-body">{incident.smsStatusMessage || incident.notificationMessage}</p>
              <p className="mt-1 text-xs text-muted">
                Provider acceptance is not delivery. Call the patient to confirm.
              </p>
            </div>

            <div className="mt-4 grid gap-2 sm:grid-cols-3">
              <a href="tel:112" className="inline-flex items-center justify-center gap-2 rounded-lg bg-error px-4 py-2.5 text-sm font-semibold text-white hover:bg-error/90">
                <Phone className="h-4 w-4" /> Call 112
              </a>
              {incident.patientPhone ? (
                <a href={`tel:${incident.patientPhone}`} className="inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-semibold text-navy hover:bg-page">
                  <Phone className="h-4 w-4" /> Call patient
                </a>
              ) : null}
              <a href="tel:108" className="inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-semibold text-navy hover:bg-page">
                <Ambulance className="h-4 w-4" /> Call 108
              </a>
            </div>
          </Card>

          <Card className="flex items-start gap-3 border-warning/30 bg-warning-bg p-4 text-sm text-warning">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{incident.disclaimer}</p>
          </Card>
        </>
      ) : null}
    </div>
  );
}
