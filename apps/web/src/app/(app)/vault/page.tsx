'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  Eye,
  FileText,
  FolderLock,
  History,
  Image as ImageIcon,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import {
  AnalysisConsentDialog,
  AnalysisHistoryPanel,
  AnalysisResultPanel,
} from '@/components/vault-analysis';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, Input } from '@/components/ui/form';
import { ApiError, apiFetch, apiUpload } from '@/lib/api';
import type {
  AnalysisHistoryItem,
  AnalysisHistoryResponse,
  AnalyzerStatus,
  DocumentItem,
  DocumentsResponse,
  VaultAnalysis,
} from '@/lib/types';
import { cn, formatBytes, formatDate } from '@/lib/utils';

const ACCEPTED = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'text/plain'];
const MAX_BYTES = 25 * 1024 * 1024;

interface AccessResponse {
  url: string;
  expiresIn: number;
  filename: string;
  mimeType: string;
}

export default function VaultPage() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [file, setFile] = useState<File | null>(null);
  const [label, setLabel] = useState('');
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [success, setSuccess] = useState('');

  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState('');

  const [analyzerStatus, setAnalyzerStatus] = useState<AnalyzerStatus | null>(null);
  const [consentTarget, setConsentTarget] = useState<DocumentItem | null>(null);
  const [analysisDocument, setAnalysisDocument] = useState<DocumentItem | null>(null);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [analysis, setAnalysis] = useState<VaultAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState('');
  const analysisRequest = useRef(0);

  const [historyDocument, setHistoryDocument] = useState<DocumentItem | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<AnalysisHistoryItem[]>([]);
  const [historyAvailable, setHistoryAvailable] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const historyRequest = useRef(0);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await apiFetch<DocumentsResponse>('/vault/documents');
      setDocuments(data.documents);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Your documents could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  useEffect(() => {
    apiFetch<AnalyzerStatus>('/vault/documents/analyzer/status')
      .then(setAnalyzerStatus)
      .catch(() => setAnalyzerStatus(null));
  }, []);

  function pickFile(candidate: File | null | undefined) {
    setUploadError('');
    setSuccess('');
    if (!candidate) return;
    if (candidate.size > MAX_BYTES) {
      setUploadError('File is too large. The maximum size is 25 MB.');
      return;
    }
    if (!ACCEPTED.includes(candidate.type)) {
      setUploadError('Unsupported file type. Upload a PDF, JPG, PNG, WEBP, HEIC or TXT file.');
      return;
    }
    setFile(candidate);
  }

  async function upload() {
    if (!file) {
      setUploadError('Choose a file to upload.');
      return;
    }
    setUploading(true);
    setProgress(0);
    setUploadError('');
    setSuccess('');
    const formData = new FormData();
    formData.append('file', file);
    if (label.trim()) formData.append('label', label.trim());

    try {
      await apiUpload<DocumentItem>('/vault/documents', formData, setProgress);
      setFile(null);
      setLabel('');
      if (inputRef.current) inputRef.current.value = '';
      setSuccess('Your document was uploaded to your private vault.');
      await loadDocuments();
    } catch (err) {
      setUploadError(err instanceof ApiError ? err.message : 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  }

  async function openAccess(document: DocumentItem, download: boolean) {
    setActionError('');
    const win = download ? null : window.open('', '_blank');
    try {
      const access = await apiFetch<AccessResponse>(
        `/vault/documents/${document.id}/access${download ? '?download=1' : ''}`,
      );
      if (download) {
        const anchor = window.document.createElement('a');
        anchor.href = access.url;
        anchor.download = access.filename;
        anchor.rel = 'noreferrer';
        window.document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      } else if (win) {
        win.location.href = access.url;
      } else {
        window.location.href = access.url;
      }
    } catch (err) {
      win?.close();
      setActionError(err instanceof ApiError ? err.message : 'The document could not be opened.');
    }
  }

  async function confirmDelete() {
    if (!confirmId) return;
    setDeleting(true);
    setActionError('');
    try {
      await apiFetch(`/vault/documents/${confirmId}`, { method: 'DELETE' });
      setConfirmId(null);
      setSuccess('The document was deleted.');
      await loadDocuments();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'The document could not be deleted.');
    } finally {
      setDeleting(false);
    }
  }

  function requestAnalysis(document: DocumentItem) {
    setAnalysisError('');
    setConsentTarget(document);
  }

  async function startAnalysis() {
    if (!consentTarget) return;
    const target = consentTarget;
    const requestId = ++analysisRequest.current;
    setConsentTarget(null);
    setAnalysisDocument(target);
    setAnalysisOpen(true);
    setAnalysis(null);
    setAnalysisError('');
    setAnalyzing(true);

    try {
      const result = await apiFetch<VaultAnalysis>(`/vault/documents/${target.id}/analyze`, {
        method: 'POST',
        body: JSON.stringify({ consent: true, analysisMode: 'text' }),
      });
      if (analysisRequest.current === requestId) setAnalysis(result);
    } catch (err) {
      if (analysisRequest.current === requestId) {
        setAnalysisError(
          err instanceof ApiError ? err.message : 'The AI analyzer could not process this document.',
        );
      }
    } finally {
      if (analysisRequest.current === requestId) setAnalyzing(false);
    }
  }

  function closeAnalysis() {
    analysisRequest.current += 1;
    setAnalysisOpen(false);
    setAnalysis(null);
    setAnalysisError('');
    setAnalyzing(false);
  }

  function retryAnalysis() {
    if (!analysisDocument) return;
    analysisRequest.current += 1;
    setAnalysisOpen(false);
    setAnalysis(null);
    setAnalysisError('');
    setAnalyzing(false);
    setConsentTarget(analysisDocument);
  }

  async function openHistory(document: DocumentItem) {
    const requestId = ++historyRequest.current;
    setHistoryDocument(document);
    setHistoryOpen(true);
    setHistory([]);
    setHistoryAvailable(true);
    setHistoryError('');
    setHistoryLoading(true);

    try {
      const data = await apiFetch<AnalysisHistoryResponse>(`/vault/documents/${document.id}/analyses`);
      if (historyRequest.current !== requestId) return;
      setHistory(data.analyses);
      setHistoryAvailable(data.available);
    } catch (err) {
      if (historyRequest.current !== requestId) return;
      setHistoryError(err instanceof ApiError ? err.message : 'Saved analyses could not be loaded.');
    } finally {
      if (historyRequest.current === requestId) setHistoryLoading(false);
    }
  }

  function closeHistory() {
    historyRequest.current += 1;
    setHistoryOpen(false);
    setHistoryDocument(null);
    setHistory([]);
    setHistoryError('');
    setHistoryLoading(false);
  }

  function viewHistoryItem(item: AnalysisHistoryItem) {
    if (!historyDocument) return;
    const document = historyDocument;
    closeHistory();
    setAnalysisDocument(document);
    setAnalysis({ ...item.result_json, analysisId: item.id });
    setAnalysisError('');
    setAnalyzing(false);
    setAnalysisOpen(true);
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Medical Vault"
        description="Your uploaded documents are stored in a private vault tied to your account. Only you can access them."
      />

      <Card className="p-4 sm:p-5">
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            pickFile(event.dataTransfer.files?.[0]);
          }}
          className={cn(
            'rounded-xl border-2 border-dashed p-6 text-center transition',
            dragging ? 'border-teal bg-teal-soft/50' : 'border-border bg-page/60',
          )}
        >
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-teal-soft text-teal">
            <UploadCloud className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="mt-3 text-sm font-medium text-navy">
            Drag and drop a report here, or{' '}
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="font-semibold text-teal underline-offset-2 hover:underline"
            >
              browse files
            </button>
          </p>
          <p className="mt-1 text-xs text-muted">PDF, JPG, PNG, WEBP, HEIC or TXT · up to 25 MB</p>
          <input
            ref={inputRef}
            type="file"
            className="sr-only"
            accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.txt"
            onChange={(event) => pickFile(event.target.files?.[0])}
          />
        </div>

        {file ? (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-border bg-white px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <FileText className="h-4 w-4 shrink-0 text-teal" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-navy">{file.name}</p>
                <p className="text-xs text-muted">{formatBytes(file.size)}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setFile(null);
                if (inputRef.current) inputRef.current.value = '';
              }}
              aria-label="Remove selected file"
              className="rounded p-1 text-muted hover:bg-page hover:text-navy"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <Field label="Document label (optional)" htmlFor="label">
            <Input
              id="label"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder="e.g. Blood test, March 2026"
              maxLength={120}
            />
          </Field>
          <Button onClick={upload} loading={uploading} disabled={!file} className="sm:mb-0">
            Upload report
          </Button>
        </div>

        {uploading ? (
          <div className="mt-3">
            <div className="h-2 w-full overflow-hidden rounded-full bg-page">
              <div className="h-full rounded-full bg-teal transition-all" style={{ width: `${progress}%` }} />
            </div>
            <p className="mt-1 text-xs text-muted">Uploading… {progress}%</p>
          </div>
        ) : null}

        {uploadError ? (
          <Alert variant="error" className="mt-3">
            {uploadError}
          </Alert>
        ) : null}
        {success ? (
          <Alert variant="success" className="mt-3">
            {success}
          </Alert>
        ) : null}
      </Card>

      {actionError ? <Alert variant="error">{actionError}</Alert> : null}

      <div>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-base font-semibold text-navy">Your documents</h2>
          {documents.length > 0 ? (
            <span className="text-xs text-muted">{documents.length} stored</span>
          ) : null}
        </div>

        {loading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((index) => (
              <div key={index} className="h-16 animate-pulse rounded-xl border border-border bg-surface" />
            ))}
          </div>
        ) : loadError ? (
          <Card className="p-5">
            <Alert variant="error">{loadError}</Alert>
            <Button variant="secondary" className="mt-3" onClick={() => void loadDocuments()}>
              Try again
            </Button>
          </Card>
        ) : documents.length === 0 ? (
          <Card className="p-8 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-teal-soft text-teal">
              <FolderLock className="h-6 w-6" aria-hidden="true" />
            </span>
            <h3 className="mt-3 text-base font-semibold text-navy">No medical reports uploaded yet</h3>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
              Upload a report to start building your Medical Vault. Your files stay private to your account.
            </p>
            <Button className="mt-4" onClick={() => inputRef.current?.click()}>
              <UploadCloud className="h-4 w-4" aria-hidden="true" /> Upload report
            </Button>
          </Card>
        ) : (
          <ul className="space-y-2">
            {documents.map((document) => {
              const isImage = document.mimeType.startsWith('image/');
              return (
                <li key={document.id}>
                  <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-soft text-teal">
                        {isImage ? (
                          <ImageIcon className="h-5 w-5" aria-hidden="true" />
                        ) : (
                          <FileText className="h-5 w-5" aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-navy">{document.name}</p>
                        <p className="truncate text-xs text-muted">
                          {document.label !== 'Document' ? `${document.label} · ` : ''}
                          {formatBytes(document.size)} · {formatDate(document.createdAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Button className="px-3 py-1.5 text-xs" onClick={() => requestAnalysis(document)}>
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> AI Analyzer
                      </Button>
                      <Button
                        variant="secondary"
                        className="px-3 py-1.5 text-xs"
                        onClick={() => void openHistory(document)}
                      >
                        <History className="h-3.5 w-3.5" aria-hidden="true" /> History
                      </Button>
                      <Button
                        variant="secondary"
                        className="px-3 py-1.5 text-xs"
                        onClick={() => void openAccess(document, false)}
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Preview
                      </Button>
                      <Button
                        variant="secondary"
                        className="px-3 py-1.5 text-xs"
                        onClick={() => void openAccess(document, true)}
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" /> Download
                      </Button>
                      <Button
                        variant="ghost"
                        className="px-3 py-1.5 text-xs text-error hover:bg-error-bg"
                        onClick={() => setConfirmId(document.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete
                      </Button>
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Card className="flex items-start gap-2.5 bg-teal-soft/50 p-4 text-sm text-body">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal" aria-hidden="true" />
        <p>
          Files are stored in a private storage bucket and accessed through short-lived signed links. They are never
          shared with other patients. The AI Analyzer sends document text — and for images, the image — to the configured provider only after you
          confirm; it is never sent automatically. A consented analysis is saved with your document so you can review
          it later, and deleting the document deletes its analyses.
        </p>
      </Card>

      <ConfirmDialog
        open={Boolean(confirmId)}
        title="Delete this document?"
        description="This permanently removes the file from your private vault. This action cannot be undone."
        confirmLabel="Delete document"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setConfirmId(null)}
      />

      <AnalysisConsentDialog
        open={Boolean(consentTarget)}
        documentName={consentTarget?.name ?? ''}
        status={analyzerStatus}
        loading={analyzing}
        onConfirm={() => void startAnalysis()}
        onCancel={() => setConsentTarget(null)}
      />

      <AnalysisResultPanel
        open={analysisOpen}
        documentName={analysisDocument?.name ?? ''}
        analysis={analysis}
        loading={analyzing}
        error={analysisError}
        onClose={closeAnalysis}
        onRetry={retryAnalysis}
      />

      <AnalysisHistoryPanel
        open={historyOpen}
        documentName={historyDocument?.name ?? ''}
        items={history}
        loading={historyLoading}
        error={historyError}
        available={historyAvailable}
        onClose={closeHistory}
        onSelect={viewHistoryItem}
      />
    </div>
  );
}
