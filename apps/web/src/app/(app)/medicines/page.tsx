'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BadgeIndianRupee,
  CheckCircle2,
  Database,
  ExternalLink,
  ListChecks,
  Pill,
  ScanLine,
  Scale,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { apiFetch, ApiError } from '@/lib/api';
import type { MedicineRecord, MedicineSearchResponse, MedicineSourceHealth } from '@/lib/types';

const QUICK_ACTIONS = [
  { href: '/medicines/prescriptions', icon: ScanLine, title: 'Scan prescription', description: 'Upload a prescription and review candidate details before saving.' },
  { href: '/medicines/my', icon: ListChecks, title: 'My Medicines', description: 'Manage confirmed medicines and reminders.' },
  { href: '/medicines/compare', icon: Scale, title: 'Compare medicines', description: 'Compare factual ingredients, form, route and source.' },
  { href: '/medicines/prices', icon: BadgeIndianRupee, title: 'Official price links', description: 'Open NPPA and CDSCO resources; no live prices are invented.' },
];

export default function MedicinesPage() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [form, setForm] = useState('');
  const [region, setRegion] = useState<'IN' | 'US'>('IN');
  const [results, setResults] = useState<MedicineSearchResponse | null>(null);
  const [sources, setSources] = useState<MedicineSourceHealth[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    apiFetch<{ items: MedicineSourceHealth[] }>('/medicine-intelligence/sources/status')
      .then((data) => setSources(data.items))
      .catch(() => undefined);
  }, []);

  async function search(term = query, dosageForm = form, nextRegion = region) {
    if (term.trim().length < 2) {
      setError('Enter at least two characters. The connected reference databases need a medicine name.');
      setResults(null);
      return;
    }
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    params.set('q', term.trim());
    if (dosageForm) params.set('form', dosageForm);
    params.set('region', nextRegion);
    params.set('limit', '20');
    try {
      const data = await apiFetch<MedicineSearchResponse>(`/medicine-intelligence/search?${params.toString()}`);
      setResults(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Medicine search is unavailable right now.');
    } finally {
      setLoading(false);
    }
  }

  function toggleCompare(id: string) {
    setSelected((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= 3) return current;
      return [...current, id];
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Medicine Intelligence"
        description="Search live web product listings and public medicine references, open the real product page, compare factual details, and keep your own medication list. No demo catalogue is used."
        actions={
          <Link href="/medicines/my" className="inline-flex items-center gap-2 rounded-lg bg-teal px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-dark">
            <ListChecks className="h-4 w-4" /> My Medicines
          </Link>
        }
      />

      <Card className="p-5">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void search();
          }}
          className="grid gap-3 sm:grid-cols-[1fr_auto_auto_auto]"
        >
          <label className="sr-only" htmlFor="medicine-query">Search medicines</label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              id="medicine-query"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Try Dolo 650, Crocin, metformin, azithromycin…"
              className="w-full rounded-lg border border-border bg-white py-2.5 pl-9 pr-3 text-sm text-body outline-none focus:border-teal focus:ring-2 focus:ring-teal/20"
            />
          </div>
          <select
            value={form}
            onChange={(event) => setForm(event.target.value)}
            aria-label="Filter by dosage form"
            className="rounded-lg border border-border bg-white px-3 py-2.5 text-sm text-body"
          >
            <option value="">All forms</option>
            <option value="tablet">Tablet</option>
            <option value="capsule">Capsule</option>
            <option value="inhaler">Inhaler</option>
            <option value="solution">Solution</option>
          </select>
          <select
            value={region}
            onChange={(event) => setRegion(event.target.value === 'US' ? 'US' : 'IN')}
            aria-label="Reference region"
            className="rounded-lg border border-border bg-white px-3 py-2.5 text-sm text-body"
          >
            <option value="IN">India context</option>
            <option value="US">US context</option>
          </select>
          <Button type="submit" loading={loading}>Search</Button>
        </form>
        <p className="mt-3 text-xs leading-relaxed text-muted">
          {results?.sourceNotice ||
            'Live web product search plus public reference databases. Product links open the retailer page. No result proves composition, approval, stock, or suitability.'}
        </p>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {QUICK_ACTIONS.map((action) => {
          const Icon = action.icon;
          return (
            <Link key={action.href} href={action.href} className="group rounded-xl border border-border bg-surface p-4 transition hover:border-teal/50 hover:shadow-sm">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-soft text-teal">
                <Icon className="h-5 w-5" />
              </span>
              <h2 className="mt-3 text-sm font-semibold text-navy">{action.title}</h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">{action.description}</p>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-teal">
                Open <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          );
        })}
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-teal" />
            <h2 className="text-sm font-semibold text-navy">Connected sources</h2>
          </div>
          <p className="text-xs text-muted">Public APIs · server-side queries · source status is not clinical validation.</p>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {sources.map((source) => (
            <div key={source.id} className="rounded-lg border border-border bg-page px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-xs font-semibold text-navy">{source.name}</p>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${source.configured ? 'bg-success-bg text-success' : 'bg-warning-bg text-warning'}`}>
                  {source.status.replace(/_/g, ' ')}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-muted">{source.region}{source.note ? ` · ${source.note}` : ''}</p>
            </div>
          ))}
          {sources.length === 0 ? <p className="text-xs text-muted">Loading source status…</p> : null}
        </div>
      </Card>

      {error ? <Alert variant="error" title="Search needs attention">{error}</Alert> : null}

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-navy">Reference results</h2>
            <p className="mt-1 text-sm text-muted">
              {results ? `${results.total} result${results.total === 1 ? '' : 's'} · ${results.coverage.requestedRegion} context` : 'Enter a medicine name to search.'}
            </p>
          </div>
          {selected.length >= 2 ? (
            <Button onClick={() => router.push(`/medicines/compare?ids=${selected.map(encodeURIComponent).join(',')}`)}>
              <Scale className="h-4 w-4" /> Compare selected ({selected.length})
            </Button>
          ) : (
            <p className="text-xs text-muted">Select 2–3 records to compare.</p>
          )}
        </div>

        {loading ? (
          <p className="mt-4 text-sm text-muted">Querying connected sources…</p>
        ) : results?.items.length ? (
          <>
            <div className="mt-3 rounded-lg border border-warning/30 bg-warning-bg/50 p-3 text-xs leading-relaxed text-warning">
              {results.coverage.message}
            </div>
            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              {results.items.map((medicine) => (
                <MedicineCard
                  key={medicine.id}
                  medicine={medicine}
                  selected={selected.includes(medicine.id)}
                  onToggle={() => toggleCompare(medicine.id)}
                />
              ))}
            </div>
          </>
        ) : results ? (
          <div className="mt-4 rounded-lg border border-dashed border-border p-6 text-center">
            <Pill className="mx-auto h-8 w-8 text-muted" />
            <p className="mt-2 text-sm font-medium text-navy">No matching source records</p>
            <p className="mt-1 text-sm text-muted">Try a brand name (for example Dolo 650 or Crocin), a generic name (for example metformin), remove the form filter, or check the source status above.</p>
            <Button variant="secondary" className="mt-3" onClick={() => { setQuery(''); setForm(''); setResults(null); setError(''); }}>
              Clear search
            </Button>
          </div>
        ) : (
          <div className="mt-4 rounded-lg border border-dashed border-border p-6 text-center">
            <Search className="mx-auto h-8 w-8 text-muted" />
            <p className="mt-2 text-sm font-medium text-navy">Search a real reference source</p>
            <p className="mt-1 text-sm text-muted">Use a generic or brand name. Every result shows its source, region and retrieval state.</p>
          </div>
        )}
      </Card>

      <Alert variant="info" title="Safety and scope">
        <span className="flex items-start gap-2">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Medicine records are informational and do not tell you what to take. US label data does not establish Indian approval, availability or prescribing guidance. Do not start, stop, or change a medicine based only on this page. Ask a clinician or pharmacist. For an emergency, call 112.</span>
        </span>
      </Alert>
    </div>
  );
}

function MedicineCard({ medicine, selected, onToggle }: { medicine: MedicineRecord; selected: boolean; onToggle: () => void }) {
  const rxLabel =
    medicine.prescriptionOnly === null
      ? 'Prescription status not provided'
      : medicine.prescriptionOnly
        ? 'Prescription only'
        : 'Over the counter';
  const isWebProduct = medicine.source.type === 'web_product';
  const subtitle = isWebProduct
    ? [medicine.product?.pack, medicine.manufacturer ? `By ${medicine.manufacturer}` : ''].filter(Boolean).join(' · ') || 'Live retail listing'
    : `${medicine.genericName} · ${medicine.dosageForm || 'Form not provided'} · ${medicine.route || 'Route not provided'}`;
  return (
    <div className={`rounded-lg border p-4 ${selected ? 'border-teal bg-teal-soft/30' : 'border-border'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          {isWebProduct && medicine.product?.imageUrl ? (
            <img src={medicine.product.imageUrl} alt="" className="h-14 w-14 shrink-0 rounded-lg border border-border bg-white object-contain p-1" />
          ) : null}
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-navy">{medicine.displayName}</h3>
            <p className="mt-1 text-xs text-muted">{subtitle}</p>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-page px-2 py-1 text-[11px] font-semibold text-muted">{medicine.source.region}</span>
      </div>
      {isWebProduct ? (
        <p className="mt-2 text-xs text-body">
          {medicine.product?.price ? (
            <>
              <span className="font-semibold text-navy">{medicine.product.price}</span>
              {medicine.product.mrp && medicine.product.mrp !== medicine.product.price ? <span className="text-muted"> · MRP {medicine.product.mrp}</span> : null}
              <span className="text-muted"> · {medicine.product.retailer}</span>
            </>
          ) : (
            'Price shown on the product page'
          )}
        </p>
      ) : (
        <p className="mt-2 text-xs text-body">
          {medicine.ingredients.length
            ? medicine.ingredients.map((ingredient) => `${ingredient.name} ${ingredient.strength}`.trim()).join(' · ')
            : 'Ingredients not provided by this source'}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted">
        <span className="rounded-full bg-teal-soft px-2 py-1 font-semibold text-teal-dark">{medicine.source.name}</span>
        <span>{isWebProduct ? 'Retail listing' : medicine.cacheStatus === 'cached' ? 'Cached result' : 'Live result'}</span>
        <span>{medicine.sourceUpdatedAt ? `Source updated ${new Date(medicine.sourceUpdatedAt).toLocaleDateString()}` : 'Source update date not provided'}</span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Link href={`/medicines/${encodeURIComponent(medicine.id)}`} className="inline-flex items-center gap-1 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-navy hover:bg-page">
          View details <ArrowRight className="h-3 w-3" />
        </Link>
        {medicine.sourceRecordUrl ? (
          <a href={medicine.sourceRecordUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-teal/40 bg-teal-soft/40 px-3 py-1.5 text-xs font-semibold text-teal-dark hover:bg-teal-soft">
            {isWebProduct ? 'Product page' : 'Source record'} <ExternalLink className="h-3 w-3" />
          </a>
        ) : null}
        <button
          type="button"
          onClick={onToggle}
          className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${selected ? 'bg-teal text-white' : 'border border-border bg-white text-navy hover:bg-page'}`}
        >
          {selected ? <CheckCircle2 className="h-3 w-3" /> : <Scale className="h-3 w-3" />} {selected ? 'Selected' : 'Compare'}
        </button>
        <span className={`rounded-full px-2 py-1 text-[11px] font-semibold ${medicine.prescriptionOnly === true ? 'bg-warning-bg text-warning' : 'bg-page text-muted'}`}>{rxLabel}</span>
      </div>
    </div>
  );
}
