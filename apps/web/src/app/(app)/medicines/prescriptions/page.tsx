'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, FileText, ScanLine, ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { PrescriptionReview } from '@/components/prescription-review';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { apiFetch, apiUpload, ApiError } from '@/lib/api';
import type { PrescriptionRecord } from '@/lib/types';

export default function PrescriptionScannerPage() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<'idle' | 'uploading' | 'processing' | 'review' | 'confirmed'>('idle');
  const [record, setRecord] = useState<PrescriptionRecord | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function startScan() {
    if (!file) {
      setError('Choose a prescription file first.');
      return;
    }
    if (!consent) {
      setError('Confirm that you have permission to upload and review this prescription.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    setStage('uploading');
    setProgress(0);
    try {
      const form = new FormData();
      form.append('file', file);
      const uploaded = await apiUpload<PrescriptionRecord>(
        '/medicine-intelligence/prescriptions',
        form,
        (percent) => setProgress(percent),
      );
      setRecord(uploaded);
      setStage('processing');
      const processed = await apiFetch<PrescriptionRecord>(
        `/medicine-intelligence/prescriptions/${uploaded.id}/process`,
        { method: 'POST' },
      );
      setRecord(processed);
      setStage('review');
      if (processed.status === 'failed') {
        setError(processed.error || 'The prescription could not be read. Enter the medicines manually.');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The prescription scan failed. Try again or add the medicine manually.');
      setStage('idle');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Prescription scanner"
        description="Upload a prescription, review OCR candidates, and confirm only the details you have checked. Nothing is saved automatically."
        actions={
          <Link href="/medicines/my" className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-semibold text-navy hover:bg-page">
            My Medicines
          </Link>
        }
      />

      {error ? <Alert variant="error" title="Scan issue">{error}</Alert> : null}
      {notice ? <Alert variant="success">{notice}</Alert> : null}

      <Card className="p-5">
        <h2 className="text-base font-semibold text-navy">1. Choose a prescription</h2>
        <p className="mt-1 text-sm text-muted">PDF, JPG, PNG, WEBP, HEIC or TXT · up to 25 MB · stored privately.</p>
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.txt,application/pdf,image/*,text/plain"
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null);
            setStage('idle');
            setRecord(null);
            setError('');
            setNotice('');
          }}
          className="mt-3 block w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
        />
        <label className="mt-3 flex items-start gap-2 rounded-lg border border-border bg-page p-3 text-sm text-body">
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-0.5" />
          <span>I have permission to upload this prescription and understand that extracted text may be sent to the configured AI service for OCR processing.</span>
        </label>
        <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-muted">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
          <span>OCR can misread names, strengths, and instructions. Review every field against the original prescription before saving. This tool does not prescribe, dose, or replace a pharmacist.</span>
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button onClick={startScan} loading={busy} disabled={!file || !consent || stage === 'confirmed'}>
            <ScanLine className="h-4 w-4" />
            {stage === 'uploading' ? `Uploading ${progress}%` : stage === 'processing' ? 'Reading prescription…' : 'Scan prescription'}
          </Button>
          {file ? <span className="text-xs text-muted">{file.name} · {(file.size / 1024).toFixed(0)} KB</span> : null}
        </div>
        {stage === 'uploading' ? <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-page"><div className="h-full bg-teal transition-all" style={{ width: `${progress}%` }} /></div> : null}
      </Card>

      {record ? (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-teal" />
              <div>
                <p className="text-sm font-semibold text-navy">{record.fileName}</p>
                <p className="text-xs text-muted">Status: {record.status}{record.extraction?.method ? ` · ${record.extraction.method}` : ''}</p>
              </div>
            </div>
            {record.extraction?.provider ? <span className="rounded-full bg-page px-2 py-1 text-[11px] font-semibold text-muted">{record.extraction.provider}</span> : null}
          </div>

          {record.extraction?.notes?.length ? (
            <ul className="mt-3 space-y-1 rounded-lg bg-page p-3 text-xs text-body">
              {record.extraction.notes.map((note) => <li key={note}>• {note}</li>)}
            </ul>
          ) : null}

          {stage === 'review' && record.status === 'extracted' ? (
            <PrescriptionReview
              key={record.id}
              record={record}
              onConfirmed={() => {
                setStage('confirmed');
                setNotice('Reviewed medicines were saved to My Medicines. Add reminder times there if needed.');
              }}
            />
          ) : null}

          {stage === 'confirmed' ? (
            <div className="mt-4 rounded-lg border border-success/30 bg-success-bg p-4 text-sm text-success">
              <div className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4" /> Confirmed and saved</div>
              <p className="mt-1">Open My Medicines to add reminder times or edit your instructions.</p>
              <Link href="/medicines/my" className="mt-2 inline-flex font-semibold underline">Go to My Medicines</Link>
            </div>
          ) : null}

          {record.extraction?.text ? (
            <details className="mt-4 rounded-lg border border-border p-3">
              <summary className="cursor-pointer text-sm font-semibold text-navy">Extracted text (review only)</summary>
              <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs text-body">{record.extraction.text}</pre>
            </details>
          ) : null}
        </Card>
      ) : null}

      <Card className="flex items-start gap-3 border-teal/30 bg-teal-soft/40 p-4 text-sm text-body">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-dark" />
        <p>Prescription files are stored in a private bucket. Only your authenticated account can access them. Delete a scan from My Medicines when you no longer need it.</p>
      </Card>
    </div>
  );
}
