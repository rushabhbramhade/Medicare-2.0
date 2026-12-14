'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Ambulance, CheckCircle2, ClipboardList, MessageSquare, ShieldCheck, Stethoscope, XCircle } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { apiFetch, ApiError } from '@/lib/api';
import type { AdminDoctor, AdminDoctorList, AmbulanceList, AmbulanceService, AuditList, EmergencyProviderStatus, Profile } from '@/lib/types';

type Tab = 'queue' | 'doctors' | 'ambulances' | 'providers' | 'audit';

function formatDate(value: string | null | undefined): string {
  if (!value) return 'Not recorded';
  try {
    return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
  } catch {
    return value;
  }
}

export default function AdminPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [tab, setTab] = useState<Tab>('queue');
  const [queue, setQueue] = useState<AdminDoctor[]>([]);
  const [doctors, setDoctors] = useState<AdminDoctor[]>([]);
  const [ambulances, setAmbulances] = useState<AmbulanceService[]>([]);
  const [audit, setAudit] = useState<AuditList['items']>([]);
  const [providerStatus, setProviderStatus] = useState<EmergencyProviderStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [ambulanceForm, setAmbulanceForm] = useState({
    name: '',
    phone: '',
    city: '',
    serviceAreas: '',
    notes: '',
    sourceUrl: '',
  });

  async function load() {
    setLoading(true);
    setError('');
    try {
      const me = await apiFetch<Profile>('/profile');
      setProfile(me);
      if (!me.roles?.isAdmin) {
        setLoading(false);
        return;
      }
      const [queueData, doctorData, ambulanceData, auditData, providerData] = await Promise.all([
        apiFetch<AdminDoctorList>('/admin/verification-queue'),
        apiFetch<AdminDoctorList>('/admin/doctors'),
        apiFetch<AmbulanceList>('/admin/ambulances'),
        apiFetch<AuditList>('/admin/audit-logs'),
        apiFetch<EmergencyProviderStatus>('/admin/emergency/provider-status'),
      ]);
      setQueue(queueData.items);
      setDoctors(doctorData.items);
      setAmbulances(ambulanceData.items);
      setAudit(auditData.items);
      setProviderStatus(providerData);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The admin workspace could not be loaded.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function verifyDoctor(doctor: AdminDoctor, status: 'verified' | 'unverified' | 'rejected') {
    let sourceName = '';
    let sourceReference = '';
    let method: 'nmr_manual' | 'other' | undefined;
    let checkedAt: string | undefined;
    let nextReviewAt: string | undefined;
    if (status === 'verified') {
      sourceName = (window.prompt('Official source name (required, e.g. NMC NMR):') || '').trim();
      if (!sourceName) {
        setError('A verification decision needs the official source name. No change was saved.');
        return;
      }
      sourceReference = (window.prompt('Source reference (required, e.g. registration/NMR identifier):') || '').trim();
      if (!sourceReference) {
        setError('A verification decision needs a source reference. No change was saved.');
        return;
      }
      method = window.confirm('Was this checked through the NMC NMR manual review? OK = NMR manual, Cancel = other source.') ? 'nmr_manual' : 'other';
      checkedAt = new Date().toISOString();
      const review = (window.prompt('Next review date (YYYY-MM-DD, optional):') || '').trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(review)) nextReviewAt = new Date(`${review}T00:00:00.000Z`).toISOString();
    }
    const notes = window.prompt('Reviewer note (optional):') || '';
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/admin/doctors/${doctor.id}/verification`, {
        method: 'POST',
        body: JSON.stringify({ status, sourceName, sourceReference, method, checkedAt, nextReviewAt, notes, publish: status === 'verified' }),
      });
      setNotice(`Verification status updated to ${status}. The source and date are recorded in the audit trail.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The verification decision could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  async function setDoctorStatus(doctor: AdminDoctor, profileStatus: 'published' | 'suspended' | 'archived') {
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/admin/doctors/${doctor.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ profileStatus }),
      });
      setNotice(`Profile status changed to ${profileStatus}.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The profile status could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  async function createAmbulance() {
    if (!ambulanceForm.name.trim() || !ambulanceForm.phone.trim() || !ambulanceForm.city.trim()) {
      setError('Name, phone, and city are required for an ambulance directory entry.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await apiFetch('/admin/ambulances', {
        method: 'POST',
        body: JSON.stringify({
          name: ambulanceForm.name.trim(),
          phone: ambulanceForm.phone.trim(),
          city: ambulanceForm.city.trim(),
          serviceAreas: ambulanceForm.serviceAreas.split(',').map((item) => item.trim()).filter(Boolean),
          notes: ambulanceForm.notes.trim(),
          sourceUrl: ambulanceForm.sourceUrl.trim() || undefined,
          verificationStatus: 'UNVERIFIED',
        }),
      });
      setAmbulanceForm({ name: '', phone: '', city: '', serviceAreas: '', notes: '', sourceUrl: '' });
      setNotice('Ambulance directory entry created as UNVERIFIED. Verify it only after checking a source.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The ambulance entry could not be created.');
    } finally {
      setBusy(false);
    }
  }

  async function verifyAmbulance(service: AmbulanceService, verificationStatus: 'VERIFIED' | 'UNVERIFIED' | 'DISABLED') {
    const sourceUrl = verificationStatus === 'VERIFIED' ? window.prompt('Source URL used to verify this contact (optional):') || '' : '';
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/admin/ambulances/${service.id}/verify`, {
        method: 'POST',
        body: JSON.stringify({
          verificationStatus,
          sourceUrl,
          notes: verificationStatus === 'VERIFIED' ? 'Admin review.' : 'Admin status change.',
        }),
      });
      setNotice(`Ambulance status changed to ${verificationStatus}.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The ambulance status could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Card className="p-6 text-sm text-muted">Loading admin workspace…</Card>;

  if (!profile?.roles?.isAdmin) {
    return (
      <div className="space-y-4">
        <PageHeader title="Admin workspace" description="Restricted to authorized reviewers." />
        <Alert variant="error" title="Administrator access required">
          Your account is not an administrator. Set `ADMIN_EMAILS` on the API server to include your account email,
          restart the API, and sign in again.
        </Alert>
        <Link href="/dashboard" className="inline-flex rounded-lg bg-teal px-4 py-2.5 text-sm font-semibold text-white">Back to dashboard</Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Admin workspace" description="Review provider credential submissions, record official-source checks, and maintain the ambulance directory. Every change is audited." />

      {error ? <Alert variant="error" title="Something needs attention">{error}</Alert> : null}
      {notice ? <Alert variant="success">{notice}</Alert> : null}

      <div className="flex flex-wrap gap-2">
        {([
          ['queue', 'Verification queue', ShieldCheck],
          ['doctors', 'All doctors', Stethoscope],
          ['ambulances', 'Ambulance directory', Ambulance],
          ['providers', 'Provider health', MessageSquare],
          ['audit', 'Audit log', ClipboardList],
        ] as const).map(([key, label, Icon]) => (
          <button key={key} type="button" onClick={() => setTab(key)} className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold ${tab === key ? 'bg-teal text-white' : 'border border-border bg-white text-navy hover:bg-page'}`}>
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {tab === 'queue' ? (
        <Card className="p-5">
          <h2 className="text-base font-semibold text-navy">Pending verification ({queue.length})</h2>
          <p className="mt-1 text-sm text-muted">A profile is not verified until a reviewer decision is saved here.</p>
          {queue.length ? (
            <div className="mt-4 space-y-3">
              {queue.map((doctor) => (
                <div key={doctor.id} className="rounded-lg border border-border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-navy">{doctor.name}</h3>
                      <p className="mt-1 text-xs text-muted">{doctor.specialties.join(', ')} · {doctor.experienceYears} years · {doctor.clinics.map((clinic) => clinic.city).join(', ')}</p>
                      <p className="mt-1 text-xs text-muted">Registration: {doctor.registrationNumberMasked || 'Not provided'} · Body: {doctor.registrationBody || 'Not provided'} · NMR: {doctor.nmrId || 'Not provided'}</p>
                      <p className="mt-1 text-xs text-muted">Profile: {doctor.profileStatus} · Consent to verify: {doctor.consentToVerify ? 'recorded' : 'missing'} · Evidence stored: {doctor.hasRegistrationEvidence ? 'yes' : 'no'}</p>
                      <p className="mt-1 text-xs text-muted">{doctor.verificationExplanation}</p>
                      {doctor.verificationHistory.length ? <p className="mt-1 text-[11px] text-muted">Last event: {doctor.verificationHistory[doctor.verificationHistory.length - 1].status} · {formatDate(doctor.verificationHistory[doctor.verificationHistory.length - 1].at)}</p> : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button onClick={() => verifyDoctor(doctor, 'verified')} loading={busy}><CheckCircle2 className="h-4 w-4" /> Verify & publish</Button>
                      <Button variant="secondary" onClick={() => verifyDoctor(doctor, 'unverified')} loading={busy}>Unable to verify</Button>
                      <Button variant="danger" onClick={() => verifyDoctor(doctor, 'rejected')} loading={busy}><XCircle className="h-4 w-4" /> Reject</Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="mt-3 text-sm text-muted">No pending verification requests.</p>}
        </Card>
      ) : null}

      {tab === 'doctors' ? (
        <Card className="p-5">
          <h2 className="text-base font-semibold text-navy">All doctor profiles ({doctors.length})</h2>
          <div className="mt-3 space-y-2">
            {doctors.map((doctor) => (
              <div key={doctor.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3">
                <div>
                  <p className="text-sm font-semibold text-navy">{doctor.name}</p>
                  <p className="text-xs text-muted">{doctor.verificationLabel || doctor.verificationStatus} · {doctor.profileStatus} · {doctor.sourceType === 'demo' ? 'Demo profile' : 'Provider-submitted'}{doctor.verificationSource ? ` · ${doctor.verificationSource}` : ''}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button variant="secondary" onClick={() => setDoctorStatus(doctor, 'published')} loading={busy}>Publish</Button>
                  <Button variant="ghost" onClick={() => setDoctorStatus(doctor, 'suspended')} loading={busy}>Suspend</Button>
                  <Button variant="ghost" onClick={() => setDoctorStatus(doctor, 'archived')} loading={busy}>Archive</Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {tab === 'ambulances' ? (
        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="text-base font-semibold text-navy">Add a directory entry</h2>
            <p className="mt-1 text-sm text-muted">New entries start UNVERIFIED. Do not label a contact verified without checking a source.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-xs font-semibold text-muted">Name<input value={ambulanceForm.name} onChange={(event) => setAmbulanceForm({ ...ambulanceForm, name: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body" /></label>
              <label className="text-xs font-semibold text-muted">Phone<input value={ambulanceForm.phone} onChange={(event) => setAmbulanceForm({ ...ambulanceForm, phone: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body" placeholder="+919..." /></label>
              <label className="text-xs font-semibold text-muted">City<input value={ambulanceForm.city} onChange={(event) => setAmbulanceForm({ ...ambulanceForm, city: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body" /></label>
              <label className="text-xs font-semibold text-muted">Service areas (comma separated)<input value={ambulanceForm.serviceAreas} onChange={(event) => setAmbulanceForm({ ...ambulanceForm, serviceAreas: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body" /></label>
              <label className="text-xs font-semibold text-muted">Source URL<input value={ambulanceForm.sourceUrl} onChange={(event) => setAmbulanceForm({ ...ambulanceForm, sourceUrl: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body" /></label>
              <label className="text-xs font-semibold text-muted">Notes<input value={ambulanceForm.notes} onChange={(event) => setAmbulanceForm({ ...ambulanceForm, notes: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body" /></label>
            </div>
            <Button className="mt-3" onClick={createAmbulance} loading={busy}>Create entry</Button>
          </Card>

          <Card className="p-5">
            <h2 className="text-base font-semibold text-navy">Directory ({ambulances.length})</h2>
            <div className="mt-3 space-y-2">
              {ambulances.map((service) => (
                <div key={service.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3">
                  <div>
                    <p className="text-sm font-semibold text-navy">{service.name}</p>
                    <p className="text-xs text-muted">{service.displayPhone} · {service.city} · {service.verificationStatus} · {service.isActive ? 'Active' : 'Disabled'}{service.isDemo ? ' · Demo/test' : ''}</p>
                    {service.sourceUrl ? <a href={service.sourceUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold text-teal">Source</a> : null}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Button variant="secondary" onClick={() => verifyAmbulance(service, 'VERIFIED')} loading={busy}>Verify</Button>
                    <Button variant="ghost" onClick={() => verifyAmbulance(service, 'UNVERIFIED')} loading={busy}>Unverify</Button>
                    <Button variant="ghost" onClick={() => verifyAmbulance(service, 'DISABLED')} loading={busy}>Disable</Button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      ) : null}

      {tab === 'providers' ? (
        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="text-base font-semibold text-navy">Twilio SMS readiness</h2>
            <p className="mt-1 text-sm text-muted">Secrets are never shown. Provider acceptance is separate from handset delivery.</p>
            {providerStatus ? (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-border p-3 text-sm">
                  <p className="font-semibold text-navy">{providerStatus.sms.provider || 'Twilio'}</p>
                  <p className="mt-1 text-xs text-muted">
                    {providerStatus.sms.configured ? 'Configured' : 'Not configured'} · {providerStatus.sms.testMode ? 'Test mode' : 'Production mode'} · {providerStatus.sms.dryRun ? 'Dry run' : 'Live sending'}
                  </p>
                  <p className="mt-1 text-xs text-body">SDK: {providerStatus.sms.sdk} · sender {providerStatus.sms.senderMasked || 'not set'}</p>
                  <p className="mt-1 text-xs text-body">{providerStatus.sms.message}</p>
                  <p className="mt-2 text-xs text-muted">Today: {providerStatus.sms.dailyCount}/{providerStatus.sms.dailyCap} SMS · max {providerStatus.sms.maxSegments} segment(s)</p>
                  <p className="mt-1 text-xs text-muted">Allowlist: {providerStatus.sms.allowlistConfigured ? `${providerStatus.sms.allowlistCount} recipient(s)` : 'not set'} · status callback {providerStatus.sms.statusCallbackConfigured ? 'ready' : 'not set'}</p>
                  <p className="mt-2 text-xs text-muted">Last request: {formatDate(providerStatus.lastSmsRequestAt)} · {providerStatus.lastSmsStatus || 'none'}</p>
                  {providerStatus.lastSmsError ? <p className="mt-1 text-xs text-error">{providerStatus.lastSmsError}</p> : null}
                </div>
                <div className="rounded-lg border border-border p-3 text-sm">
                  <p className="font-semibold text-navy">Google</p>
                  <p className="mt-1 text-xs text-muted">Google server key: {providerStatus.google.configured ? 'Configured' : 'Missing'} · phone fields {providerStatus.google.phoneFieldsEnabled ? 'enabled' : 'disabled'}</p>
                  <p className="mt-1 text-xs text-muted">Hospital radius {providerStatus.google.radiusMeters} m · max {providerStatus.google.maxResults}</p>
                  <p className="mt-1 text-xs text-muted">Enrichment deadline {providerStatus.enrichmentDeadlineMs} ms</p>
                </div>
              </div>
            ) : <p className="mt-3 text-sm text-muted">Provider status is unavailable.</p>}
          </Card>
        </div>
      ) : null}

      {tab === 'audit' ? (
        <Card className="p-5">
          <h2 className="text-base font-semibold text-navy">Audit log</h2>
          <p className="mt-1 text-sm text-muted">Sensitive changes recorded by the API. Metadata is intentionally limited.</p>
          <div className="mt-3 divide-y divide-border">
            {audit.map((entry) => (
              <div key={entry.id} className="py-2.5">
                <p className="text-sm font-medium text-navy">{entry.action} · {entry.entityType}</p>
                <p className="text-xs text-muted">{formatDate(entry.createdAt)} · actor {entry.actorId || 'system'} · entity {entry.entityId}</p>
              </div>
            ))}
            {audit.length === 0 ? <p className="py-3 text-sm text-muted">No audit entries yet.</p> : null}
          </div>
        </Card>
      ) : null}

      <Alert variant="warning">
        Admin actions are audited. A doctor verification is only saved with an official source name and reference.
        Unverified records are not shown as checked, and no record guarantees clinical competence or good standing.
      </Alert>
    </div>
  );
}
