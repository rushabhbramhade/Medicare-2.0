'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, Scale, Search } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { apiFetch, ApiError } from '@/lib/api';
import type { MedicineCompareResponse, MedicineSearchResponse } from '@/lib/types';

function CompareInner() {
  const params = useSearchParams();
  const initial = (params.get('ids') || '')
    .split(',')
    .filter(Boolean)
    .map((id) => {
      try {
        return decodeURIComponent(id);
      } catch {
        return id;
      }
    })
    .slice(0, 3);
  const [ids, setIds] = useState<string[]>(initial);
  const [options, setOptions] = useState<Array<{ id: string; name: string }>>([]);
  const [term, setTerm] = useState('');
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<MedicineCompareResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function findOptions() {
    if (term.trim().length < 2) {
      setError('Enter at least two characters to find source records.');
      return;
    }
    setSearching(true);
    setError('');
    try {
      const data = await apiFetch<MedicineSearchResponse>(
        `/medicine-intelligence/search?q=${encodeURIComponent(term.trim())}&limit=10`,
      );
      setOptions(data.items.map((item) => ({ id: item.id, name: `${item.displayName} · ${item.source.name}` })));
      if (!data.items.length) setError('No source records matched. Try the US generic name.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Medicine search is unavailable.');
    } finally {
      setSearching(false);
    }
  }

  useEffect(() => {
    if (ids.length < 2) {
      setResult(null);
      return;
    }
    setLoading(true);
    setError('');
    apiFetch<MedicineCompareResponse>('/medicine-intelligence/compare', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    })
      .then(setResult)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Comparison could not be loaded.'))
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
      <Link href="/medicines" className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal">
        <ArrowLeft className="h-4 w-4" /> Back to medicines
      </Link>
      <PageHeader
        title="Compare medicines"
        description="Compare factual ingredients, strength, dosage form, route, manufacturer and source. Comparison never implies automatic interchangeability."
      />

      <Card className="p-5">
        <div className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="compare-search">Find source records</label>
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              id="compare-search"
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void findOptions();
                }
              }}
              placeholder="Find a medicine to add to the comparison"
              className="w-full rounded-lg border border-border bg-white py-2 pl-9 pr-3 text-sm"
            />
          </div>
          <Button variant="secondary" onClick={findOptions} loading={searching}>Find records</Button>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <label key={index} className="block text-sm font-medium text-navy">
              Medicine {index + 1}{index > 1 ? ' (optional)' : ''}
              <select
                value={ids[index] || ''}
                onChange={(event) => setAt(index, event.target.value)}
                className="mt-1 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
              >
                <option value="">Select a source record</option>
                {ids[index] && !options.some((option) => option.id === ids[index]) ? (
                  <option value={ids[index]}>{ids[index]}</option>
                ) : null}
                {options.map((option) => (
                  <option key={option.id} value={option.id}>{option.name}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
        {ids.length < 2 ? <p className="mt-3 text-sm text-muted">Find and select at least two source records.</p> : null}
      </Card>

      {error ? <Alert variant="error" title="Comparison unavailable">{error}</Alert> : null}
      {loading ? <Card className="p-6 text-sm text-muted">Comparing source records…</Card> : null}

      {result ? (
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
                  {result.items.map((item) => (
                    <th key={item.id} className="border-b border-border px-3 py-2 text-left text-sm font-semibold text-navy">
                      {item.displayName}
                      <span className="mt-1 block text-[11px] font-normal text-muted">{item.source.name} · {item.source.region}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <Row label="Generic name" values={result.items.map((item) => item.genericName)} />
                <Row label="Ingredients" values={result.items.map((item) => item.ingredients.map((ingredient) => `${ingredient.name} ${ingredient.strength}`.trim()).join(', ') || 'Not provided')} />
                <Row label="Dosage form" values={result.items.map((item) => item.dosageForm || 'Not provided')} />
                <Row label="Route" values={result.items.map((item) => item.route || 'Not provided')} />
                <Row label="Manufacturer" values={result.items.map((item) => item.manufacturer || 'Not provided')} />
                <Row label="Prescription" values={result.items.map((item) => item.prescriptionOnly === null ? 'Not provided' : item.prescriptionOnly ? 'Prescription only' : 'Over the counter')} />
                <Row label="Region" values={result.items.map((item) => item.source.region)} />
                <Row label="Source" values={result.items.map((item) => item.source.name)} />
              </tbody>
            </table>
          </Card>

          <Alert variant="warning" title="Substitution caution">{result.caution}</Alert>
          <Alert variant="info">{result.disclaimer}</Alert>

          <div className="flex flex-wrap gap-2">
            {result.items.map((item) => (
              <Link key={item.id} href={`/medicines/${encodeURIComponent(item.id)}`} className="rounded-lg border border-border bg-white px-3 py-2 text-sm font-semibold text-navy hover:bg-page">
                Open {item.displayName}
              </Link>
            ))}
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
      {values.map((value, index) => (
        <td key={`${label}-${index}`} className={`border-b border-border px-3 py-2 ${different ? 'font-medium text-warning' : 'text-body'}`}>
          {value || 'Not provided'}
        </td>
      ))}
    </tr>
  );
}

export default function ComparePage() {
  return (
    <Suspense fallback={<Card className="p-6 text-sm text-muted">Loading comparison…</Card>}>
      <CompareInner />
    </Suspense>
  );
}
