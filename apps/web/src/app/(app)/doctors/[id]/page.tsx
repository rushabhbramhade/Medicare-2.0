'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  BadgeCheck,
  ExternalLink,
  MapPin,
  Phone,
  Scale,
  Stethoscope,
} from 'lucide-react';
import { HospitalMap } from '@/components/hospital-map';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { apiFetch, ApiError } from '@/lib/api';
import type {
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

export default function DoctorProfilePage() {
  const params = useParams<{ id: string }>();
  const id = typeof params.id === 'string' ? params.id : '';
  const [data, setData] = useState<DoctorDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedClinic, setSelectedClinic] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const detail = await apiFetch<DoctorDetailResponse>(`/doctor-intelligence/doctors/${id}`);
      setData(detail);
      setSelectedClinic(detail.doctor.clinics[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Doctor profile could not be loaded.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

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
              <BadgeCheck className="h-5 w-5 text-teal" />
              <h2 className="text-base font-semibold text-navy">What verification means</h2>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-body">{doctor.verificationExplanation}</p>
            <p className="mt-2 text-xs text-muted">A registration number entered by a user is not proof of verification. Only an authorized reviewer decision changes the status.</p>
          </Card>

          <Card className="flex items-start gap-3 border-warning/30 bg-warning-bg p-4 text-sm text-warning">
            <Stethoscope className="mt-0.5 h-4 w-4 shrink-0" />
            <p>This module does not diagnose or prescribe. For an emergency, call 112.</p>
          </Card>
        </div>
      </div>
    </div>
  );
}
