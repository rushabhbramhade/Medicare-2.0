'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CalendarClock, CheckCircle2, ShieldCheck, Stethoscope, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { apiFetch, ApiError } from '@/lib/api';
import type { AdminDoctor, Specialty } from '@/lib/types';

interface Rule { id: string; clinicId: string; weekday: number; startTime: string; endTime: string; slotMinutes: number; consultationTypes: string[]; }
interface ExceptionItem { id: string; clinicId: string; date: string; type: 'closed' | 'custom'; startTime: string | null; endTime: string | null; reason: string | null; }
interface ProviderResponse {
  doctor: AdminDoctor | null;
  schedules: { rules: Rule[]; exceptions: ExceptionItem[]; timezone?: string };
  sourceStatus: Array<{ id: string; name: string; status: string; configured: boolean; note: string }>;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function ProviderPortalPage() {
  const [data, setData] = useState<ProviderResponse | null>(null);
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [form, setForm] = useState({
    fullName: '', primarySpecialtyId: 'general-medicine', experienceYears: '0', qualification: '', bio: '',
    consultationFee: '0', languages: 'English', registrationNumber: '', registrationBody: '', nmrId: '', hprId: '',
    systemOfMedicine: '', timezone: 'Asia/Kolkata', clinicName: '', clinicAddress: '', clinicCity: '', clinicState: '',
    clinicPostalCode: '', clinicPhone: '', clinicLatitude: '', clinicLongitude: '', consent: false,
  });
  const [rule, setRule] = useState({ clinicId: '', weekday: '1', startTime: '09:00', endTime: '12:00', slotMinutes: '30', type: 'in_person' });
  const [exception, setException] = useState({ clinicId: '', date: '', type: 'closed', startTime: '', endTime: '', reason: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [provider, taxonomy] = await Promise.all([
        apiFetch<ProviderResponse>('/doctor-intelligence/doctor-provider/me'),
        apiFetch<{ items: Specialty[] }>('/doctor-intelligence/specialties'),
      ]);
      setData(provider);
      setSpecialties(taxonomy.items);
      if (provider.doctor) {
        const clinic = provider.doctor.clinics[0];
        setRule((current) => ({ ...current, clinicId: current.clinicId || clinic?.id || '' }));
        setException((current) => ({ ...current, clinicId: current.clinicId || clinic?.id || '' }));
        setForm((current) => ({
          ...current,
          fullName: provider.doctor?.name || current.fullName,
          primarySpecialtyId: provider.doctor?.primarySpecialtyId || current.primarySpecialtyId,
          experienceYears: String(provider.doctor?.experienceYears ?? current.experienceYears),
          qualification: provider.doctor?.qualifications[0]?.qualification || current.qualification,
          bio: provider.doctor?.bio || current.bio,
          consultationFee: String(provider.doctor?.consultationFee ?? current.consultationFee),
          languages: provider.doctor?.languages.join(', ') || current.languages,
          registrationBody: provider.doctor?.registrationBody || current.registrationBody,
          nmrId: provider.doctor?.nmrId || current.nmrId,
          hprId: provider.doctor?.hprId || current.hprId,
          systemOfMedicine: provider.doctor?.systemOfMedicine || current.systemOfMedicine,
          timezone: clinic?.timezone || current.timezone,
          clinicName: clinic?.name || current.clinicName,
          clinicAddress: clinic?.address || current.clinicAddress,
          clinicCity: clinic?.city || current.clinicCity,
          clinicState: clinic?.state || current.clinicState,
          clinicPostalCode: clinic?.postalCode || current.clinicPostalCode,
          clinicPhone: clinic?.publicPhone || current.clinicPhone,
          clinicLatitude: String(clinic?.latitude ?? current.clinicLatitude),
          clinicLongitude: String(clinic?.longitude ?? current.clinicLongitude),
          consent: true,
        }));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The provider portal could not be loaded.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function submitProfile() {
    if (!form.consent) { setError('Confirm consent to verification before submitting.'); return; }
    if (!data?.doctor && !form.registrationNumber.trim()) { setError('Enter your registration number. It is stored hashed and shown masked.'); return; }
    const currentDoctor = data?.doctor ?? null;
    setSaving(true); setError(''); setNotice('');
    try {
      await apiFetch<AdminDoctor>('/doctor-intelligence/doctor-provider/apply', {
        method: 'POST',
        body: JSON.stringify({
          fullName: form.fullName.trim(), primarySpecialtyId: form.primarySpecialtyId,
          specialties: [
            specialties.find((item) => item.id === form.primarySpecialtyId)?.name || form.primarySpecialtyId,
            ...(currentDoctor?.specialties || []).filter(
              (item) => item !== specialties.find((current) => current.id === currentDoctor?.primarySpecialtyId)?.name,
            ),
          ],
          experienceYears: Number(form.experienceYears),
          qualifications: form.qualification.trim()
            ? currentDoctor?.qualifications[0]?.qualification === form.qualification.trim()
              ? currentDoctor.qualifications
              : [{ qualification: form.qualification.trim(), institution: 'Provider supplied' }]
            : currentDoctor?.qualifications || [],
          bio: form.bio.trim(), consultationFee: Number(form.consultationFee),
          languages: form.languages.split(',').map((item) => item.trim()).filter(Boolean),
          consultationTypes: ['in_person', 'video'],
          ...(form.registrationNumber.trim() ? { registrationNumber: form.registrationNumber.trim() } : {}),
          registrationBody: form.registrationBody.trim(), nmrId: form.nmrId.trim(), hprId: form.hprId.trim(),
          systemOfMedicine: form.systemOfMedicine.trim(), timezone: form.timezone, consentToVerify: true,
          clinicIds: data?.doctor?.clinics.map((item) => item.id) || [],
          clinics: [{ id: data?.doctor?.clinics[0]?.id, name: form.clinicName.trim(), address: form.clinicAddress.trim(), city: form.clinicCity.trim(), state: form.clinicState.trim(), postalCode: form.clinicPostalCode.trim(), publicPhone: form.clinicPhone.trim(), timezone: form.timezone, latitude: Number(form.clinicLatitude), longitude: Number(form.clinicLongitude) }],
        }),
      });
      setNotice('Profile submitted for review. It is not public or verified until a reviewer records an official-source check.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The provider profile could not be submitted.');
    } finally { setSaving(false); }
  }

  async function addRule() {
    setSaving(true); setError('');
    try {
      await apiFetch('/doctor-intelligence/doctor-provider/me/schedules', {
        method: 'POST',
        body: JSON.stringify({ clinicId: rule.clinicId, weekday: Number(rule.weekday), startTime: rule.startTime, endTime: rule.endTime, slotMinutes: Number(rule.slotMinutes), consultationTypes: [rule.type], timezone: form.timezone }),
      });
      setNotice('Weekly schedule saved. Public slots now come from this rule.');
      await load();
    } catch (err) { setError(err instanceof ApiError ? err.message : 'The schedule rule could not be saved.'); }
    finally { setSaving(false); }
  }

  async function removeRule(id: string) {
    setSaving(true);
    try { await apiFetch(`/doctor-intelligence/doctor-provider/me/schedules/${id}`, { method: 'DELETE' }); await load(); }
    catch (err) { setError(err instanceof ApiError ? err.message : 'The schedule rule could not be deleted.'); }
    finally { setSaving(false); }
  }

  async function addException() {
    setSaving(true); setError('');
    try {
      await apiFetch('/doctor-intelligence/doctor-provider/me/exceptions', {
        method: 'POST',
        body: JSON.stringify({ clinicId: exception.clinicId, date: exception.date, type: exception.type, startTime: exception.startTime || undefined, endTime: exception.endTime || undefined, reason: exception.reason.trim() || undefined }),
      });
      setNotice('Schedule exception saved.');
      await load();
    } catch (err) { setError(err instanceof ApiError ? err.message : 'The schedule exception could not be saved.'); }
    finally { setSaving(false); }
  }

  if (loading) return <Card className="p-6 text-sm text-muted">Loading provider portal…</Card>;
  const doctor = data?.doctor || null;
  const clinics = doctor?.clinics || [];

  return (
    <div className="space-y-6">
      <PageHeader title="Provider portal" description="Submit a real provider profile, add a clinic, and maintain weekly availability. Nothing is published until an authorized reviewer records an official-source check." actions={<Link href="/doctors" className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-semibold text-navy hover:bg-page"><Stethoscope className="h-4 w-4" /> Public directory</Link>} />
      {error ? <Alert variant="error" title="Provider portal issue">{error}</Alert> : null}
      {notice ? <Alert variant="success">{notice}</Alert> : null}

      {doctor ? (
        <Card className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="text-base font-semibold text-navy">{doctor.name}</h2><p className="mt-1 text-sm text-muted">{doctor.specialties.join(', ')} · {doctor.experienceYears} years · ₹{doctor.consultationFee}</p></div>
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${doctor.verificationStatus === 'verified' ? 'bg-success-bg text-success' : 'bg-warning-bg text-warning'}`}>{doctor.verificationLabel || doctor.verificationStatus}</span>
          </div>
          <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <p className="text-muted">Profile: <span className="text-body">{doctor.profileStatus.replace(/_/g, ' ')}</span></p>
            <p className="text-muted">Registration: <span className="text-body">{doctor.registrationNumberMasked || 'Not provided'}</span></p>
            <p className="text-muted">Registration body: <span className="text-body">{doctor.registrationBody || 'Not provided'}</span></p>
            <p className="text-muted">NMR ID: <span className="text-body">{doctor.nmrId || 'Not provided'}</span></p>
            <p className="text-muted">Consent: <span className="text-body">{doctor.consentToVerify ? 'Recorded' : 'Missing'}</span></p>
            <p className="text-muted">Updated: <span className="text-body">{doctor.profileUpdatedAt ? new Date(doctor.profileUpdatedAt).toLocaleString() : 'Not provided'}</span></p>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted">{doctor.verificationExplanation}</p>
        </Card>
      ) : <Alert variant="info" title="No provider profile yet">Complete the application with your real registration details. Do not enter a placeholder credential for a live profile.</Alert>}

      <Card className="p-5">
        <h2 className="text-base font-semibold text-navy">{doctor ? 'Update provider profile' : 'Provider application'}</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Full name" value={form.fullName} onChange={(v) => setForm({ ...form, fullName: v })} />
          <label className="text-xs font-semibold text-muted">Primary specialty<select value={form.primarySpecialtyId} onChange={(e) => setForm({ ...form, primarySpecialtyId: e.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body">{specialties.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <Field label="Experience (years)" value={form.experienceYears} onChange={(v) => setForm({ ...form, experienceYears: v })} type="number" />
          <Field label="Consultation fee (INR)" value={form.consultationFee} onChange={(v) => setForm({ ...form, consultationFee: v })} type="number" />
          <Field label="Qualification" value={form.qualification} onChange={(v) => setForm({ ...form, qualification: v })} placeholder="e.g. MBBS" />
          <Field label="Languages (comma separated)" value={form.languages} onChange={(v) => setForm({ ...form, languages: v })} />
          <Field label="Registration number" value={form.registrationNumber} onChange={(v) => setForm({ ...form, registrationNumber: v })} placeholder={doctor ? 'Leave blank to keep the current number' : 'Stored hashed; shown masked'} />
          <Field label="Registration body" value={form.registrationBody} onChange={(v) => setForm({ ...form, registrationBody: v })} />
          <Field label="NMR ID (optional)" value={form.nmrId} onChange={(v) => setForm({ ...form, nmrId: v })} />
          <Field label="HPR ID (optional)" value={form.hprId} onChange={(v) => setForm({ ...form, hprId: v })} />
          <Field label="System of medicine" value={form.systemOfMedicine} onChange={(v) => setForm({ ...form, systemOfMedicine: v })} />
          <Field label="Timezone" value={form.timezone} onChange={(v) => setForm({ ...form, timezone: v })} />
        </div>
        <label className="mt-3 block text-xs font-semibold text-muted">Professional bio<textarea value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} rows={3} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body" placeholder="Describe your practice without guarantees or promotional claims." /></label>
        <h3 className="mt-5 text-sm font-semibold text-navy">Clinic</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Clinic name" value={form.clinicName} onChange={(v) => setForm({ ...form, clinicName: v })} />
          <Field label="Address" value={form.clinicAddress} onChange={(v) => setForm({ ...form, clinicAddress: v })} />
          <Field label="City" value={form.clinicCity} onChange={(v) => setForm({ ...form, clinicCity: v })} />
          <Field label="State" value={form.clinicState} onChange={(v) => setForm({ ...form, clinicState: v })} />
          <Field label="Postal code" value={form.clinicPostalCode} onChange={(v) => setForm({ ...form, clinicPostalCode: v })} />
          <Field label="Clinic phone" value={form.clinicPhone} onChange={(v) => setForm({ ...form, clinicPhone: v })} />
          <Field label="Latitude" value={form.clinicLatitude} onChange={(v) => setForm({ ...form, clinicLatitude: v })} type="number" />
          <Field label="Longitude" value={form.clinicLongitude} onChange={(v) => setForm({ ...form, clinicLongitude: v })} type="number" />
        </div>
        <label className="mt-4 flex items-start gap-2 rounded-lg bg-page p-3 text-xs text-body"><input type="checkbox" checked={form.consent} onChange={(e) => setForm({ ...form, consent: e.target.checked })} className="mt-0.5" /><span>I consent to verification of the registration details I submit against an official source. I understand that a reviewer must record the source and date before my profile can be published.</span></label>
        <Button className="mt-4" onClick={submitProfile} loading={saving} disabled={!form.consent}><ShieldCheck className="h-4 w-4" /> {doctor ? 'Save and resubmit for review' : 'Submit for review'}</Button>
        {doctor ? <p className="mt-2 text-xs text-muted">Updating the profile resets verification to pending.</p> : null}
      </Card>

      {doctor ? (
        <>
          <Card className="p-5">
            <div className="flex items-center gap-2"><CalendarClock className="h-5 w-5 text-teal" /><h2 className="text-base font-semibold text-navy">Weekly availability</h2></div>
            <p className="mt-1 text-sm text-muted">Public slots are generated from these rules in the clinic timezone. There are no global demo slots.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <label className="text-xs font-semibold text-muted">Clinic<select value={rule.clinicId} onChange={(e) => setRule({ ...rule, clinicId: e.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal">{clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}</select></label>
              <label className="text-xs font-semibold text-muted">Day<select value={rule.weekday} onChange={(e) => setRule({ ...rule, weekday: e.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal">{WEEKDAYS.map((day, index) => <option key={day} value={index}>{day}</option>)}</select></label>
              <Field label="Start" value={rule.startTime} onChange={(v) => setRule({ ...rule, startTime: v })} />
              <Field label="End" value={rule.endTime} onChange={(v) => setRule({ ...rule, endTime: v })} />
              <Field label="Slot minutes" value={rule.slotMinutes} onChange={(v) => setRule({ ...rule, slotMinutes: v })} type="number" />
              <label className="text-xs font-semibold text-muted">Type<select value={rule.type} onChange={(e) => setRule({ ...rule, type: e.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal"><option value="in_person">In person</option><option value="video">Video</option></select></label>
            </div>
            <Button className="mt-3" variant="secondary" onClick={addRule} loading={saving}>Add weekly rule</Button>
            <div className="mt-4 space-y-2">{data?.schedules.rules.length ? data.schedules.rules.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm"><span className="text-body"><strong className="text-navy">{WEEKDAYS[item.weekday]}</strong> · {item.startTime}–{item.endTime} · {item.slotMinutes} min · {item.consultationTypes.join(', ')}</span><Button variant="ghost" onClick={() => removeRule(item.id)} loading={saving}><Trash2 className="h-3.5 w-3.5" /> Remove</Button></div>) : <p className="text-sm text-muted">No weekly rules yet. Add one before patients can book.</p>}</div>
          </Card>

          <Card className="p-5">
            <h2 className="text-base font-semibold text-navy">Schedule exceptions</h2>
            <p className="mt-1 text-sm text-muted">Close a date or override the hours.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <label className="text-xs font-semibold text-muted">Clinic<select value={exception.clinicId} onChange={(e) => setException({ ...exception, clinicId: e.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal">{clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}</select></label>
              <Field label="Date" value={exception.date} onChange={(v) => setException({ ...exception, date: v })} type="date" />
              <label className="text-xs font-semibold text-muted">Type<select value={exception.type} onChange={(e) => setException({ ...exception, type: e.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal"><option value="closed">Closed</option><option value="custom">Custom hours</option></select></label>
              <Field label="Start (custom)" value={exception.startTime} onChange={(v) => setException({ ...exception, startTime: v })} />
              <Field label="End (custom)" value={exception.endTime} onChange={(v) => setException({ ...exception, endTime: v })} />
              <Field label="Reason" value={exception.reason} onChange={(v) => setException({ ...exception, reason: v })} />
            </div>
            <Button className="mt-3" variant="secondary" onClick={addException} loading={saving}>Add exception</Button>
            <div className="mt-4 space-y-2">{data?.schedules.exceptions.length ? data.schedules.exceptions.map((item) => <div key={item.id} className="rounded-lg border border-border p-3 text-sm text-body">{item.date} · {item.type === 'closed' ? 'Closed' : `${item.startTime || '—'}–${item.endTime || '—'}`}{item.reason ? ` · ${item.reason}` : ''}</div>) : <p className="text-sm text-muted">No exceptions.</p>}</div>
          </Card>
        </>
      ) : null}

      <Card className="p-5">
        <div className="flex items-center gap-2"><AlertCircle className="h-5 w-5 text-teal" /><h2 className="text-base font-semibold text-navy">Source status</h2></div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">{(data?.sourceStatus || []).map((source) => <div key={source.id} className="rounded-lg border border-border p-3"><div className="flex items-center justify-between gap-2"><p className="text-sm font-semibold text-navy">{source.name}</p><span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${source.configured ? 'bg-success-bg text-success' : 'bg-warning-bg text-warning'}`}>{source.status.replace(/_/g, ' ')}</span></div><p className="mt-1 text-xs text-muted">{source.note}</p></div>)}</div>
      </Card>

      <Card className="flex items-start gap-3 border-teal/30 bg-teal-soft/40 p-4 text-sm text-body"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-dark" /><p>Do not submit placeholder credentials. HPR/UHI are not configured here, so no registry result is claimed.</p></Card>
    </div>
  );
}

function Field({ label, value, onChange, placeholder, type = 'text' }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string; type?: string }) {
  return <label className="text-xs font-semibold text-muted">{label}<input type={type} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body" /></label>;
}
