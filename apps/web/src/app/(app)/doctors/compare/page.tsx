'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, Scale } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { apiFetch } from '@/lib/api';
import type { DoctorDetailResponse, DoctorSearchResponse, DoctorSummary } from '@/lib/types';

function CompareInner() {
  const params = useSearchParams();
  const initial = (params.get('ids') || '').split(',').filter(Boolean).slice(0, 3);
  const [ids, setIds] = useState<string[]>(initial);
  const [options, setOptions] = useState<DoctorSummary[]>([]);
  const [doctors, setDoctors] = useState<DoctorSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<DoctorSearchResponse>('/doctor-intelligence/doctors?limit=50')
      .then((data) => setOptions(data.items))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (ids.length < 2) {
      setDoctors([]);
      return;
    }
    setLoading(true);
    setError('');
    Promise.all(ids.map((id) => apiFetch<DoctorDetailResponse>(`/doctor-intelligence/doctors/${id}`)))
      .then((results) => setDoctors(results.map((item) => item.doctor)))
      .catch(() => setError('One or more doctor profiles could not be loaded.'))
      .finally(() => setLoading(false));
  }, [ids]);

  function setAt(index: number, value: string) {
    setIds((current) => {
      const next = [...current];
      if (value) next[index] = value;
      else next.splice(index, 1);
      return next.filter((id, position, array) => array.indexOf(id) === position);
    });
  }

  return (
    <div className="space-y-6">
      <Link href="/doctors" className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal">
        <ArrowLeft className="h-4 w-4" /> Back to doctors
      </Link>
      <PageHeader title="Compare doctors" description="Compare factual profile fields. This is not a ranking or a clinical recommendation." />

      <Card className="p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <label key={index} className="block text-sm font-medium text-navy">
              Doctor {index + 1}{index > 1 ? ' (optional)' : ''}
              <select value={ids[index] || ''} onChange={(event) => setAt(index, event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm">
                <option value="">Select a profile</option>
                {options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
              </select>
            </label>
          ))}
        </div>
        {ids.length < 2 ? <p className="mt-3 text-sm text-muted">Select at least two profiles.</p> : null}
      </Card>

      {error ? <Alert variant="error" title="Comparison unavailable">{error}</Alert> : null}
      {loading ? <Card className="p-6 text-sm text-muted">Comparing profiles…</Card> : null}

      {doctors.length >= 2 ? (
        <>
          <Card className="overflow-x-auto p-5">
            <div className="flex items-center gap-2 text-navy">
              <Scale className="h-5 w-5 text-teal" />
              <h2 className="text-base font-semibold">Factual comparison</h2>
            </div>
            <table className="mt-4 w-full min-w-[720px] border-collapse text-sm">
              <thead>
                <tr>
                  <th className="w-40 border-b border-border px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted">Field</th>
                  {doctors.map((doctor) => <th key={doctor.id} className="border-b border-border px-3 py-2 text-left text-sm font-semibold text-navy">{doctor.name}</th>)}
                </tr>
              </thead>
              <tbody>
                <Row label="Specialties" values={doctors.map((doctor) => doctor.specialties.join(', '))} />
                <Row label="Experience" values={doctors.map((doctor) => `${doctor.experienceYears} years`)} />
                <Row label="Qualifications" values={doctors.map((doctor) => doctor.qualifications.map((item) => item.qualification).join(', '))} />
                <Row label="Consultation fee" values={doctors.map((doctor) => `₹${doctor.consultationFee}`)} />
                <Row label="Verification" values={doctors.map((doctor) => doctor.verificationLabel || doctor.verificationStatus)} />
                <Row label="Verification source" values={doctors.map((doctor) => doctor.verificationSource || 'Not provided')} />
                <Row label="Source type" values={doctors.map((doctor) => doctor.sourceType === 'medicare_provider' ? 'Provider-submitted' : doctor.sourceType || 'Not provided')} />
                <Row label="Languages" values={doctors.map((doctor) => doctor.languages.join(', '))} />
                <Row label="Consultation types" values={doctors.map((doctor) => doctor.consultationTypes.join(', '))} />
                <Row label="Clinic city" values={doctors.map((doctor) => Array.from(new Set(doctor.clinics.map((clinic) => clinic.city))).join(', ') || 'Not provided')} />
                <Row label="Profile updated" values={doctors.map((doctor) => doctor.profileUpdatedAt ? new Date(doctor.profileUpdatedAt).toLocaleDateString() : 'Not provided')} />
              </tbody>
            </table>
          </Card>

          <Alert variant="warning" title="No ranking">
            This comparison shows only stored factual fields. It does not rank doctors, recommend clinical suitability,
            or guarantee clinical competence. A verified label records a credential check against the named source; it is
            not a guarantee of care or current good standing.
          </Alert>

          <div className="flex flex-wrap gap-2">
            {doctors.map((doctor) => <Link key={doctor.id} href={`/doctors/${doctor.id}`} className="rounded-lg border border-border bg-white px-3 py-2 text-sm font-semibold text-navy hover:bg-page">Open {doctor.name}</Link>)}
          </div>
        </>
      ) : null}
    </div>
  );
}

function Row({ label, values }: { label: string; values: string[] }) {
  const different = new Set(values).size > 1;
  return (
    <tr className={different ? 'bg-warning-bg/40' : ''}>
      <td className="border-b border-border px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted">{label}</td>
      {values.map((value, index) => <td key={`${label}-${index}`} className={`border-b border-border px-3 py-2 ${different ? 'font-medium text-warning' : 'text-body'}`}>{value || 'Not provided'}</td>)}
    </tr>
  );
}

export default function DoctorComparePage() {
  return (
    <Suspense fallback={<Card className="p-6 text-sm text-muted">Loading comparison…</Card>}>
      <CompareInner />
    </Suspense>
  );
}
