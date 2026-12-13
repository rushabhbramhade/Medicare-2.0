'use client';

import { useEffect } from 'react';
import { ChevronRight, History, ShieldCheck, Sparkles, X } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { AnalysisHistoryItem, AnalyzerStatus, VaultAnalysis, VaultAnalysisStatus } from '@/lib/types';
import { cn } from '@/lib/utils';

export function statusMeta(status: VaultAnalysisStatus) {
  switch (status) {
    case 'completed':
      return { label: 'Analysis complete', variant: 'success' as const };
    case 'partial':
      return { label: 'Partial analysis', variant: 'warning' as const };
    case 'unavailable':
      return { label: 'Analyzer unavailable', variant: 'warning' as const };
    default:
      return { label: 'Analysis failed', variant: 'error' as const };
  }
}

export function AnalysisConsentDialog({
  open,
  documentName,
  status,
  loading,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  documentName: string;
  status: AnalyzerStatus | null;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;
  const blocked = status ? !status.configured : false;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="analysis-consent-title"
    >
      <div className="w-full max-w-lg rounded-xl bg-surface p-5 shadow-xl">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-soft text-teal">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id="analysis-consent-title" className="text-base font-semibold text-navy">
              Analyze this document with AI?
            </h2>
            <p className="mt-1 truncate text-sm text-muted">{documentName}</p>
          </div>
        </div>

        <div className="mt-4 space-y-3 text-sm text-body">
          <p>
            Our server will read the document and send the needed content to the configured AI provider for
            analysis. For images, this includes the image itself.
          </p>
          <ul className="list-disc space-y-1 pl-5 text-muted">
            <li>For text files and PDFs, only the extracted text is sent to the AI provider.</li>
            <li>For images, the image is sent to Gemini vision for a non-diagnostic reading. It is not used for diagnosis.</li>
            <li>The original file stays in your private vault.</li>
            <li>The consented result is saved with your document and deleted when you delete the document.</li>
            <li>The result is an explanation, not a diagnosis or treatment plan.</li>
            <li>OCR may misread some values. Check important values against the original.</li>
          </ul>
          {status ? (
            <p className="text-xs text-muted">
              AI provider: {status.provider} · Text model: {status.model}
              {status.visionConfigured ? ' · Image reading: Gemini vision (non-diagnostic)' : ''}
            </p>
          ) : null}
        </div>

        {blocked ? (
          <Alert variant="warning" className="mt-4" title="Analyzer not configured">
            {status?.message || 'The AI provider is not configured on this server.'}
          </Alert>
        ) : null}

        {status && !status.ocrAvailable ? (
          <Alert variant="warning" className="mt-4" title="OCR unavailable">
            Scanned images and scanned PDFs may not be readable. Text-based PDFs and TXT files still work.
          </Alert>
        ) : null}

        <p className="mt-4 rounded-lg bg-page px-3 py-2 text-xs leading-relaxed text-muted">
          Selecting “Analyze document” is your explicit consent for this document to be processed by the AI
          provider. You can close this dialog without sending anything.
        </p>

        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={loading}>
            Cancel
          </Button>
          <Button onClick={onConfirm} loading={loading} disabled={blocked}>
            <Sparkles className="h-4 w-4" aria-hidden="true" /> Analyze document
          </Button>
        </div>
      </div>
    </div>
  );
}

export function AnalysisHistoryPanel({
  open,
  documentName,
  items,
  loading,
  error,
  available,
  onClose,
  onSelect,
}: {
  open: boolean;
  documentName: string;
  items: AnalysisHistoryItem[];
  loading: boolean;
  error: string;
  available: boolean;
  onClose: () => void;
  onSelect: (item: AnalysisHistoryItem) => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-navy/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="analysis-history-title"
    >
      <div className="ml-auto flex h-full w-full max-w-xl flex-col bg-surface shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-teal">
              <History className="h-3.5 w-3.5" aria-hidden="true" /> Saved analyses
            </p>
            <h2 id="analysis-history-title" className="truncate text-lg font-semibold text-navy">
              {documentName || 'Document'}
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Only analyses you consented to are saved. Deleting the document deletes them.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close analysis history"
            className="rounded p-1.5 text-muted hover:bg-page hover:text-navy"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Spinner className="h-7 w-7 text-teal" />
              <p className="mt-3 text-sm text-muted">Loading saved analyses…</p>
            </div>
          ) : error ? (
            <Alert variant="error" title="Saved analyses could not be loaded">
              {error}
            </Alert>
          ) : !available ? (
            <Alert variant="warning" title="Analysis history is not available yet">
              Apply the Phase 5 migration or save a new analysis. The analyzer itself still works.
            </Alert>
          ) : items.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border px-4 py-10 text-center">
              <p className="text-sm font-medium text-navy">No saved analyses yet</p>
              <p className="mt-1 text-xs text-muted">Analyze this document to create the first one.</p>
            </div>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => {
                const meta = statusMeta(item.status);
                const tone =
                  meta.variant === 'success'
                    ? 'bg-success-bg text-success'
                    : meta.variant === 'warning'
                      ? 'bg-warning-bg text-warning'
                      : 'bg-error-bg text-error';
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(item)}
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-border bg-page px-3.5 py-3 text-left transition hover:border-teal/40 hover:bg-teal-soft/30"
                    >
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', tone)}>
                            {meta.label}
                          </span>
                          <span className="text-xs text-muted">{item.model || 'unknown model'}</span>
                        </span>
                        <span className="mt-1 block text-xs text-muted">
                          {item.created_at ? new Date(item.created_at).toLocaleString() : 'Date unavailable'}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-body">
                          {item.result_json?.contextSummary || 'Saved analysis'}
                        </span>
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export function AnalysisResultPanel({
  open,
  documentName,
  analysis,
  loading,
  error,
  onClose,
  onRetry,
}: {
  open: boolean;
  documentName: string;
  analysis: VaultAnalysis | null;
  loading: boolean;
  error: string;
  onClose: () => void;
  onRetry: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const meta = analysis ? statusMeta(analysis.status) : null;

  return (
    <div className="fixed inset-0 z-50 bg-navy/40" role="dialog" aria-modal="true" aria-labelledby="analysis-result-title">
      <div className="ml-auto flex h-full w-full max-w-3xl flex-col bg-surface shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-teal">AI Analyzer</p>
            <h2 id="analysis-result-title" className="truncate text-lg font-semibold text-navy">
              {documentName || 'Document analysis'}
            </h2>
            {analysis ? (
              <p className="mt-0.5 text-xs text-muted">
                {analysis.provider} · {analysis.model}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close analysis"
            className="rounded p-1.5 text-muted hover:bg-page hover:text-navy"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <Spinner className="h-8 w-8 text-teal" />
              <p className="mt-4 text-sm font-medium text-navy">
                Reading the document and asking the configured model…
              </p>
              <p className="mt-1 max-w-sm text-xs text-muted">
                This can take up to a minute. The original file is not changed.
              </p>
            </div>
          ) : error ? (
            <div className="space-y-4">
              <Alert variant="error" title="Analysis could not be completed">
                {error}
              </Alert>
              <Button variant="secondary" onClick={onRetry}>
                Try again
              </Button>
            </div>
          ) : analysis ? (
            <div className="space-y-5">
              {meta ? (
                <Alert variant={meta.variant} title={meta.label}>
                  {analysis.message ||
                    (analysis.status === 'partial'
                      ? 'Some parts of the document could not be read or classified.'
                      : null)}
                </Alert>
              ) : null}

              <p className="text-sm leading-relaxed text-body">{analysis.contextSummary}</p>

              {analysis.overview.length ? (
                <section>
                  <h3 className="text-sm font-semibold text-navy">Document overview</h3>
                  <ul className="mt-2 grid gap-1.5 text-sm text-body sm:grid-cols-2">
                    {analysis.overview.map((item, index) => (
                      <li key={`${item}-${index}`} className="rounded-lg bg-page px-3 py-2">
                        {item}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              <section>
                <h3 className="text-sm font-semibold text-navy">Findings</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted">{analysis.findingsNote}</p>
                {analysis.findings.length ? (
                  <div className="mt-3 overflow-x-auto rounded-lg border border-border">
                    <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                      <thead className="bg-page text-xs uppercase tracking-wide text-muted">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Finding</th>
                          <th className="px-3 py-2 font-semibold">In your document</th>
                          <th className="px-3 py-2 font-semibold">What it means</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analysis.findings.map((finding, index) => (
                          <tr key={`${finding.finding}-${index}`} className="border-t border-border align-top">
                            <td className="px-3 py-2 font-medium text-navy">{finding.finding || '—'}</td>
                            <td className="px-3 py-2 text-body">{finding.documentValue || 'not stated'}</td>
                            <td className="px-3 py-2 text-body">
                              {finding.plainLanguageExplanation || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="mt-3 rounded-lg bg-page px-3 py-3 text-sm text-muted">
                    No numerical findings were extracted. The overview and safety notes still apply.
                  </p>
                )}
              </section>

              {analysis.safetyContext.length ? (
                <section>
                  <h3 className="text-sm font-semibold text-navy">Safety context</h3>
                  <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-body">
                    {analysis.safetyContext.map((item, index) => (
                      <li key={`${item}-${index}`}>{item}</li>
                    ))}
                  </ul>
                </section>
              ) : null}

              <section>
                <h3 className="text-sm font-semibold text-navy">Extraction notes</h3>
                <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                  <p className="rounded-lg bg-page px-3 py-2 text-body">
                    Method: {analysis.extractionNotes.method || 'unknown'}
                  </p>
                  <p className="rounded-lg bg-page px-3 py-2 text-body">
                    Pages: {analysis.extractionNotes.pagesProcessed ?? 'unknown'}
                  </p>
                  <p className="rounded-lg bg-page px-3 py-2 text-body">
                    OCR confidence:{' '}
                    {analysis.extractionNotes.ocrConfidence != null
                      ? `${analysis.extractionNotes.ocrConfidence}%`
                      : 'not available'}
                  </p>
                  <p className="rounded-lg bg-page px-3 py-2 text-body">
                    Characters: {analysis.extractionNotes.charactersExtracted}
                  </p>
                </div>
                {analysis.extractionNotes.warnings.length ? (
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-warning">
                    {analysis.extractionNotes.warnings.map((warning, index) => (
                      <li key={`${warning}-${index}`}>{warning}</li>
                    ))}
                  </ul>
                ) : null}
              </section>

              <div className="rounded-lg border border-border bg-page px-3 py-3 text-xs leading-relaxed text-muted">
                {analysis.disclaimer}
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-4">
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <ShieldCheck className="h-4 w-4 text-teal" aria-hidden="true" /> Not a diagnosis
          </p>
          <div className="flex gap-2">
            {analysis && !loading ? (
              <Button variant="secondary" onClick={onRetry}>
                Analyze again
              </Button>
            ) : null}
            <Button onClick={onClose}>Close</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
