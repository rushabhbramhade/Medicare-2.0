'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Bell, CheckCircle2, Clock, FileText, Plus, ScanLine, Trash2, XCircle } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { apiFetch, ApiError } from '@/lib/api';
import type { MedicationReminder, PrescriptionRecord, UserMedicine } from '@/lib/types';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function statusClass(status: string): string {
  if (status === 'active') return 'bg-success-bg text-success';
  if (status === 'completed') return 'bg-page text-muted';
  return 'bg-warning-bg text-warning';
}

export default function MyMedicinesPage() {
  const [medicines, setMedicines] = useState<UserMedicine[]>([]);
  const [reminders, setReminders] = useState<MedicationReminder[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    genericName: '',
    strength: '',
    form: 'tablet',
    instructions: '',
    startDate: today(),
    endDate: '',
  });
  const [reminderFor, setReminderFor] = useState<string | null>(null);
  const [reminderForm, setReminderForm] = useState({
    times: '09:00',
    frequency: 'daily' as 'daily' | 'weekly' | 'custom',
    startDate: today(),
    endDate: '',
  });

  const activeMedicines = useMemo(() => medicines.filter((item) => item.status === 'active'), [medicines]);
  const otherMedicines = useMemo(() => medicines.filter((item) => item.status !== 'active'), [medicines]);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [medicineData, reminderData, prescriptionData] = await Promise.all([
        apiFetch<{ items: UserMedicine[] }>('/medicine-intelligence/my-medicines'),
        apiFetch<{ items: MedicationReminder[] }>('/medicine-intelligence/reminders'),
        apiFetch<{ items: PrescriptionRecord[] }>('/medicine-intelligence/prescriptions'),
      ]);
      setMedicines(medicineData.items);
      setReminders(reminderData.items);
      setPrescriptions(prescriptionData.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Your medication records could not be loaded.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function addMedicine() {
    if (!form.name.trim()) {
      setError('Enter the medicine name exactly as confirmed.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<UserMedicine>('/medicine-intelligence/my-medicines', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name.trim(),
          genericName: form.genericName.trim(),
          strength: form.strength.trim(),
          form: form.form.trim(),
          instructions: form.instructions.trim(),
          startDate: form.startDate || undefined,
          endDate: form.endDate || undefined,
        }),
      });
      setForm({ name: '', genericName: '', strength: '', form: 'tablet', instructions: '', startDate: today(), endDate: '' });
      setNotice('Medicine added to your private list.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The medicine could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  async function setStatus(medicine: UserMedicine, status: 'active' | 'completed' | 'archived') {
    try {
      await apiFetch(`/medicine-intelligence/my-medicines/${medicine.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The medicine could not be updated.');
    }
  }

  async function removeMedicine(medicine: UserMedicine) {
    if (!window.confirm(`Remove ${medicine.name} and its reminders?`)) return;
    try {
      await apiFetch(`/medicine-intelligence/my-medicines/${medicine.id}`, { method: 'DELETE' });
      setNotice('Medicine and its reminders were removed.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The medicine could not be removed.');
    }
  }

  async function createReminder(medicine: UserMedicine) {
    const times = reminderForm.times.split(',').map((item) => item.trim()).filter(Boolean);
    if (!times.length || times.some((time) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) {
      setError('Enter reminder times as HH:mm, separated by commas.');
      return;
    }
    try {
      await apiFetch<MedicationReminder>('/medicine-intelligence/reminders', {
        method: 'POST',
        body: JSON.stringify({
          userMedicineId: medicine.id,
          times,
          frequency: reminderForm.frequency,
          startDate: reminderForm.startDate,
          endDate: reminderForm.endDate || undefined,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
        }),
      });
      setReminderFor(null);
      setReminderForm({ times: '09:00', frequency: 'daily', startDate: today(), endDate: '' });
      setNotice('Reminder saved. This environment does not send background push notifications; the schedule is shown here.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The reminder could not be saved.');
    }
  }

  async function markReminder(reminder: MedicationReminder, status: 'taken' | 'skipped') {
    try {
      await apiFetch(`/medicine-intelligence/reminders/${reminder.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The reminder status could not be saved.');
    }
  }

  async function deleteReminder(reminder: MedicationReminder) {
    if (!window.confirm('Delete this reminder?')) return;
    try {
      await apiFetch(`/medicine-intelligence/reminders/${reminder.id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The reminder could not be deleted.');
    }
  }

  async function deletePrescription(prescription: PrescriptionRecord) {
    if (!window.confirm('Delete this prescription scan and its file?')) return;
    try {
      await apiFetch(`/medicine-intelligence/prescriptions/${prescription.id}`, { method: 'DELETE' });
      setNotice('Prescription scan deleted.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The prescription could not be deleted.');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Medicines"
        description="Keep a private list of confirmed medicines, record your own instructions, and manage reminder schedules."
        actions={
          <Link href="/medicines/prescriptions" className="inline-flex items-center gap-2 rounded-lg bg-teal px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-dark">
            <ScanLine className="h-4 w-4" /> Scan prescription
          </Link>
        }
      />

      {error ? <Alert variant="error" title="Something needs attention">{error}</Alert> : null}
      {notice ? <Alert variant="info">{notice}</Alert> : null}

      <Card className="p-5">
        <h2 className="text-base font-semibold text-navy">Add a confirmed medicine</h2>
        <p className="mt-1 text-sm text-muted">Only enter details you have confirmed with a clinician, pharmacist, or the medicine pack.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-semibold text-muted">Medicine name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body" placeholder="Paracetamol" /></label>
          <label className="text-xs font-semibold text-muted">Generic name (optional)<input value={form.genericName} onChange={(event) => setForm({ ...form, genericName: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body" /></label>
          <label className="text-xs font-semibold text-muted">Strength (optional)<input value={form.strength} onChange={(event) => setForm({ ...form, strength: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body" placeholder="500 mg" /></label>
          <label className="text-xs font-semibold text-muted">Form<input value={form.form} onChange={(event) => setForm({ ...form, form: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body" /></label>
          <label className="text-xs font-semibold text-muted sm:col-span-2">Your confirmed instructions<textarea value={form.instructions} onChange={(event) => setForm({ ...form, instructions: event.target.value })} rows={2} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body" placeholder="Only what was confirmed for you" /></label>
          <label className="text-xs font-semibold text-muted">Start date<input type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body" /></label>
          <label className="text-xs font-semibold text-muted">End date (optional)<input type="date" value={form.endDate} onChange={(event) => setForm({ ...form, endDate: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body" /></label>
        </div>
        <Button className="mt-3" onClick={addMedicine} loading={saving}><Plus className="h-4 w-4" /> Add medicine</Button>
      </Card>

      {loading ? <Card className="p-6 text-sm text-muted">Loading your medicines…</Card> : null}

      {!loading ? (
        <Card className="p-5">
          <h2 className="text-base font-semibold text-navy">Active medicines ({activeMedicines.length})</h2>
          {activeMedicines.length ? (
            <div className="mt-3 space-y-3">
              {activeMedicines.map((medicine) => (
                <div key={medicine.id} className="rounded-lg border border-border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-navy">{medicine.name}</h3>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusClass(medicine.status)}`}>{medicine.status}</span>
                        <span className="rounded-full bg-page px-2 py-0.5 text-[11px] font-semibold text-muted">
                          {medicine.sourceClassification === 'catalogue_linked'
                            ? 'Source record'
                            : medicine.sourceClassification === 'prescription_confirmed'
                              ? 'Prescription confirmed'
                              : 'Entered by you'}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted">{[medicine.genericName, medicine.strength, medicine.form].filter(Boolean).join(' · ')}</p>
                      {medicine.instructions ? <p className="mt-2 text-sm text-body">{medicine.instructions}</p> : <p className="mt-2 text-xs text-muted">No confirmed instructions added.</p>}
                      <p className="mt-1 text-xs text-muted">{medicine.startDate ? `Start ${medicine.startDate}` : 'Start date not set'}{medicine.endDate ? ` · End ${medicine.endDate}` : ''}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="secondary" onClick={() => setReminderFor(reminderFor === medicine.id ? null : medicine.id)}><Bell className="h-3.5 w-3.5" /> Reminder</Button>
                      <Button variant="ghost" onClick={() => setStatus(medicine, 'completed')}>Mark completed</Button>
                      <Button variant="ghost" onClick={() => removeMedicine(medicine)}><Trash2 className="h-3.5 w-3.5" /> Remove</Button>
                    </div>
                  </div>

                  {reminderFor === medicine.id ? (
                    <div className="mt-3 rounded-lg border border-teal/30 bg-teal-soft/30 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-teal-dark">New reminder</p>
                      <div className="mt-2 grid gap-2 sm:grid-cols-4">
                        <label className="text-xs font-semibold text-muted">Times (HH:mm)<input value={reminderForm.times} onChange={(event) => setReminderForm({ ...reminderForm, times: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2 py-1.5 text-sm font-normal text-body" placeholder="09:00, 21:00" /></label>
                        <label className="text-xs font-semibold text-muted">Frequency<select value={reminderForm.frequency} onChange={(event) => setReminderForm({ ...reminderForm, frequency: event.target.value as typeof reminderForm.frequency })} className="mt-1 w-full rounded-lg border border-border bg-white px-2 py-1.5 text-sm font-normal text-body"><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="custom">Custom</option></select></label>
                        <label className="text-xs font-semibold text-muted">Start<input type="date" value={reminderForm.startDate} onChange={(event) => setReminderForm({ ...reminderForm, startDate: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2 py-1.5 text-sm font-normal text-body" /></label>
                        <label className="text-xs font-semibold text-muted">End (optional)<input type="date" value={reminderForm.endDate} onChange={(event) => setReminderForm({ ...reminderForm, endDate: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-white px-2 py-1.5 text-sm font-normal text-body" /></label>
                      </div>
                      <div className="mt-2 flex gap-2">
                        <Button onClick={() => createReminder(medicine)}>Save reminder</Button>
                        <Button variant="ghost" onClick={() => setReminderFor(null)}>Cancel</Button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : <p className="mt-3 text-sm text-muted">No active medicines. Add one above or scan a prescription.</p>}
        </Card>
      ) : null}

      {otherMedicines.length ? (
        <Card className="p-5">
          <h2 className="text-base font-semibold text-navy">Completed and archived</h2>
          <div className="mt-3 space-y-2">
            {otherMedicines.map((medicine) => (
              <div key={medicine.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3">
                <div>
                  <p className="text-sm font-medium text-navy">{medicine.name}</p>
                  <p className="text-xs text-muted">{medicine.status} · {[medicine.strength, medicine.form].filter(Boolean).join(' · ')}</p>
                </div>
                <div className="flex gap-2">
                  <Button variant="ghost" onClick={() => setStatus(medicine, 'active')}>Reactivate</Button>
                  <Button variant="ghost" onClick={() => removeMedicine(medicine)}><Trash2 className="h-3.5 w-3.5" /></Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <Card className="p-5">
        <div className="flex items-center gap-2">
          <Clock className="h-5 w-5 text-teal" />
          <h2 className="text-base font-semibold text-navy">Reminder schedule</h2>
        </div>
        <p className="mt-1 text-sm text-muted">No background push is configured. Mark a reminder taken or skipped manually.</p>
        {reminders.length ? (
          <div className="mt-3 space-y-2">
            {reminders.map((reminder) => (
              <div key={reminder.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3">
                <div>
                  <p className="text-sm font-semibold text-navy">{reminder.medicineName}</p>
                  <p className="text-xs text-muted">{reminder.times.join(', ')} · {reminder.frequency} · {reminder.timezone}</p>
                  <p className="text-xs text-muted">Last status: {reminder.lastStatus || 'not recorded'}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button variant="secondary" onClick={() => markReminder(reminder, 'taken')}><CheckCircle2 className="h-3.5 w-3.5" /> Taken</Button>
                  <Button variant="ghost" onClick={() => markReminder(reminder, 'skipped')}><XCircle className="h-3.5 w-3.5" /> Skipped</Button>
                  <Button variant="ghost" onClick={() => deleteReminder(reminder)}><Trash2 className="h-3.5 w-3.5" /></Button>
                </div>
              </div>
            ))}
          </div>
        ) : <p className="mt-3 text-sm text-muted">No reminders yet. Add one from an active medicine.</p>}
      </Card>

      <Card className="p-5">
        <div className="flex items-center gap-2">
          <FileText className="h-5 w-5 text-teal" />
          <h2 className="text-base font-semibold text-navy">Prescription scans</h2>
        </div>
        {prescriptions.length ? (
          <div className="mt-3 space-y-2">
            {prescriptions.map((prescription) => (
              <div key={prescription.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3">
                <div>
                  <p className="text-sm font-medium text-navy">{prescription.fileName}</p>
                  <p className="text-xs text-muted">{prescription.status} · {new Date(prescription.createdAt).toLocaleString()}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/medicines/prescriptions/${prescription.id}`}
                    className="rounded-lg border border-border bg-white px-3 py-2 text-xs font-semibold text-navy hover:bg-page"
                  >
                    {prescription.status === 'extracted' ? 'Review candidates' : 'View'}
                  </Link>
                  <Button variant="ghost" onClick={() => deletePrescription(prescription)}><Trash2 className="h-3.5 w-3.5" /> Delete</Button>
                </div>
              </div>
            ))}
          </div>
        ) : <p className="mt-3 text-sm text-muted">No prescription scans yet.</p>}
      </Card>
    </div>
  );
}
