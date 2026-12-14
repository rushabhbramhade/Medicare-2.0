'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarDays, CheckCircle2, MapPin, XCircle } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { apiFetch, ApiError } from '@/lib/api';
import type { Appointment, AppointmentList } from '@/lib/types';

function when(appointment: Appointment): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: appointment.clinicTimezone || 'Asia/Kolkata',
    }).format(new Date(appointment.startAt));
  } catch {
    return new Date(appointment.startAt).toLocaleString();
  }
}

export default function DoctorWorkspacePage() {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<AppointmentList>('/doctor-intelligence/doctor/appointments');
      setAppointments(data.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Doctor appointments could not be loaded.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function decide(appointment: Appointment, decision: 'confirmed' | 'declined') {
    setBusy(appointment.id);
    setError('');
    setNotice('');
    try {
      await apiFetch<Appointment>(`/appointments/${appointment.id}/decision`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, reason: reasons[appointment.id]?.trim() || undefined }),
      });
      setNotice(`Appointment ${appointment.publicId} was ${decision}.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The decision could not be saved.');
    } finally {
      setBusy(null);
    }
  }

  const pending = appointments.filter((item) => item.status === 'pending');
  const decided = appointments.filter((item) => item.status !== 'pending');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Doctor workspace"
        description="Review appointment requests for the provider profile linked to your account. Decisions send an email update to the patient."
      />

      {notice ? <Alert variant="success" title="Decision saved">{notice}</Alert> : null}
      {error ? <Alert variant="error" title="Workspace issue">{error}</Alert> : null}

      {loading ? (
        <Card className="p-6 text-sm text-muted">Loading requests…</Card>
      ) : (
        <>
          <Card className="p-5">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-teal" />
              <h2 className="text-base font-semibold text-navy">Pending requests ({pending.length})</h2>
            </div>
            {pending.length ? (
              <div className="mt-3 space-y-3">
                {pending.map((appointment) => (
                  <div key={appointment.id} className="rounded-lg border border-border p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-navy">{appointment.patientName}</p>
                        <p className="mt-0.5 text-xs text-muted">{when(appointment)} · {appointment.consultationType === 'video' ? 'Video' : 'In person'}</p>
                        <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted"><MapPin className="h-3 w-3" /> {appointment.clinicName}</p>
                      </div>
                      <span className="rounded-full bg-warning-bg px-2.5 py-1 text-xs font-semibold text-warning">pending</span>
                    </div>
                    {appointment.patientNote ? <p className="mt-2 rounded-lg bg-page p-2.5 text-sm text-body">Patient note: {appointment.patientNote}</p> : null}
                    <label className="mt-3 block text-xs font-semibold text-muted">
                      Reason for the patient (optional)
                      <input
                        value={reasons[appointment.id] || ''}
                        onChange={(event) => setReasons((current) => ({ ...current, [appointment.id]: event.target.value }))}
                        maxLength={500}
                        className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body"
                      />
                    </label>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button loading={busy === appointment.id} onClick={() => decide(appointment, 'confirmed')}>
                        <CheckCircle2 className="h-4 w-4" /> Accept
                      </Button>
                      <Button variant="secondary" loading={busy === appointment.id} onClick={() => decide(appointment, 'declined')}>
                        <XCircle className="h-4 w-4" /> Decline
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted">No pending appointment requests.</p>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="text-base font-semibold text-navy">Recent decisions</h2>
            {decided.length ? (
              <div className="mt-3 space-y-2">
                {decided.map((appointment) => (
                  <div key={appointment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
                    <div>
                      <p className="text-sm font-semibold text-navy">{appointment.patientName}</p>
                      <p className="text-xs text-muted">{when(appointment)} · {appointment.clinicName}</p>
                    </div>
                    <span className="rounded-full bg-page px-2.5 py-1 text-xs font-semibold capitalize text-muted">{appointment.status}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted">No decided requests yet.</p>
            )}
          </Card>
        </>
      )}

      <Alert variant="info" title="Patient email updates">
        Appointment emails use the configured SMTP account. If email is not configured, the request still works and the patient sees the status here.
      </Alert>
    </div>
  );
}
