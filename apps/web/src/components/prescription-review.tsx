'use client';

import { useMemo, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { apiFetch, ApiError } from '@/lib/api';
import type { PrescriptionRecord } from '@/lib/types';

interface EditableCandidate {
  name: string;
  strength: string;
  form: string;
  frequency: string;
  duration: string;
  instructions: string;
  confidence: 'high' | 'medium' | 'low';
  rawText: string;
  selected: boolean;
  reviewed: boolean;
}

export function PrescriptionReview({
  record,
  onConfirmed,
}: {
  record: PrescriptionRecord;
  onConfirmed?: () => void;
}) {
  const [candidates, setCandidates] = useState<EditableCandidate[]>(() =>
    (record.extraction?.medicines ?? []).map((item) => ({
      name: item.name,
      strength: item.strength,
      form: item.form,
      frequency: item.frequency,
      duration: item.duration,
      instructions: [item.frequency, item.duration].filter(Boolean).join(' '),
      confidence: item.confidence,
      rawText: item.rawText,
      selected: true,
      reviewed: false,
    })),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedCount = useMemo(
    () => candidates.filter((item) => item.selected && item.reviewed && item.name.trim()).length,
    [candidates],
  );

  function updateCandidate(index: number, patch: Partial<EditableCandidate>) {
    setCandidates((current) =>
      current.map((item, position) => (position === index ? { ...item, ...patch } : item)),
    );
  }

  async function confirmSelected() {
    if (selectedCount === 0) {
      setError('Select and explicitly review at least one medicine against the original prescription.');
      return;
    }
    if (candidates.some((item) => item.selected && !item.reviewed)) {
      setError('Review every selected candidate against the original prescription, or deselect it.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/medicine-intelligence/prescriptions/${record.id}/confirm`, {
        method: 'POST',
        body: JSON.stringify({
          medicines: candidates
            .filter((item) => item.selected && item.reviewed && item.name.trim())
            .map((item) => ({
              name: item.name.trim(),
              strength: item.strength.trim(),
              form: item.form.trim(),
              instructions: item.instructions.trim(),
              reviewed: item.reviewed,
            })),
        }),
      });
      setNotice('Reviewed medicines were saved to My Medicines. Add reminder times there if needed.');
      onConfirmed?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The reviewed medicines could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  if (!candidates.length) {
    return (
      <div className="mt-4 rounded-lg border border-dashed border-border p-5 text-center">
        <p className="text-sm font-semibold text-navy">No medicine candidates were detected</p>
        <p className="mt-1 text-sm text-muted">
          Review the original prescription and add the medicine manually. Do not guess a name or dose.
        </p>
      </div>
    );
  }

  if (notice) {
    return <Alert variant="success">{notice}</Alert>;
  }

  return (
    <div className="mt-5">
      {error ? <Alert variant="error" title="Review issue">{error}</Alert> : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-navy">Review candidate medicines</h3>
        <p className="text-xs text-muted">{selectedCount} selected</p>
      </div>
      <div className="mt-3 space-y-3">
        {candidates.map((candidate, index) => (
          <div
            key={`${candidate.name}-${index}`}
            className={`rounded-lg border p-3 ${candidate.selected ? 'border-teal/50 bg-teal-soft/20' : 'border-border'}`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <label className="flex items-start gap-2 text-sm font-medium text-navy">
                <input
                  type="checkbox"
                  checked={candidate.selected}
                  onChange={(event) => updateCandidate(index, { selected: event.target.checked })}
                  className="mt-1"
                />
                Candidate {index + 1}
              </label>
              <span
                className={`rounded-full px-2 py-1 text-[11px] font-semibold ${candidate.confidence === 'high' ? 'bg-success-bg text-success' : candidate.confidence === 'medium' ? 'bg-warning-bg text-warning' : 'bg-page text-muted'}`}
              >
                {candidate.confidence} confidence
              </span>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-xs font-semibold text-muted">
                Name
                <input
                  value={candidate.name}
                  onChange={(event) => updateCandidate(index, { name: event.target.value })}
                  className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body"
                />
              </label>
              <label className="text-xs font-semibold text-muted">
                Strength
                <input
                  value={candidate.strength}
                  onChange={(event) => updateCandidate(index, { strength: event.target.value })}
                  className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body"
                />
              </label>
              <label className="text-xs font-semibold text-muted">
                Form
                <input
                  value={candidate.form}
                  onChange={(event) => updateCandidate(index, { form: event.target.value })}
                  className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body"
                />
              </label>
              <label className="text-xs font-semibold text-muted">
                Confirmed instructions
                <input
                  value={candidate.instructions}
                  onChange={(event) => updateCandidate(index, { instructions: event.target.value })}
                  placeholder={candidate.frequency || candidate.duration ? `${candidate.frequency} ${candidate.duration}`.trim() : 'Only if confirmed'}
                  className="mt-1 w-full rounded-lg border border-border bg-white px-2.5 py-2 text-sm font-normal text-body"
                />
              </label>
            </div>
            <label className="mt-3 flex items-start gap-2 rounded-lg bg-page p-2.5 text-xs text-body">
              <input
                type="checkbox"
                checked={candidate.reviewed}
                onChange={(event) => updateCandidate(index, { reviewed: event.target.checked })}
                className="mt-0.5"
              />
              <span>I checked the name, strength and form against the original prescription.</span>
            </label>
            <p className="mt-2 text-[11px] text-muted">OCR line: {candidate.rawText}</p>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={confirmSelected} loading={busy} disabled={selectedCount === 0}>
          <CheckCircle2 className="h-4 w-4" /> Confirm selected ({selectedCount})
        </Button>
      </div>
    </div>
  );
}
