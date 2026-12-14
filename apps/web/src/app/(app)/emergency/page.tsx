'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  MapPin,
  Phone,
  ShieldAlert,
  Siren,
  UserRound,
} from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { apiFetch, ApiError } from '@/lib/api';
import type { EmergencyEvent, EmergencyEventList, EmergencyProfileResponse, Profile } from '@/lib/types';

type LocationFix = {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  capturedAt: string;
  source: 'browser-geolocation' | 'last-known' | 'profile-city';
  formattedAddress?: string;
};

type GeocodeLocationResponse = {
  available: boolean;
  latitude?: number;
  longitude?: number;
  formattedAddress?: string;
  message?: string;
};

const LAST_LOCATION_KEY = 'medicare:last-location';
const LAST_LOCATION_MAX_AGE_MS = 5 * 60_000;
const LOCATION_COLLECTION_MS = 60_000;
const ACTIVE_STATUSES = ['ACTIVE', 'LOCATION_PENDING', 'CREATED'];
const SMS_PENDING = ['PENDING', 'QUEUED', 'PROCESSING', 'RETRY_PENDING'];
const SMS_SENT = ['PROVIDER_ACCEPTED', 'SENT', 'DELIVERED'];
const SMS_FAILED = [
  'UNDELIVERED',
  'FAILED_TEMPORARY',
  'FAILED_PERMANENT',
  'FAILED_CONFIGURATION',
  'BLOCKED_BY_TEST_LIMIT',
  'BLOCKED_BY_SEGMENT_LIMIT',
  'NOT_CONFIGURED',
  'UNKNOWN',
];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function formatDate(value: string | null | undefined): string {
  if (!value) return 'Not recorded';
  try {
    return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
  } catch {
    return value;
  }
}

function smsLabel(status: string): string {
  const labels: Record<string, string> = {
    PENDING: 'Preparing alert',
    QUEUED: 'Alert queued',
    PROCESSING: 'Sending alert',
    PROVIDER_ACCEPTED: 'Alert accepted by Twilio',
    SENT: 'Alert sent to carrier',
    DELIVERED: 'Alert delivered',
    DRY_RUN: 'Dry run - SMS not sent',
    BLOCKED_BY_TEST_LIMIT: 'SMS blocked by test limits',
    BLOCKED_BY_SEGMENT_LIMIT: 'SMS blocked by length limit',
    FAILED_TEMPORARY: 'SMS failed temporarily',
    FAILED_PERMANENT: 'SMS failed',
    FAILED_CONFIGURATION: 'SMS configuration rejected',
    UNDELIVERED: 'SMS undelivered',
    NOT_CONFIGURED: 'SMS not configured',
    UNKNOWN: 'SMS status unknown',
    CANCELLED: 'SMS cancelled',
  };
  return labels[status] || status;
}

function smsTone(status: string): string {
  if (status === 'DELIVERED') return 'bg-success-bg text-success';
  if (SMS_SENT.includes(status) || SMS_PENDING.includes(status)) return 'bg-teal-soft text-teal-dark';
  if (status === 'DRY_RUN') return 'bg-warning-bg text-warning';
  return 'bg-error-bg text-error';
}

function locationErrorMessage(error: GeolocationPositionError): string {
  if (error.code === error.PERMISSION_DENIED) {
    return 'Location permission was denied.';
  }
  if (error.code === error.POSITION_UNAVAILABLE) {
    return 'Your current location is unavailable.';
  }
  if (error.code === error.TIMEOUT) {
    return 'Getting your location timed out.';
  }
  return 'Your current location could not be obtained.';
}

export default function EmergencyPage() {
  const [data, setData] = useState<EmergencyProfileResponse | null>(null);
  const [active, setActive] = useState<EmergencyEvent | null>(null);
  const [loading, setLoading] = useState(true);
  const [activating, setActivating] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [locationWarning, setLocationWarning] = useState('');
  const [locationWarningTitle, setLocationWarningTitle] = useState('Location unavailable');
  const [permissionWarning, setPermissionWarning] = useState('');
  const [stageMessage, setStageMessage] = useState('');
  const [retryingSms, setRetryingSms] = useState(false);
  const [copied, setCopied] = useState(false);
  const activatingRef = useRef(false);
  const preflightLocationRef = useRef<LocationFix | null>(null);
  const [form, setForm] = useState({
    helperName: '',
    helperPhone: '',
    patientPhone: '',
    consentConfirmed: false,
  });

  useEffect(() => {
    Promise.all([
      apiFetch<EmergencyProfileResponse>('/emergency/profile'),
      apiFetch<EmergencyEventList>('/emergency/events'),
    ])
      .then(([profile, history]) => {
        setData(profile);
        setActive(history.items.find((item) => ACTIVE_STATUSES.includes(item.status)) ?? null);
        if (profile.profile) {
          setForm({
            helperName: profile.profile.helperName,
            helperPhone: profile.profile.helperPhone,
            patientPhone: profile.profile.patientPhone,
            consentConfirmed: profile.profile.consentConfirmed,
          });
        }
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Emergency SOS could not be loaded.'))
      .finally(() => setLoading(false));
  }, []);

  const hasProfile = !!data?.profile;
  const helperPhone = data?.profile?.helperPhone || '';
  const helperName = data?.profile?.helperName || 'your helper';
  const smsReady = !!data?.smsStatus.enabled && !!data?.smsStatus.configured && !data?.smsStatus.dryRun;

  const refreshActive = useCallback(async (id: string) => {
    const fresh = await apiFetch<EmergencyEvent>(`/emergency/events/${id}`);
    setActive((current) =>
      current && current.id === fresh.id
        ? { ...fresh, helperUrl: current.helperUrl || fresh.helperUrl }
        : fresh,
    );
  }, []);

  useEffect(() => {
    if (!active || !ACTIVE_STATUSES.includes(active.status)) return;
    const finished = !SMS_PENDING.includes(active.smsStatus) && active.locationStatus !== 'PENDING';
    if (finished) return;
    const timer = window.setInterval(() => {
      void refreshActive(active.id).catch(() => undefined);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [active?.id, active?.status, active?.smsStatus, active?.locationStatus, refreshActive]);

  useEffect(() => {
    if (!active) return;
    const status = active.smsStatus;
    if (SMS_SENT.includes(status)) {
      setStageMessage(
        status === 'DELIVERED'
          ? 'Emergency alert delivered to your helper.'
          : 'Emergency alert sent successfully. Twilio accepted it; delivery confirmation is pending.',
      );
      return;
    }
    if (status === 'DRY_RUN') {
      setStageMessage('Dry-run mode: the emergency SMS was simulated and not sent.');
      return;
    }
    if (SMS_FAILED.includes(status)) {
      setStageMessage('The emergency alert could not be sent. Use Retry SMS or call 112.');
      return;
    }
    if (active.locationStatus === 'PENDING') {
      setStageMessage('Getting your current location...');
      return;
    }
    if (active.locationStatus === 'CAPTURED' && !active.nearestHospitalName) {
      setStageMessage('Finding the nearest hospital...');
      return;
    }
    if (!SMS_PENDING.includes(status)) {
      setStageMessage('');
      return;
    }
    setStageMessage(
      active.nearestHospitalName || active.locationStatus === 'UNAVAILABLE'
        ? 'Sending emergency SMS to your helper...'
        : 'Preparing emergency information...',
    );
  }, [active]);

  async function saveProfile() {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const profile = await apiFetch<EmergencyProfileResponse['profile']>('/emergency/profile', {
        method: 'PUT',
        body: JSON.stringify({ ...form, relationship: '' }),
      });
      setData((current) => (current ? { ...current, profile } : current));
      setEditing(false);
      setNotice('Emergency helper saved. Activate SOS to send the alert.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The emergency helper could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  function readLastKnownLocation(): LocationFix | null {
    try {
      const raw = window.localStorage.getItem(LAST_LOCATION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<LocationFix>;
      const latitude = Number(parsed.latitude);
      const longitude = Number(parsed.longitude);
      const captured = new Date(String(parsed.capturedAt || '')).getTime();
      if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180 ||
        !Number.isFinite(captured) ||
        Date.now() - captured > LAST_LOCATION_MAX_AGE_MS
      ) {
        window.localStorage.removeItem(LAST_LOCATION_KEY);
        return null;
      }
      return {
        latitude,
        longitude,
        accuracyMeters: Math.max(0, Number(parsed.accuracyMeters) || 0),
        capturedAt: new Date(captured).toISOString(),
        source: 'last-known',
      };
    } catch {
      return null;
    }
  }

  function rememberLocation(location: LocationFix) {
    try {
      window.localStorage.setItem(LAST_LOCATION_KEY, JSON.stringify(location));
    } catch {
      // Storage can be blocked; the current location still works for this SOS.
    }
  }

  function requestPosition(timeoutMs: number, highAccuracy: boolean): Promise<LocationFix> {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return Promise.reject(new Error('This browser does not support location.'));
    }
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          resolve({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracyMeters: position.coords.accuracy,
            capturedAt: new Date().toISOString(),
            source: 'browser-geolocation',
          });
        },
        (positionError) =>
          reject(Object.assign(new Error(locationErrorMessage(positionError)), { code: positionError.code })),
        { enableHighAccuracy: highAccuracy, timeout: timeoutMs, maximumAge: highAccuracy ? 0 : 60_000 },
      );
    });
  }

  function startLocationPreflight() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    preflightLocationRef.current = null;
    setPermissionWarning('');
    void requestPosition(15_000, true)
      .then((location) => {
        preflightLocationRef.current = location;
        rememberLocation(location);
      })
      .catch((error) => {
        if ((error as { code?: number }).code === 1) {
          setPermissionWarning(
            'Location permission was not allowed. Allow location for this site in your browser, then click SOS Again. If you cannot, the SOS will still be sent after 60 seconds using your saved city.',
          );
        }
      });
  }

  async function getFreshLocation(): Promise<LocationFix> {

    setStageMessage('Collecting emergency details... up to 60 seconds.');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      const cached = readLastKnownLocation();
      if (cached) return cached;
      throw new Error('This browser does not support location.');
    }
    if (preflightLocationRef.current) {
      const location = preflightLocationRef.current;
      preflightLocationRef.current = null;
      if (Date.now() - new Date(location.capturedAt).getTime() < 2 * 60_000) return location;
    }
    const deadline = Date.now() + LOCATION_COLLECTION_MS;
    let lastError: Error | null = null;
    let attempt = 0;
    while (Date.now() < deadline) {
      const remainingMs = deadline - Date.now();
      const timeoutMs = Math.min(attempt === 0 ? 10_000 : 12_000, Math.max(1_000, remainingMs));
      try {
        // Desktops without GPS often fail high-accuracy requests but return a
        // coarse network fix, so later attempts deliberately relax accuracy.
        const location = await requestPosition(timeoutMs, attempt === 0);
        rememberLocation(location);
        return location;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error('Your current location could not be obtained.');
        const code = (error as { code?: number }).code;
        const remainingSec = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
        setStageMessage(
          code === 1
            ? `Location permission is blocked. Allow location in your browser; retrying for ${remainingSec}s...`
            : `Collecting emergency details... ${remainingSec}s remaining.`,
        );
        await sleep(code === 1 ? 2_000 : 1_000);
        attempt += 1;
      }
    }
    const cached = readLastKnownLocation();
    if (cached) return cached;
    const profileLocation = await getProfileCityLocation();
    if (profileLocation) return profileLocation;
    throw lastError ?? new Error('Your current location could not be obtained within 60 seconds.');
  }

  async function getProfileCityLocation(): Promise<LocationFix | null> {
    try {
      setStageMessage('GPS is unavailable. Using your saved city for an approximate location...');
      const profile = await apiFetch<Profile>('/profile');
      const city = profile.city?.trim();
      if (!city) return null;
      const result = await apiFetch<GeocodeLocationResponse>('/emergency/geocode', {
        method: 'POST',
        body: JSON.stringify({ query: city }),
      });
      if (!result.available || result.latitude == null || result.longitude == null) return null;
      const location: LocationFix = {
        latitude: result.latitude,
        longitude: result.longitude,
        accuracyMeters: 10_000,
        capturedAt: new Date().toISOString(),
        source: 'profile-city',
        formattedAddress: result.formattedAddress,
      };
      rememberLocation(location);
      return location;
    } catch {
      return null;
    }
  }

  async function createSosEvent(location?: LocationFix) {
    setStageMessage('Preparing emergency information...');
    const event = await apiFetch<EmergencyEvent>('/emergency/events', {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({
        reactivate: Boolean(active),
        ...(location ? { location } : { locationUnavailable: true }),
      }),
    });
    setActive(event);
    setStageMessage(location ? 'Finding the nearest hospital...' : 'Preparing emergency information...');
  }

  async function activateSos() {
    if (activatingRef.current) return;
    if (!hasProfile) {
      setEditing(true);
      setError('Set up your emergency helper before activating SOS.');
      return;
    }
    activatingRef.current = true;
    setActivating(true);
    setError('');
    setNotice('');
    setLocationWarning('');
    try {
      let location: LocationFix | null = null;
      try {
        location = await getFreshLocation();
        setPermissionWarning('');
        if (location.source === 'last-known') {
          setLocationWarningTitle('Approximate location used');
          setLocationWarning(
            'GPS is unavailable. Using your last known location from the last five minutes; accuracy may be lower.',
          );
        } else if (location.source === 'profile-city') {
          setLocationWarningTitle('Approximate location used');
          setLocationWarning(
            'GPS is unavailable. Using your saved city as an approximate location. The hospital may not be the closest to you; call 112 and share your exact location.',
          );
        }
      } catch (locationError) {
        setLocationWarningTitle('Location unavailable');
        setLocationWarning(
          `${
            locationError instanceof Error ? locationError.message : 'Your current location could not be obtained.'
          } Sending the SOS now without location; the alert will still reach your helper.`,
        );
      }
      await createSosEvent(location ?? undefined);
    } catch (err) {
      setStageMessage('');
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'SOS could not be activated. Call 112 if this is a real emergency.',
      );
    } finally {
      activatingRef.current = false;
      setActivating(false);
    }
  }

  async function retrySms() {
    if (!active) return;
    setRetryingSms(true);
    setError('');
    setNotice('');
    try {
      const updated = await apiFetch<EmergencyEvent>(`/emergency/events/${active.id}/retry-sms`, {
        method: 'POST',
      });
      setActive(updated);
      setNotice('SMS retry queued. No automatic retries will be attempted.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The SMS retry could not be queued.');
    } finally {
      setRetryingSms(false);
    }
  }

  async function cancelEvent() {
    if (!active) return;
    setCancelling(true);
    setError('');
    try {
      await apiFetch<EmergencyEvent>(`/emergency/events/${active.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'False alarm' }),
      });
      setActive(null);
      setStageMessage('');
      setLocationWarning('');
      setNotice('SOS cancelled. Tell your helper directly if they already received the link.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The SOS event could not be cancelled.');
    } finally {
      setCancelling(false);
    }
  }

  async function copyHelperLink() {
    if (!active?.helperUrl) return;
    try {
      await navigator.clipboard.writeText(active.helperUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Copy failed. Select and copy the link manually.');
    }
  }

  const progress = useMemo(() => {
    if (!active) return null;
    const locationDone = active.locationStatus !== 'PENDING';
    const locationFailed = active.locationStatus === 'UNAVAILABLE';
    const hospitalDone = !!active.nearestHospitalName;
    const linkDone = !!active.helperUrl;
    const smsDone = SMS_SENT.includes(active.smsStatus);
    const smsFailed = SMS_FAILED.includes(active.smsStatus) || active.smsStatus === 'DRY_RUN';
    const preparingDone = linkDone && (hospitalDone || locationFailed);
    return { locationDone, locationFailed, hospitalDone, linkDone, preparingDone, smsDone, smsFailed };
  }, [active]);

  const processing = activating || (!!active && (SMS_PENDING.includes(active.smsStatus) || active.locationStatus === 'PENDING'));
  const alertSent = !!active && SMS_SENT.includes(active.smsStatus);
  const dryRun = !!active && active.smsStatus === 'DRY_RUN';
  const alertFailed = !!active && SMS_FAILED.includes(active.smsStatus);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Emergency SOS"
        description="Press the button to alert your emergency contact."
        actions={
          <a href="tel:112" className="inline-flex items-center gap-2 rounded-lg bg-error px-4 py-2.5 text-sm font-semibold text-white hover:bg-error/90">
            <Phone className="h-4 w-4" /> Call 112
          </a>
        }
      />

      {error ? <Alert variant="error" title="SOS needs attention">{error}</Alert> : null}
      {permissionWarning ? <Alert variant="warning" title="Allow location">{permissionWarning}</Alert> : null}
      {locationWarning ? <Alert variant="warning" title={locationWarningTitle}>{locationWarning}</Alert> : null}
      {notice ? <Alert variant="info">{notice}</Alert> : null}

      {loading ? (
        <Card className="p-6 text-sm text-muted">Loading Emergency SOS...</Card>
      ) : (
        <>
          {hasProfile ? (
            <Card className="overflow-hidden border-error/20">
              <div className="flex flex-col gap-4 bg-error-bg/50 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="rounded-full bg-error/10 p-2 text-error">
                    <Siren className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold text-navy">Emergency SOS</h2>
                    <p className="mt-1 text-sm text-body">
                      {active
                        ? 'Press SOS Again for a new alert with fresh location and hospital details.'
                        : 'Your location, nearest hospital, and secure emergency link are prepared automatically.'}
                    </p>
                  </div>
                </div>
                <Button
                  variant="danger"
                  onClick={() => {
                    startLocationPreflight();
                    setConfirmOpen(true);
                  }}
                  loading={activating}
                  disabled={activating || processing}
                  className="min-w-40"
                >
                  <ShieldAlert className="h-4 w-4" />
                  {activating ? 'Activating...' : active ? 'SOS Again' : 'Activate SOS'}
                </Button>
              </div>
            </Card>
          ) : (
            <Card className="border-warning/30 bg-warning-bg p-5">
              <p className="text-sm font-semibold text-warning">Set up your emergency helper to use SOS.</p>
              <p className="mt-1 text-sm text-body">
                SOS needs one saved helper phone number. You can call 112 at any time.
              </p>
            </Card>
          )}

          {processing ? (
            <Card className="flex items-start gap-3 p-4">
              <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-teal" />
              <div>
                <p className="text-sm font-semibold text-navy">{stageMessage || 'Working on your emergency alert...'}</p>
                <p className="mt-1 text-xs text-muted">
                  Keep this page open. Call 112 now if you are in immediate danger.
                </p>
              </div>
            </Card>
          ) : null}

          {active ? (
            <Card className="space-y-4 p-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${smsTone(active.smsStatus)}`}>
                      {smsLabel(active.smsStatus)}
                    </span>
                    <span className="text-xs text-muted">SOS {active.publicId}</span>
                    <span className="text-xs text-muted">{formatDate(active.createdAt)}</span>
                  </div>
                  <h2 className="mt-2 text-lg font-semibold text-navy">
                    {alertSent
                      ? 'Emergency alert sent'
                      : dryRun
                        ? 'Emergency SOS active (demo SMS)'
                        : alertFailed
                          ? 'Emergency alert needs attention'
                          : 'Emergency SOS active'}
                  </h2>
                  <p className="mt-1 max-w-2xl text-sm text-body">
                    {alertSent
                      ? active.smsStatus === 'DELIVERED'
                        ? `Your helper ${helperName} has been sent the emergency link. Delivery was confirmed by Twilio.`
                        : `Twilio accepted the emergency alert for ${helperName}. Delivery confirmation is pending. Call 112 if you need immediate help.`
                      : dryRun
                        ? 'Demo mode: the emergency SMS was simulated and not sent. Share the emergency link below with your helper. Call 112 if you need immediate help.'
                        : alertFailed
                          ? active.smsStatusMessage
                          : stageMessage || 'Preparing your emergency alert...'}
                  </p>
                </div>
                <div className="flex flex-col gap-2">
                  {alertFailed || dryRun ? (
                    <Button variant="secondary" onClick={retrySms} loading={retryingSms} disabled={retryingSms}>
                      {dryRun ? 'Send SMS now' : 'Retry SMS'}
                    </Button>
                  ) : null}
                  <Button variant="secondary" onClick={cancelEvent} loading={cancelling}>
                    Cancel SOS
                  </Button>
                </div>
              </div>

              {progress ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <ProgressRow
                    done={progress.locationDone && !progress.locationFailed}
                    failed={progress.locationFailed}
                    label="Getting your current location..."
                    detail={
                      progress.locationFailed
                        ? 'Location unavailable'
                        : progress.locationDone
                          ? active.formattedAddress || `${active.latitude?.toFixed(5)}, ${active.longitude?.toFixed(5)}`
                          : 'Waiting for GPS permission...'
                    }
                  />
                  <ProgressRow
                    done={progress.hospitalDone}
                    failed={
                      !progress.hospitalDone &&
                      (progress.locationFailed || progress.smsDone || progress.smsFailed)
                    }
                    label="Finding the nearest hospital..."
                    detail={
                      progress.hospitalDone
                        ? active.nearestHospitalName || ''
                        : progress.locationFailed
                          ? 'Not available without location'
                          : progress.smsDone || progress.smsFailed
                            ? 'Hospital details unavailable'
                            : 'Looking up nearby hospitals...'
                    }
                  />
                  <ProgressRow
                    done={progress.preparingDone}
                    label="Preparing emergency information..."
                    detail={
                      progress.preparingDone
                        ? progress.locationFailed
                          ? 'Available emergency information processed'
                          : 'Patient, location and hospital information processed'
                        : 'Processing the available emergency information...'
                    }
                  />
                  <ProgressRow
                    done={progress.linkDone}
                    label="Generating secure emergency link..."
                    detail={progress.linkDone ? 'Secure emergency link ready' : 'Creating the secure link...'}
                  />
                  <ProgressRow
                    done={progress.smsDone}
                    failed={progress.smsFailed}
                    label="Sending emergency SMS to your helper..."
                    detail={smsLabel(active.smsStatus)}
                  />
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-border bg-page p-3">
                  <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
                    <UserRound className="h-3.5 w-3.5" /> Emergency contact
                  </p>
                  <p className="mt-1 text-sm font-medium text-navy">{helperName}</p>
                  {helperPhone ? (
                    <a href={`tel:${helperPhone}`} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-teal">
                      <Phone className="h-3.5 w-3.5" /> Call helper
                    </a>
                  ) : null}
                </div>
                <div className="rounded-lg border border-border bg-page p-3">
                  <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
                    <MapPin className="h-3.5 w-3.5" /> Your location
                  </p>
                  <p className="mt-1 text-sm text-body">
                    {active.locationStatus === 'CAPTURED'
                      ? active.formattedAddress || `${active.latitude?.toFixed(5)}, ${active.longitude?.toFixed(5)}`
                      : active.locationStatus === 'PENDING'
                        ? 'Getting your current location...'
                        : 'Location unavailable'}
                  </p>
                  {active.latitude != null && active.longitude != null ? (
                    <p className="mt-1 text-xs text-muted">
                      {active.latitude.toFixed(5)}, {active.longitude.toFixed(5)}
                      {active.accuracyMeters != null && active.accuracyMeters > 0 ? ` · accuracy about ${Math.round(active.accuracyMeters)} m` : ''}
                    </p>
                  ) : null}
                  {active.googleMapsUrl ? (
                    <a href={active.googleMapsUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-teal">
                      Open in Google Maps <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : null}
                </div>
              </div>

              <div className="rounded-lg border border-border p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Nearest hospital</p>
                {active.nearestHospitalName ? (
                  <>
                    <p className="mt-1 text-sm font-semibold text-navy">{active.nearestHospitalName}</p>
                    <p className="mt-1 text-xs text-muted">{active.nearestHospitalAddress || 'Address not returned'}</p>
                    <p className="mt-1 text-xs text-body">
                      {active.nearestHospitalPhone ? `Phone: ${active.nearestHospitalPhone}` : 'Hospital phone not returned'}
                      {active.nearestHospitalDistanceMeters != null ? ` · about ${(active.nearestHospitalDistanceMeters / 1000).toFixed(1)} km` : ''}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-3">
                      {active.nearestHospitalPhone ? (
                        <a href={`tel:${active.nearestHospitalPhone}`} className="text-xs font-semibold text-teal">Call hospital</a>
                      ) : null}
                      {active.nearestHospitalMapsUrl ? (
                        <a href={active.nearestHospitalMapsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-teal">
                          Hospital map <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <p className="mt-1 text-xs text-muted">
                    {active.locationStatus === 'UNAVAILABLE'
                      ? 'Location was unavailable, so no hospital lookup was made. Call 112 and share your location with your helper directly.'
                      : SMS_PENDING.includes(active.smsStatus)
                        ? 'Finding the nearest hospital...'
                        : 'Hospital details were not available. Your location and emergency link were still preserved.'}
                  </p>
                )}
              </div>

              {active.helperUrl ? (
                <div className="rounded-lg border border-teal/30 bg-teal-soft/40 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-teal-dark">Secure emergency link</p>
                  <p className="mt-1 break-all text-xs text-body">{active.helperUrl}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button variant="secondary" onClick={copyHelperLink}>
                      <Copy className="h-3.5 w-3.5" /> {copied ? 'Copied' : 'Copy link'}
                    </Button>
                    <a href={active.helperUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-border bg-white px-3 py-2 text-sm font-semibold text-navy hover:bg-page">
                      Open helper view <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                  <p className="mt-2 text-xs text-muted">
                    This is the same link sent to your helper. It expires automatically.
                  </p>
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <a href="tel:112" className="inline-flex items-center justify-center gap-2 rounded-lg bg-error px-4 py-2.5 text-sm font-semibold text-white hover:bg-error/90">
                  <Phone className="h-4 w-4" /> Call 112
                </a>
                {helperPhone ? (
                  <a href={`tel:${helperPhone}`} className="inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-semibold text-navy hover:bg-page">
                    <Phone className="h-4 w-4" /> Call helper
                  </a>
                ) : null}
              </div>
            </Card>
          ) : null}

          <Card className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-navy">Emergency helper</h2>
                <p className="mt-1 text-sm text-muted">
                  This is the contact who receives the emergency link by SMS.
                </p>
              </div>
              {hasProfile && !editing ? (
                <Button variant="secondary" onClick={() => setEditing(true)}>Edit</Button>
              ) : null}
            </div>

            {hasProfile && !editing ? (
              <div className="mt-4 space-y-2 text-sm">
                <p><span className="font-medium text-navy">Name:</span> {data?.profile?.helperName}</p>
                <p><span className="font-medium text-navy">Phone:</span> {data?.profile?.helperPhone}</p>
                <p><span className="font-medium text-navy">Your phone:</span> {data?.profile?.patientPhone || 'Not provided'}</p>
                <p className="text-xs text-muted">
                  {!data?.smsStatus.enabled
                    ? 'SMS is disabled in this environment. The secure emergency link is still created; share it with your helper. Call 112 for immediate help.'
                    : data.smsStatus.dryRun
                      ? 'SMS is in safe dry-run mode. No real SMS will be sent; the emergency link will still be created.'
                      : smsReady
                        ? 'One SMS is sent automatically after emergency details are processed.'
                        : 'SMS is not configured. Call 112 and your helper directly.'}
                </p>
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
                  Your phone
                  <input value={form.patientPhone} onChange={(event) => setForm({ ...form, patientPhone: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm" placeholder="+919876543210" />
                </label>
                <label className="flex items-start gap-2 rounded-lg border border-border bg-page p-3 text-sm text-body">
                  <input type="checkbox" checked={form.consentConfirmed} onChange={(event) => setForm({ ...form, consentConfirmed: event.target.checked })} className="mt-0.5" />
                  <span>My helper has agreed to be contacted and to receive my emergency location and callback details.</span>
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
        </>
      )}

      <Card className="flex items-start gap-3 border-warning/30 bg-warning-bg p-4 text-sm text-warning">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p>If you are in immediate danger, call 112 now. Do not wait for this page or a helper alert.</p>
      </Card>

      <ConfirmDialog
        open={confirmOpen}
        title="Send an emergency SOS now?"
        description="This creates a new emergency event, tries to capture your current location, and alerts your saved helper. Only use this for a real emergency. If you are in immediate danger, call 112."
        confirmLabel="Send SOS now"
        loading={activating}
        onConfirm={() => {
          setConfirmOpen(false);
          void activateSos();
        }}
        onCancel={() => setConfirmOpen(false)}
      />

    </div>
  );
}

function ProgressRow({
  done,
  failed,
  label,
  detail,
}: {
  done: boolean;
  failed?: boolean;
  label: string;
  detail: string;
}) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-border p-3">
      {done ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
      ) : failed ? (
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
      ) : (
        <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-teal" />
      )}
      <div>
        <p className="text-xs font-semibold text-navy">{label}</p>
        <p className="mt-0.5 text-xs text-muted">{detail}</p>
      </div>
    </div>
  );
}
