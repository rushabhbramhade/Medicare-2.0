'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, CheckCircle2, Info, Scale, ShieldAlert } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { apiFetch, ApiError } from '@/lib/api';
import type { MedicineDetailResponse, UserMedicine } from '@/lib/types';

export default function MedicineDetailPage() {
  const params = useParams<{ id: string }>();
  const rawId = typeof params.id === 'string' ? params.id : '';
  let id = rawId;
  try {
    id = decodeURIComponent(rawId);
  } catch {
    id = rawId;
  }
  const [data, setData] = useState<MedicineDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [instructions, setInstructions] = useState('');

  useEffect(() => {
    apiFetch<MedicineDetailResponse>(`/medicine-intelligence/medicines/${encodeURIComponent(id)}`)
      .then(setData)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Medicine details could not be loaded.'))
      .finally(() => setLoading(false));
  }, [id]);

  async function saveToMyMedicines() {
    if (!data) return;
    setSaving(true);
    setError('');
    try {
      await apiFetch<UserMedicine>('/medicine-intelligence/my-medicines', {
        method: 'POST',
        body: JSON.stringify({
          medicineId: data.medicine.id,
          name: data.medicine.displayName,
          genericName: data.medicine.genericName,
          strength: data.medicine.ingredients.map((item) => item.strength).filter(Boolean).join(', '),
          form: data.medicine.dosageForm,
          instructions,
        }),
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The medicine could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Card className="p-6 text-sm text-muted">Loading medicine details…</Card>;
  if (error || !data) return <Alert variant="error" title="Medicine unavailable">{error || 'Record not found.'}</Alert>;

  const medicine = data.medicine;
  const isWebProduct = medicine.source.type === 'web_product';

  return (
    <div className="space-y-6">
      <Link href="/medicines" className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal">
        <ArrowLeft className="h-4 w-4" /> Back to medicines
      </Link>

      <PageHeader
        title={medicine.displayName}
        description={isWebProduct ? `${medicine.product?.pack || 'Live retail listing'}${medicine.manufacturer ? ` · ${medicine.manufacturer}` : ''}` : `${medicine.genericName}${medicine.dosageForm ? ` · ${medicine.dosageForm}` : ''}${medicine.route ? ` · ${medicine.route}` : ''}`}
        actions={
          <Link href={`/medicines/compare?ids=${encodeURIComponent(medicine.id)}`} className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-semibold text-navy hover:bg-page">
            <Scale className="h-4 w-4" /> Compare
          </Link>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="text-base font-semibold text-navy">Product identity</h2>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Generic name</dt><dd className="mt-0.5 text-body">{medicine.genericName || (isWebProduct ? 'See product label' : 'Not provided')}</dd></div>
              <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Brand</dt><dd className="mt-0.5 text-body">{medicine.brandName || 'Not provided'}</dd></div>
              <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Dosage form</dt><dd className="mt-0.5 text-body">{medicine.dosageForm}</dd></div>
              <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Route</dt><dd className="mt-0.5 text-body">{medicine.route}</dd></div>
              <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Active ingredients</dt><dd className="mt-0.5 text-body">{medicine.ingredients.length ? medicine.ingredients.map((item) => `${item.name} ${item.strength}`).join(', ') : isWebProduct ? 'See product label' : 'Not provided'}</dd></div>
              <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Prescription</dt><dd className="mt-0.5 text-body">{medicine.prescriptionOnly === null ? (isWebProduct ? 'Check the product label' : 'Not provided by this source') : medicine.prescriptionOnly ? 'Prescription only' : 'Over the counter (verify locally)'}</dd></div>
              <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Manufacturer</dt><dd className="mt-0.5 text-body">{medicine.manufacturer || 'Not provided'}</dd></div>
              <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Region</dt><dd className="mt-0.5 text-body">{medicine.source.region}</dd></div>
              {isWebProduct ? (
                <>
                  <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Retailer</dt><dd className="mt-0.5 text-body">{medicine.product?.retailer || medicine.source.name}</dd></div>
                  <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Pack size</dt><dd className="mt-0.5 text-body">{medicine.product?.pack || 'See product page'}</dd></div>
                  <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Listed price</dt><dd className="mt-0.5 text-body">{medicine.product?.price || 'See product page'}</dd></div>
                  <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">MRP</dt><dd className="mt-0.5 text-body">{medicine.product?.mrp || 'Not provided'}</dd></div>
                </>
              ) : null}
            </dl>
          </Card>

          <Card className="p-5">
            <h2 className="text-base font-semibold text-navy">Overview</h2>
            <p className="mt-2 text-sm leading-relaxed text-body">{medicine.overview}</p>
            <InfoSection title="Common uses" items={medicine.uses} />
            <InfoSection title="Possible side effects" items={medicine.sideEffects} />
            <InfoSection title="Warnings and precautions" items={medicine.warnings} variant="warning" />
            {medicine.storage ? (
              <div className="mt-4 rounded-lg bg-page p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Storage</p>
                <p className="mt-1 text-sm text-body">{medicine.storage}</p>
              </div>
            ) : null}
            {medicine.labelSections?.length ? (
              <div className="mt-4 space-y-3">
                {medicine.labelSections.map((section) => (
                  <details key={`${section.title}-${section.text.slice(0, 20)}`} className="rounded-lg border border-border p-3">
                    <summary className="cursor-pointer text-sm font-semibold text-navy">{section.title}</summary>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-body">{section.text}</p>
                  </details>
                ))}
              </div>
            ) : null}
          </Card>

          <Alert variant="warning" title="Do not use this page as a prescription">
            {data.disclaimer} Do not start, stop, or change a medicine based only on this record. Ask a clinician or
            pharmacist. For an emergency, call 112.
          </Alert>
        </div>

        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="text-base font-semibold text-navy">Source</h2>
            {isWebProduct && medicine.product?.imageUrl ? (
              <img src={medicine.product.imageUrl} alt="" className="mt-3 h-24 w-24 rounded-lg border border-border bg-white object-contain p-2" />
            ) : null}
            <p className="mt-2 text-sm font-medium text-body">{medicine.source.name}</p>
            <p className="mt-1 text-xs text-muted">Region: {medicine.source.region}</p>
            <p className="mt-1 text-xs text-muted">Source updated: {medicine.sourceUpdatedAt ? new Date(medicine.sourceUpdatedAt).toLocaleString() : 'Not provided'}</p>
            <p className="mt-1 text-xs text-muted">Retrieved: {medicine.retrievedAt ? new Date(medicine.retrievedAt).toLocaleString() : 'Not provided'}</p>
            <p className="mt-1 text-xs text-muted">Retrieval state: {medicine.cacheStatus === 'cached' ? 'Cached' : 'Live'}</p>
            {medicine.sourceRecordUrl || medicine.source.url ? (
              <a href={medicine.sourceRecordUrl || medicine.source.url} target="_blank" rel="noreferrer" className="mt-2 inline-flex text-sm font-semibold text-teal">
                {isWebProduct ? 'Open product page' : 'Open official source record'}
              </a>
            ) : null}
            <div className={`mt-3 rounded-lg p-3 text-xs ${medicine.source.region === 'US' ? 'bg-warning-bg text-warning' : 'bg-page text-body'}`}>
              {isWebProduct
                ? 'Live retail listing. Price, pack size, stock and availability can change. Confirm composition and dose with a pharmacist.'
                : medicine.source.region === 'US'
                  ? 'US reference or label data. It does not establish Indian approval, Indian market availability, price, or Indian prescribing guidance.'
                  : 'Reference information only. Confirm the medicine and any instructions with a licensed clinician or pharmacist.'}
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="text-base font-semibold text-navy">Save to My Medicines</h2>
            <p className="mt-1 text-sm text-muted">Add your own confirmed instructions. This does not prescribe or change a dose.</p>
            <label className="mt-3 block text-sm font-medium text-navy">
              Your instructions (optional)
              <textarea
                value={instructions}
                onChange={(event) => setInstructions(event.target.value)}
                rows={3}
                className="mt-1 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
                placeholder="Only what a clinician or pharmacist confirmed for you"
              />
            </label>
            <Button className="mt-3 w-full" onClick={saveToMyMedicines} loading={saving} disabled={saved}>
              {saved ? <CheckCircle2 className="h-4 w-4" /> : null}
              {saved ? 'Saved' : 'Save to My Medicines'}
            </Button>
            {saved ? (
              <Link href="/medicines/my" className="mt-2 inline-flex w-full items-center justify-center rounded-lg border border-border bg-white px-3 py-2 text-sm font-semibold text-navy hover:bg-page">
                Open My Medicines
              </Link>
            ) : null}
            {error ? <p className="mt-2 text-xs text-error">{error}</p> : null}
          </Card>

          <Card className="flex items-start gap-3 border-teal/30 bg-teal-soft/40 p-4 text-sm text-body">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-teal-dark" />
            <p>This module informs and organizes. It does not diagnose, prescribe, or recommend a substitution.</p>
          </Card>
        </div>
      </div>
    </div>
  );
}

function InfoSection({ title, items, variant = 'default' }: { title: string; items: string[]; variant?: 'default' | 'warning' }) {
  if (!items.length) return null;
  return (
    <div className="mt-4">
      <h3 className="text-sm font-semibold text-navy">{title}</h3>
      <ul className="mt-2 space-y-1.5">
        {items.map((item) => (
          <li key={item} className={`flex items-start gap-2 text-sm ${variant === 'warning' ? 'text-warning' : 'text-body'}`}>
            <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${variant === 'warning' ? 'bg-warning' : 'bg-teal'}`} />
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
