'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarClock, CheckCircle2, Clock, MapPin, Stethoscope, XCircle } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { apiFetch, ApiError } from '@/lib/api';
import type { Appointment, AppointmentListResponse, Profile } from '@/lib/types';

const FILTERS = ['all', 'pending', 'confirmed', 'declined', 'cancelled'] as const;
type Filter = (typeof FILTERS)[number];

function statusClass(status: string): string {
  if (status === 'confirmed') return 'bg-success-bg text-success';
  if (status === 'pending') return 'bg-warning-bg text-warning';
  if (status === 'declined') return 'bg-error-bg text-error';
  return 'bg-page text-muted';
}

function formatWhen(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function AppointmentsPage() {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [doctorAppointments, setDoctorAppointments] = useState<Appointment[]>([]);
  const [roles, setRoles] = useState<{ isAdmin: boolean; isDoctor: boolean } | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [mine, profile] = await Promise.all([
        apiFetch<AppointmentListResponse>('/appointments/me'),
        apiFetch<Profile>('/profile'),
      ]);
      setAppointments(mine.items);
      setRoles(profile.roles ?? null);
      if (profile.roles?.isDoctor || profile.roles?.isAdmin) {
        try {
          const doctorData = await apiFetch<AppointmentListResponse>('/doctor-intelligence/doctor/appointments');
          setDoctorAppointments(doctorData.items);
        } catch {
          setDoctorAppointments([]);
        }
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Appointments could not be loaded.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const visible = useMemo(
    () => (filter === 'all' ? appointments : appointments.filter((item) => item.status === filter)),
    [appointments, filter],
  );

  async function decide(appointment: Appointment, decision: 'confirmed' | 'declined') {
    setBusyId(appointment.id);
    setError('');
    setNotice('');
    try {
      await apiFetch(`/appointments/${appointment.id}/decision`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      setNotice(`Appointment ${decision}. Email delivery is attempted after the saved status change; check the local outbox if email is not configured.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The appointment decision could not be saved.');
    } finally {
      setBusyId(null);
    }
  }

  async function cancel(appointment: Appointment) {
    if (!window.confirm('Cancel this appointment request?')) return;
    setBusyId(appointment.id);
    setError('');
    try {
      await apiFetch(`/appointments/${appointment.id}/cancel`, {
        method: 'PATCH',
        body: JSON.stringify({ reason: 'Cancelled by user' }),
      });
      setNotice('Appointment cancelled.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The appointment could not be cancelled.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Appointments"
        description="Track your appointment requests, see confirmation status, and manage provider requests if you have a doctor or admin role."
        actions={
          <Link href="/doctors" className="inline-flex items-center gap-2 rounded-lg bg-teal px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-dark">
            <Stethoscope className="h-4 w-4" /> Find a doctor
          </Link>
        }
      />

      {error ? <Alert variant="error" title="Something needs attention">{error}</Alert> : null}
      {notice ? <Alert variant="info">{notice}</Alert> : null}

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-teal" />
            <h2 className="text-base font-semibold text-navy">My requests</h2>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map((item) => (
              <button key={item} type="button" onClick={() => setFilter(item)} className={`rounded-full px-3 py-1.5 text-xs font-semibold capitalize ${filter === item ? 'bg-teal text-white' : 'border border-border bg-white text-navy hover:bg-page'}`}>
                {item}
              </button>
            ))}
          </div>
        </div>

        {loading ? <p className="mt-4 text-sm text-muted">Loading appointments…</p> : visible.length ? (
          <div className="mt-4 space-y-3">
            {visible.map((appointment) => (
              <div key={appointment.id} className="rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-navy">{appointment.doctorName}</h3>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusClass(appointment.status)}`}>{appointment.status}</span>
                    </div>
                    <p className="mt-1 text-sm text-body">{formatWhen(appointment.startAt)} · {appointment.consultationType === 'in_person' ? 'In person' : 'Video'}</p>
                    <p className="mt-1 text-xs text-muted"><MapPin className="mr-1 inline h-3 w-3" />{appointment.clinicName} · Ref {appointment.publicId}</p>
                    {appointment.patientNote ? <p className="mt-2 text-xs text-muted">Note: {appointment.patientNote}</p> : null}
                    <p className="mt-2 text-[11px] text-muted">Email notification: {appointment.notificationStatus}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {['pending', 'confirmed'].includes(appointment.status) ? (
                      <Button variant="secondary" onClick={() => cancel(appointment)} loading={busyId === appointment.id}>Cancel</Button>
                    ) : null}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-4 rounded-lg border border-dashed border-border p-6 text-center">
            <Clock className="mx-auto h-8 w-8 text-muted" />
            <p className="mt-2 text-sm font-medium text-navy">No appointments in this view</p>
            <p className="mt-1 text-sm text-muted">Find a participating provider and request an available slot.</p>
            <Link href="/doctors" className="mt-3 inline-flex rounded-lg bg-teal px-4 py-2 text-sm font-semibold text-white">Find a doctor</Link>
          </div>
        )}
      </Card>

      {roles?.isDoctor || roles?.isAdmin ? (
        <Card className="p-5">
          <div className="flex items-center gap-2">
            <Stethoscope className="h-5 w-5 text-teal" />
            <h2 className="text-base font-semibold text-navy">Doctor console</h2>
          </div>
          <p className="mt-1 text-sm text-muted">Accept or decline pending requests assigned to you. Admin decisions are audited as support actions.</p>
          {doctorAppointments.length ? (
            <div className="mt-3 space-y-3">
              {doctorAppointments.map((appointment) => (
                <div key={appointment.id} className="rounded-lg border border-border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-navy">{appointment.patientName}</h3>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusClass(appointment.status)}`}>{appointment.status}</span>
                      </div>
                      <p className="mt-1 text-sm text-body">{formatWhen(appointment.startAt)} · {appointment.doctorName}</p>
                      <p className="mt-1 text-xs text-muted">{appointment.clinicName} · Ref {appointment.publicId}</p>
                      <p className="mt-1 text-xs text-muted">{appointment.patientEmail || 'No patient email'}</p>
                    </div>
                    {appointment.status === 'pending' ? (
                      <div className="flex flex-wrap gap-2">
                        <Button onClick={() => decide(appointment, 'confirmed')} loading={busyId === appointment.id}><CheckCircle2 className="h-4 w-4" /> Accept</Button>
                        <Button variant="danger" onClick={() => decide(appointment, 'declined')} loading={busyId === appointment.id}><XCircle className="h-4 w-4" /> Decline</Button>
                      </div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="mt-3 text-sm text-muted">No doctor-console appointments. Provider decisions require a linked provider profile or an authorized admin account.</p>}
        </Card>
      ) : null}

      <Alert variant="info">
        Appointment requests are not emergency care. A request is not confirmed until the assigned provider or an authorized
        reviewer accepts it. Email delivery is attempted after the booking is saved; if email is not configured, the
        message is written to the local outbox when email is not configured.
      </Alert>
    </div>
  );
}
