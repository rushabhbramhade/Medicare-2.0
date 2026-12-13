'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  BadgeCheck,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  MapPin,
  Phone,
  Scale,
  Stethoscope,
} from 'lucide-react';
import { HospitalMap } from '@/components/hospital-map';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { apiFetch, ApiError } from '@/lib/api';
import type {
  AppointmentCreateResponse,
  AvailabilitySlot,
  DoctorDetailResponse,
  DoctorSummary,
  HospitalResult,
} from '@/lib/types';

function verification(doctor: DoctorSummary): { label: string; className: string } {
  if (doctor.verificationStatus === 'verified') {
    return { label: doctor.verificationLabel || 'Verified by reviewer', className: 'bg-success-bg text-success' };
  }
  if (doctor.verificationStatus === 'pending') return { label: 'Verification pending', className: 'bg-warning-bg text-warning' };
  if (doctor.verificationStatus === 'demo') return { label: 'Demo profile — not verified', className: 'bg-page text-muted' };
  return { label: 'Not verified', className: 'bg-error-bg text-error' };
}

function dateKey(iso: string, timeZone = 'Asia/Kolkata'): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

function dateLabel(key: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${key}T12:00:00+05:30`));
  } catch {
    return key;
  }
}

function timeLabel(iso: string, timeZone = 'Asia/Kolkata'): string {
  try {
    return new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function DoctorProfilePage() {
  const params = useParams<{ id: string }>();
  const id = typeof params.id === 'string' ? params.id : '';
  const [data, setData] = useState<DoctorDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedClinic, setSelectedClinic] = useState<string | null>(null);
  const [consultationType, setConsultationType] = useState<'in_person' | 'video'>('in_person');
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedSlot, setSelectedSlot] = useState<AvailabilitySlot | null>(null);
  const [patientNote, setPatientNote] = useState('');
  const [booking, setBooking] = useState<AppointmentCreateResponse | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const detail = await apiFetch<DoctorDetailResponse>(`/doctor-intelligence/doctors/${id}`);
      setData(detail);
      setSelectedClinic(detail.doctor.clinics[0]?.id ?? null);
      setConsultationType(detail.doctor.consultationTypes[0] || 'in_person');
      const first = detail.availability[0];
      setSelectedDate(first ? dateKey(first.startAt, detail.clinicTimezone) : '');
      setSelectedSlot(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Doctor profile could not be loaded.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setIdempotencyKey(crypto.randomUUID());
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const timezone = data?.clinicTimezone || 'Asia/Kolkata';
  const dates = useMemo(() => [...new Set((data?.availability ?? []).map((slot) => dateKey(slot.startAt, timezone)))], [data, timezone]);
  const visibleSlots = useMemo(
    () =>
      (data?.availability ?? []).filter(
        (slot) => dateKey(slot.startAt, timezone) === selectedDate && slot.consultationType === consultationType,
      ),
    [data, selectedDate, consultationType, timezone],
  );
  const mapResults: HospitalResult[] = useMemo(
    () =>
      (data?.doctor.clinics ?? []).map((clinic) => ({
        id: clinic.id,
        name: clinic.name,
        address: `${clinic.address}, ${clinic.city}`,
        lat: clinic.latitude,
        lng: clinic.longitude,
        phone: clinic.publicPhone,
        types: ['clinic'],
        source: 'openstreetmap' as const,
        retrievedAt: new Date().toISOString(),
      })),
    [data],
  );
  const center = mapResults.find((item) => item.id === selectedClinic) ?? mapResults[0];

  async function requestAppointment() {
    if (!data || !selectedSlot || !selectedClinic) return;
    setSubmitting(true);
    setError('');
    try {
      const result = await apiFetch<AppointmentCreateResponse>('/appointments', {
        method: 'POST',
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
        body: JSON.stringify({
          doctorId: data.doctor.id,
          clinicId: selectedClinic,
          availabilityId: selectedSlot.id,
          consultationType,
          patientNote,
          idempotencyKey,
        }),
      });
      setBooking(result);
      setIdempotencyKey(crypto.randomUUID());
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The appointment request could not be created.');
      if (err instanceof ApiError && err.status === 409) await load();
    } finally {
      setSubmitting(false);
    }
  }

  if (loading && !data) return <Card className="p-6 text-sm text-muted">Loading doctor profile…</Card>;
  if (!data) return <Alert variant="error" title="Doctor unavailable">{error || 'Profile not found.'}</Alert>;

  const doctor = data.doctor;
  const badge = verification(doctor);

  return (
    <div className="space-y-6">
      <Link href="/doctors" className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal">
        <ArrowLeft className="h-4 w-4" /> Back to doctors
      </Link>

      <PageHeader
        title={doctor.name}
        description={`${doctor.specialties.join(', ')} · ${doctor.experienceYears} years experience`}
        actions={
          <Link href={`/doctors/compare?ids=${doctor.id}`} className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-semibold text-navy hover:bg-page">
            <Scale className="h-4 w-4" /> Compare
          </Link>
        }
      />

      {doctor.isDemo ? (
        <Alert variant="warning" title="Demo profile">
          This is a test fixture, not a real doctor. Qualifications, fees, clinics, and availability are demo data.
        </Alert>
      ) : (
        <Alert variant="info" title="Source and verification">
          Provider-submitted record · {doctor.sourceType === 'medicare_provider' ? 'Medicare provider directory' : 'Unspecified source'} · Profile updated {doctor.profileUpdatedAt ? new Date(doctor.profileUpdatedAt).toLocaleDateString() : 'date not provided'}. {doctor.verificationExplanation}
        </Alert>
      )}
      {error ? <Alert variant="error" title="Something needs attention">{error}</Alert> : null}
      {booking ? (
        <Alert variant="success" title="Appointment request received">
          <p>{booking.message}</p>
          <p className="mt-1">Booking reference: <strong>{booking.appointment.publicId}</strong> · Status: {booking.appointment.status}</p>
          <p className="mt-1">Email notification: {booking.emailStatus === 'sent' ? 'sent' : booking.emailStatus === 'demo_outbox' ? 'saved to the demo outbox (email is not configured)' : booking.emailStatus}. The booking is saved regardless of email status.</p>
          <Link href="/appointments" className="mt-2 inline-flex font-semibold underline">View my appointments</Link>
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${badge.className}`}>{badge.label}</span>
              <span className="rounded-full bg-page px-2.5 py-1 text-xs font-semibold text-muted">₹{doctor.consultationFee} consultation</span>
              {doctor.consultationTypes.map((type) => <span key={type} className="rounded-full bg-teal-soft px-2.5 py-1 text-xs font-semibold text-teal-dark">{type === 'in_person' ? 'In person' : 'Video'}</span>)}
            </div>
            <p className="mt-3 text-sm leading-relaxed text-body">{doctor.bio}</p>
            <p className="mt-2 text-xs text-muted">{doctor.verificationExplanation}</p>
            {doctor.verificationSource ? <p className="mt-1 text-xs text-muted">Source: {doctor.verificationSource}{doctor.verificationCheckedAt ? ` · checked ${new Date(doctor.verificationCheckedAt).toLocaleDateString()}` : ''}</p> : null}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <h3 className="text-sm font-semibold text-navy">Qualifications</h3>
                <ul className="mt-2 space-y-1.5 text-sm text-body">
                  {doctor.qualifications.map((item) => <li key={`${item.qualification}-${item.institution}`}>{item.qualification} · {item.institution}{item.year ? ` (${item.year})` : ''}</li>)}
                </ul>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-navy">Languages</h3>
                <p className="mt-2 text-sm text-body">{doctor.languages.join(', ')}</p>
                <h3 className="mt-3 text-sm font-semibold text-navy">Contact</h3>
                <p className="mt-1 text-sm text-body">{doctor.publicPhone || 'Phone not provided'}</p>
                <p className="text-sm text-body">{doctor.publicEmail || 'Email not provided'}</p>
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="text-base font-semibold text-navy">Clinic locations</h2>
            <div className="mt-3 space-y-2">
              {doctor.clinics.map((clinic) => (
                <button key={clinic.id} type="button" onClick={() => setSelectedClinic(clinic.id)} className={`w-full rounded-lg border p-3 text-left ${selectedClinic === clinic.id ? 'border-teal bg-teal-soft/30' : 'border-border hover:bg-page'}`}>
                  <p className="text-sm font-semibold text-navy">{clinic.name}</p>
                  <p className="mt-0.5 text-xs text-muted">{clinic.address}, {clinic.city}, {clinic.state} {clinic.postalCode}</p>
                  <div className="mt-1 flex flex-wrap gap-3 text-xs">
                    {clinic.publicPhone ? <a href={`tel:${clinic.publicPhone}`} onClick={(event) => event.stopPropagation()} className="inline-flex items-center gap-1 font-semibold text-teal"><Phone className="h-3 w-3" /> Call clinic</a> : null}
                    <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${clinic.latitude},${clinic.longitude}`)}`} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()} className="inline-flex items-center gap-1 font-semibold text-teal"><ExternalLink className="h-3 w-3" /> Google Maps</a>
                  </div>
                </button>
              ))}
            </div>
            {center ? (
              <div className="mt-3 h-64 overflow-hidden rounded-lg border border-border">
                <HospitalMap center={[center.lat, center.lng]} results={mapResults} selectedId={selectedClinic} onSelect={setSelectedClinic} />
              </div>
            ) : null}
            <p className="mt-2 text-xs text-muted">Map data © OpenStreetMap contributors. Clinic coordinates are supplied by the provider and are not independently field-verified.</p>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-5 w-5 text-teal" />
              <h2 className="text-base font-semibold text-navy">Request an appointment</h2>
            </div>
            {data.availability.length === 0 ? (
              <p className="mt-3 text-sm text-muted">This provider has no published availability right now. Check back later or contact the clinic directly.</p>
            ) : (
              <>
                <label className="mt-3 block text-sm font-medium text-navy">Consultation type
                  <select value={consultationType} onChange={(event) => { setConsultationType(event.target.value as 'in_person' | 'video'); setSelectedSlot(null); }} className="mt-1 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm">
                    {doctor.consultationTypes.map((type) => <option key={type} value={type}>{type === 'in_person' ? 'In person' : 'Video'}</option>)}
                  </select>
                </label>
                <label className="mt-3 block text-sm font-medium text-navy">Date
                  <select value={selectedDate} onChange={(event) => { setSelectedDate(event.target.value); setSelectedSlot(null); }} className="mt-1 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm">
                    {dates.map((date) => <option key={date} value={date}>{dateLabel(date)}</option>)}
                  </select>
                </label>
                <div className="mt-3">
                  <p className="text-sm font-medium text-navy">Available times</p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {visibleSlots.length ? visibleSlots.map((slot) => (
                      <button key={slot.id} type="button" onClick={() => setSelectedSlot(slot)} className={`rounded-lg border px-2 py-2 text-sm font-semibold ${selectedSlot?.id === slot.id ? 'border-teal bg-teal text-white' : 'border-border bg-white text-navy hover:bg-page'}`}>
                        {timeLabel(slot.startAt, timezone)}
                      </button>
                    )) : <p className="col-span-2 text-sm text-muted">No {consultationType === 'in_person' ? 'in-person' : 'video'} slots on this date.</p>}
                  </div>
                </div>
                <label className="mt-3 block text-sm font-medium text-navy">Note for the clinic (optional)
                  <textarea value={patientNote} onChange={(event) => setPatientNote(event.target.value)} rows={2} maxLength={500} className="mt-1 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm" placeholder="Keep it brief; do not include emergency information." />
                </label>
                <Button className="mt-3 w-full" onClick={requestAppointment} loading={submitting} disabled={!selectedSlot || !selectedClinic}>
                  Request appointment
                </Button>
                <p className="mt-2 text-xs text-muted">Requests are pending until the doctor accepts. Email delivery is {booking ? 'shown above' : 'attempted after the booking is saved'}. Slots are generated from the clinic schedule in {timezone}.</p>
              </>
            )}
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-2">
              <BadgeCheck className="h-5 w-5 text-teal" />
              <h2 className="text-base font-semibold text-navy">What verification means</h2>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-body">{doctor.verificationExplanation}</p>
            <p className="mt-2 text-xs text-muted">A registration number entered by a user is not proof of verification. Only an authorized reviewer decision changes the status.</p>
          </Card>

          <Card className="flex items-start gap-3 border-warning/30 bg-warning-bg p-4 text-sm text-warning">
            <Stethoscope className="mt-0.5 h-4 w-4 shrink-0" />
            <p>This module does not diagnose or prescribe. For an emergency, call 112. Do not use the booking flow for urgent care.</p>
          </Card>
        </div>
      </div>
    </div>
  );
}
