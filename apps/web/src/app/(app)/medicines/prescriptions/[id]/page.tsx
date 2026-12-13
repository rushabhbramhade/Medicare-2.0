'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { CheckCircle2, FileText, ScanLine } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { PrescriptionReview } from '@/components/prescription-review';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { apiFetch, ApiError } from '@/lib/api';
import type { PrescriptionRecord } from '@/lib/types';

export default function PrescriptionDetailPage() {
  const params = useParams<{ id: string }>();
  const [record, setRecord] = useState<PrescriptionRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    apiFetch<PrescriptionRecord>(`/medicine-intelligence/prescriptions/${params.id}`)
      .then((data) => {
        setRecord(data);
        setConfirmed(data.status === 'confirmed');
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'The prescription could not be loaded.'))
      .finally(() => setLoading(false));
  }, [params.id]);

  if (loading) return <Card className="p-6 text-sm text-muted">Loading prescription…</Card>;
  if (error || !record) return <Alert variant="error" title="Prescription issue">{error || 'Prescription not found.'}</Alert>;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Review prescription"
        description="Check each OCR candidate against the original prescription before saving it to My Medicines."
        actions={
          <Link href="/medicines/my" className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-semibold text-navy hover:bg-page">
            My Medicines
          </Link>
        }
      />

      <Alert variant="warning" title="Human confirmation required">
        OCR can misread names, strengths, and instructions. Nothing is saved until you select and explicitly review each medicine.
      </Alert>

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-teal" />
            <div>
              <p className="text-sm font-semibold text-navy">{record.fileName}</p>
              <p className="text-xs text-muted">
                Status: {record.status}
                {record.extraction?.method ? ` · ${record.extraction.method}` : ''}
              </p>
            </div>
          </div>
          {record.extraction?.provider ? (
            <span className="rounded-full bg-page px-2 py-1 text-[11px] font-semibold text-muted">{record.extraction.provider}</span>
          ) : null}
        </div>

        {record.extraction?.notes?.length ? (
          <ul className="mt-3 space-y-1 rounded-lg bg-page p-3 text-xs text-body">
            {record.extraction.notes.map((note) => <li key={note}>• {note}</li>)}
          </ul>
        ) : null}

        {confirmed ? (
          <div className="mt-4 rounded-lg border border-success/30 bg-success-bg p-4 text-sm text-success">
            <div className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4" /> Confirmed and saved</div>
            <p className="mt-1">These medicines are in My Medicines. Add reminder times or edit your instructions there.</p>
            <Link href="/medicines/my" className="mt-2 inline-flex font-semibold underline">Go to My Medicines</Link>
          </div>
        ) : record.status === 'extracted' ? (
          <PrescriptionReview
            key={record.id}
            record={record}
            onConfirmed={() => setConfirmed(true)}
          />
        ) : (
          <div className="mt-4 rounded-lg border border-dashed border-border p-5 text-sm text-muted">
            <p className="flex items-center gap-2 font-semibold text-navy"><ScanLine className="h-4 w-4" /> This scan has no reviewable candidates</p>
            <p className="mt-1">Upload the prescription again or add the medicine manually. Do not guess a name or dose.</p>
            <Link href="/medicines/prescriptions" className="mt-3 inline-flex rounded-lg bg-teal px-4 py-2 text-sm font-semibold text-white">Scan another prescription</Link>
          </div>
        )}

        {record.extraction?.text ? (
          <details className="mt-4 rounded-lg border border-border p-3">
            <summary className="cursor-pointer text-sm font-semibold text-navy">Extracted text (review only)</summary>
            <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs text-body">{record.extraction.text}</pre>
          </details>
        ) : null}
      </Card>
    </div>
  );
}
