'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ambulance,
  Copy,
  ExternalLink,
  MapPin,
  MessageCircle,
  Phone,
  ShieldAlert,
  Siren,
} from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { apiFetch, ApiError } from '@/lib/api';
import type {
  AmbulanceList,
  AmbulanceService,
  EmergencyEvent,
  EmergencyEventList,
  EmergencyPlaceLookup,
  EmergencyProfileResponse,
} from '@/lib/types';

function digits(phone: string): string {
  return phone.replace(/[^\d]/g, '');
}

function formatDate(value: string | null | undefined): string {
  if (!value) return 'Not recorded';
  try {
    return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
  } catch {
    return value;
  }
}

function whatsappHref(event: EmergencyEvent): string {
  const message = [
    `Emergency alert from ${event.patientName}.`,
    event.googleMapsUrl ? `Location: ${event.googleMapsUrl}` : 'Location is unavailable.',
    event.formattedAddress ? `Address: ${event.formattedAddress}` : '',
    `Time: ${formatDate(event.createdAt)}`,
    event.accuracyMeters != null ? `Accuracy: about ${Math.round(event.accuracyMeters)} m` : '',
    'Please call me or arrange help. This message was prepared by Medicare AI; press Send to deliver it.',
  ]
    .filter(Boolean)
    .join('\n');
  return `https://wa.me/${digits(event.helperWhatsApp)}?text=${encodeURIComponent(message)}`;
}

function statusClass(status: string): string {
  if (status === 'ACTIVE') return 'bg-error-bg text-error';
  if (status === 'CANCELLED') return 'bg-warning-bg text-warning';
  return 'bg-page text-muted';
}

export default function EmergencyPage() {
  const [data, setData] = useState<EmergencyProfileResponse | null>(null);
  const [events, setEvents] = useState<EmergencyEvent[]>([]);
  const [active, setActive] = useState<EmergencyEvent | null>(null);
  const [hospitals, setHospitals] = useState<EmergencyPlaceLookup | null>(null);
  const [ambulances, setAmbulances] = useState<AmbulanceService[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sosLoading, setSosLoading] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [form, setForm] = useState({
    helperName: '',
    helperPhone: '',
    helperWhatsApp: '',
    relationship: '',
    patientPhone: '',
    consentConfirmed: false,
  });

  useEffect(() => {
    Promise.all([
      apiFetch<EmergencyProfileResponse>('/emergency/profile'),
      apiFetch<EmergencyEventList>('/emergency/events'),
      apiFetch<AmbulanceList>('/emergency/ambulances'),
    ])
      .then(([profile, history, ambulanceData]) => {
        setData(profile);
        setEvents(history.items);
        setActive(history.items.find((item) => item.status === 'ACTIVE') ?? null);
        setAmbulances(ambulanceData.items);
        if (profile.profile) {
          setForm({
            helperName: profile.profile.helperName,
            helperPhone: profile.profile.helperPhone,
            helperWhatsApp: profile.profile.helperWhatsApp,
            relationship: profile.profile.relationship,
            patientPhone: profile.profile.patientPhone,
            consentConfirmed: profile.profile.consentConfirmed,
          });
        }
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Emergency settings could not be loaded.'))
      .finally(() => setLoading(false));
  }, []);

  const hasProfile = !!data?.profile;
  const pushLabel = data?.pushConfigured
    ? 'Push is configured, but a helper must also register a Medicare device.'
    : 'Automatic push is not configured. Call or use WhatsApp; the app has not notified anyone automatically.';

  async function saveProfile() {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const profile = await apiFetch<EmergencyProfileResponse['profile']>('/emergency/profile', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      setData((current) => (current ? { ...current, profile } : current));
      setEditing(false);
      setNotice('Emergency helper saved.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Emergency settings could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  function captureLocation(): Promise<{
    latitude: number;
    longitude: number;
    accuracyMeters?: number;
    capturedAt: string;
    source: string;
  } | null> {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(null);
    setLocating(true);
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setLocating(false);
          resolve({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracyMeters: position.coords.accuracy,
            capturedAt: new Date().toISOString(),
            source: 'browser-geolocation',
          });
        },
        () => {
          setLocating(false);
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 },
      );
    });
  }

  async function activateSos() {
    if (!hasProfile) {
      setEditing(true);
      setError('Set up a helper and confirm their consent before activating SOS.');
      return;
    }
    setSosLoading(true);
    setError('');
    setNotice('');
    const location = await captureLocation();
    if (!location) {
      setNotice('Location permission was unavailable. The emergency event will still be created; call 112 or your helper.');
    }
    try {
      const event = await apiFetch<EmergencyEvent>('/emergency/events', {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify(location ? { location } : {}),
      });
      setActive(event);
      setEvents((current) => [event, ...current.filter((item) => item.id !== event.id)]);
      setHospitals(null);
      if (event.latitude != null && event.longitude != null) {
        apiFetch<EmergencyPlaceLookup>(`/emergency/events/${event.id}/hospitals`)
          .then(setHospitals)
          .catch(() =>
            setHospitals({
              available: false,
              source: 'google_places',
              hospitals: [],
              message: 'Hospital lookup is unavailable. Use the Google Maps link or call 112.',
            }),
          );
      }
      apiFetch<AmbulanceList>(`/emergency/ambulances?eventId=${event.id}`)
        .then((result) => setAmbulances(result.items))
        .catch(() => undefined);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'SOS could not be created. Call 112 if this is a real emergency.');
    } finally {
      setSosLoading(false);
    }
  }

  async function cancelEvent() {
    if (!active) return;
    setCancelling(true);
    setError('');
    try {
      const event = await apiFetch<EmergencyEvent>(`/emergency/events/${active.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'False alarm' }),
      });
      setActive(null);
      setEvents((current) => current.map((item) => (item.id === event.id ? event : item)));
      setNotice('Emergency event cancelled. Tell your helper directly; automatic cancellation updates are not configured.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The event could not be cancelled.');
    } finally {
      setCancelling(false);
    }
  }

  async function copyHelperLink() {
    if (!active?.helperUrl) return;
    try {
      await navigator.clipboard.writeText(active.helperUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Copy failed. Select and copy the link manually.');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Emergency SOS"
        description="Share an alert and location with a trusted helper, call 112, and find nearby hospitals and verified ambulance contacts."
        actions={
          <a
            href="tel:112"
            className="inline-flex items-center gap-2 rounded-lg bg-error px-4 py-2.5 text-sm font-semibold text-white hover:bg-error/90"
          >
            <Phone className="h-4 w-4" /> Call 112
          </a>
        }
      />

      <Alert variant="warning" title="This is not a dispatch service">
        Medicare AI cannot guarantee that help has been sent, an ambulance is available, or a hospital has capacity.
        For a real emergency, call 112. Automatic push is not configured in this environment; call or use WhatsApp.
      </Alert>

      {error ? <Alert variant="error" title="Something needs attention">{error}</Alert> : null}
      {notice ? <Alert variant="info">{notice}</Alert> : null}

      {loading ? (
        <Card className="p-6 text-sm text-muted">Loading emergency settings…</Card>
      ) : (
        <>
          <Card className="overflow-hidden border-error/20">
            <div className="flex flex-col gap-4 bg-error-bg/50 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2 text-error">
                  <Siren className="h-5 w-5" />
                  <h2 className="text-lg font-semibold">Activate SOS</h2>
                </div>
                <p className="mt-1 text-sm text-body">
                  Creates a timestamped event first, then tries to capture your location and prepare a helper link.
                </p>
              </div>
              <Button variant="danger" onClick={activateSos} loading={sosLoading} disabled={locating} className="min-w-40">
                <ShieldAlert className="h-4 w-4" />
                {locating ? 'Finding location…' : active ? 'SOS again' : 'Activate SOS'}
              </Button>
            </div>
          </Card>

          {active ? (
            <Card className="border-error/30 p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(active.status)}`}>
                      {active.status}
                    </span>
                    <span className="text-xs text-muted">Event {active.publicId}</span>
                    <span className="text-xs text-muted">{formatDate(active.createdAt)}</span>
                  </div>
                  <h2 className="mt-2 text-lg font-semibold text-navy">Help is one tap away</h2>
                  <p className="mt-1 text-sm text-body">{active.notificationMessage}</p>
                </div>
                <Button variant="secondary" onClick={cancelEvent} loading={cancelling}>
                  Cancel SOS
                </Button>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div className="rounded-lg border border-border bg-page p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Location</p>
                  <p className="mt-1 text-sm text-body">
                    {active.locationStatus === 'CAPTURED'
                      ? active.formattedAddress || `${active.latitude?.toFixed(5)}, ${active.longitude?.toFixed(5)}`
                      : 'Location unavailable'}
                  </p>
                  {active.accuracyMeters != null ? (
                    <p className="mt-1 text-xs text-muted">Accuracy about {Math.round(active.accuracyMeters)} m</p>
                  ) : null}
                  {active.googleMapsUrl ? (
                    <a href={active.googleMapsUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-teal">
                      Open Google Maps <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : null}
                </div>
                <div className="rounded-lg border border-border bg-page p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Helper</p>
                  <p className="mt-1 text-sm font-medium text-navy">{active.helperName}</p>
                  <p className="text-xs text-muted">{active.helperPhone}</p>
                  <a href={`tel:${active.helperPhone}`} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-teal">
                    <Phone className="h-3.5 w-3.5" /> Call helper
                  </a>
                </div>
                <div className="rounded-lg border border-border bg-page p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">WhatsApp fallback</p>
                  <a href={whatsappHref(active)} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-teal">
                    <MessageCircle className="h-3.5 w-3.5" /> Open WhatsApp
                  </a>
                  <p className="mt-1 text-xs text-muted">A pre-filled message opens. You must press Send.</p>
                </div>
              </div>

              {active.helperUrl ? (
                <div className="mt-4 rounded-lg border border-teal/30 bg-teal-soft/50 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-teal-dark">Helper link</p>
                  <p className="mt-1 break-all text-xs text-body">{active.helperUrl}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button variant="secondary" onClick={copyHelperLink}>
                      <Copy className="h-3.5 w-3.5" /> {copied ? 'Copied' : 'Copy link'}
                    </Button>
                    <a href={active.helperUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-border bg-white px-3 py-2 text-sm font-semibold text-navy hover:bg-page">
                      Open helper view <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                  <p className="mt-2 text-xs text-muted">The link expires in 24 hours and only shows the limited emergency view.</p>
                </div>
              ) : null}

              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <a href="tel:112" className="inline-flex items-center justify-center gap-2 rounded-lg bg-error px-4 py-2.5 text-sm font-semibold text-white hover:bg-error/90">
                  <Phone className="h-4 w-4" /> Call 112
                </a>
                <a href={`tel:${active.helperPhone}`} className="inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-semibold text-navy hover:bg-page">
                  <Phone className="h-4 w-4" /> Call helper
                </a>
              </div>
            </Card>
          ) : null}

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-navy">Emergency helper</h2>
                  <p className="mt-1 text-sm text-muted">Only you can see these details.</p>
                </div>
                {hasProfile && !editing ? (
                  <Button variant="secondary" onClick={() => setEditing(true)}>Edit</Button>
                ) : null}
              </div>

              {hasProfile && !editing ? (
                <div className="mt-4 space-y-2 text-sm">
                  <p><span className="font-medium text-navy">Helper:</span> {data?.profile?.helperName}</p>
                  <p><span className="font-medium text-navy">Phone:</span> {data?.profile?.helperPhone}</p>
                  <p><span className="font-medium text-navy">WhatsApp:</span> {data?.profile?.helperWhatsApp}</p>
                  <p><span className="font-medium text-navy">Relationship:</span> {data?.profile?.relationship || 'Not provided'}</p>
                  <p><span className="font-medium text-navy">Your phone:</span> {data?.profile?.patientPhone || 'Not provided'}</p>
                  <p className="text-xs text-muted">Consent recorded {formatDate(data?.profile?.consentConfirmedAt)}</p>
                  <p className="rounded-lg bg-page p-3 text-xs text-body">{pushLabel}</p>
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  <label className="block text-sm font-medium text-navy">
                    Helper name
                    <input value={form.helperName} onChange={(event) => setForm({ ...form, helperName: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm" placeholder="Asha Sharma" />
                  </label>
                  <label className="block text-sm font-medium text-navy">
                    Helper phone
                    <input value={form.helperPhone} onChange={(event) => setForm({ ...form, helperPhone: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm" placeholder="+919876543210" />
                  </label>
                  <label className="block text-sm font-medium text-navy">
                    Helper WhatsApp (optional)
                    <input value={form.helperWhatsApp} onChange={(event) => setForm({ ...form, helperWhatsApp: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm" placeholder="Same as phone if blank" />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm font-medium text-navy">
                      Relationship
                      <input value={form.relationship} onChange={(event) => setForm({ ...form, relationship: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm" placeholder="Family" />
                    </label>
                    <label className="block text-sm font-medium text-navy">
                      Your phone (optional)
                      <input value={form.patientPhone} onChange={(event) => setForm({ ...form, patientPhone: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm" placeholder="+919876543210" />
                    </label>
                  </div>
                  <label className="flex items-start gap-2 rounded-lg border border-border bg-page p-3 text-sm text-body">
                    <input type="checkbox" checked={form.consentConfirmed} onChange={(event) => setForm({ ...form, consentConfirmed: event.target.checked })} className="mt-0.5" />
                    <span>My helper has agreed to be contacted and receive emergency alerts from me.</span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button onClick={saveProfile} loading={saving} disabled={!form.helperName.trim() || !form.helperPhone.trim() || !form.consentConfirmed}>
                      Save helper
                    </Button>
                    {hasProfile ? <Button variant="ghost" onClick={() => setEditing(false)}>Cancel</Button> : null}
                  </div>
                </div>
              )}
            </Card>

            <Card className="p-5">
              <h2 className="text-base font-semibold text-navy">Verified ambulance contacts</h2>
              <p className="mt-1 text-sm text-muted">Directory entries only. Medicare AI does not dispatch ambulances.</p>
              <div className="mt-3 space-y-2">
                {ambulances.length ? ambulances.map((service) => (
                  <div key={service.id} className="rounded-lg border border-border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-navy">{service.name}</p>
                        <p className="text-xs text-muted">{service.city}{service.isDemo ? ' · Demo/test record' : ''}</p>
                      </div>
                      <a href={`tel:${service.phone}`} className="inline-flex items-center gap-1 rounded-lg bg-teal-soft px-3 py-1.5 text-sm font-semibold text-teal-dark">
                        <Phone className="h-3.5 w-3.5" /> Call {service.displayPhone}
                      </a>
                    </div>
                    {service.notes ? <p className="mt-2 text-xs leading-relaxed text-muted">{service.notes}</p> : null}
                  </div>
                )) : <p className="text-sm text-muted">No verified ambulance contacts are available for this area.</p>}
              </div>
              <div className="mt-3">
                <a href="tel:108" className="inline-flex items-center gap-2 text-sm font-semibold text-teal">
                  <Ambulance className="h-4 w-4" /> Call 108
                </a>
              </div>
            </Card>
          </div>

          {active ? (
            <Card className="p-5">
              <h2 className="text-base font-semibold text-navy">Nearby hospitals (Google Maps)</h2>
              <p className="mt-1 text-sm text-muted">Google Places results only. Phone numbers and hours are shown only when the provider returns them.</p>
              {hospitals == null ? (
                <p className="mt-3 text-sm text-muted">Hospital lookup will appear after a location is captured.</p>
              ) : hospitals.available ? (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {(hospitals.hospitals ?? []).map((hospital) => (
                    <div key={hospital.id} className="rounded-lg border border-border p-3">
                      <p className="text-sm font-semibold text-navy">{hospital.name}</p>
                      <p className="mt-1 text-xs text-muted">{hospital.address || 'Address not provided'}</p>
                      {hospital.phone ? <p className="mt-1 text-xs text-body">Phone: {hospital.phone}</p> : <p className="mt-1 text-xs text-muted">Phone not provided</p>}
                      <div className="mt-2 flex flex-wrap gap-2">
                        {hospital.phone ? <a href={`tel:${hospital.phone}`} className="text-xs font-semibold text-teal">Call</a> : null}
                        {hospital.mapsUrl ? <a href={hospital.mapsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-teal">Google Maps <ExternalLink className="h-3 w-3" /></a> : null}
                      </div>
                    </div>
                  ))}
                  {(hospitals.hospitals ?? []).length === 0 ? <p className="text-sm text-muted">No hospital results were returned.</p> : null}
                </div>
              ) : (
                <Alert variant="warning" className="mt-3">{hospitals.message || 'Hospital lookup is unavailable.'}</Alert>
              )}
              {active.googleMapsUrl ? <a href={active.googleMapsUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-teal"><MapPin className="h-4 w-4" /> Open your location in Google Maps</a> : null}
            </Card>
          ) : null}

          <Card className="p-5">
            <h2 className="text-base font-semibold text-navy">Emergency history</h2>
            {events.length ? (
              <div className="mt-3 divide-y divide-border">
                {events.map((event) => (
                  <div key={event.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-sm font-medium text-navy">{event.publicId} · {formatDate(event.createdAt)}</p>
                      <p className="text-xs text-muted">{event.locationStatus === 'CAPTURED' ? event.formattedAddress || 'Location captured' : 'Location unavailable'} · {event.helperName}</p>
                    </div>
                    <span className={`w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(event.status)}`}>{event.status}</span>
                  </div>
                ))}
              </div>
            ) : <p className="mt-3 text-sm text-muted">No emergency events yet.</p>}
          </Card>
        </>
      )}

      <Card className="flex items-start gap-3 border-warning/30 bg-warning-bg p-4 text-sm text-warning">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p>If you are in immediate danger, call 112 now. Do not wait for this page, a helper, or an ambulance directory entry.</p>
      </Card>
    </div>
  );
}
