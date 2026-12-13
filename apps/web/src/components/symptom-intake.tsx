'use client';

import { useState } from 'react';
import { AlertTriangle, ShieldCheck, Stethoscope, X } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ApiError, apiFetch } from '@/lib/api';
import type { Language, SymptomIntakeResponse } from '@/lib/types';

export function SymptomIntakePanel({
  language,
  onClose,
}: {
  language: Language;
  onClose: () => void;
}) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<SymptomIntakeResponse | null>(null);
  const [askedQuestions, setAskedQuestions] = useState<string[]>([]);
  const [summaryDraft, setSummaryDraft] = useState('');

  async function check() {
    const message = input.trim();
    if (!message || loading) return;
    setLoading(true);
    setError('');
    try {
      const response = await apiFetch<SymptomIntakeResponse>('/icare/symptom-intake', {
        method: 'POST',
        body: JSON.stringify({ message, language, askedQuestions }),
      });
      setResult(response);
      setSummaryDraft(response.summary);
      setAskedQuestions((prev) =>
        Array.from(new Set([...prev, ...response.followUpQuestions.map((question) => question.id)])),
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'The symptom check could not be completed. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    setInput('');
    setResult(null);
    setError('');
    setAskedQuestions([]);
    setSummaryDraft('');
  }

  return (
    <section className="rounded-xl border border-border bg-surface p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-soft text-teal">
            <Stethoscope className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-navy">Symptom check</h2>
            <p className="mt-0.5 text-xs leading-relaxed text-muted">
              Describe your symptoms in your own words. We will quote you, ask a few bounded
              follow-up questions, and prepare an editable summary. This is not a diagnosis.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close symptom check"
          className="rounded p-1 text-muted hover:bg-page hover:text-navy"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <label htmlFor="symptom-input" className="mt-4 block text-sm font-medium text-navy">
        Your symptoms
      </label>
      <textarea
        id="symptom-input"
        value={input}
        onChange={(event) => setInput(event.target.value)}
        rows={4}
        maxLength={4000}
        placeholder="For example: I have had a mild headache for two days, and it is getting better."
        className="mt-1 w-full resize-y rounded-lg border border-border bg-white px-3 py-2.5 text-sm text-body placeholder:text-muted/70 focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20"
      />

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button onClick={() => void check()} loading={loading} disabled={!input.trim()}>
          <Stethoscope className="h-4 w-4" aria-hidden="true" /> Check symptoms
        </Button>
        {result ? (
          <Button variant="secondary" onClick={reset}>
            Start over
          </Button>
        ) : null}
        <p className="text-xs text-muted">
          In an emergency, call local emergency services. Do not wait for this check.
        </p>
      </div>

      {error ? (
        <Alert variant="error" className="mt-3">
          {error}
        </Alert>
      ) : null}

      {result ? (
        <div className="mt-4 space-y-4">
          {result.emergency && result.emergencyGuidance ? (
            <Alert variant="error" title="Seek emergency help now">
              {result.emergencyGuidance}
            </Alert>
          ) : null}

          <section>
            <h3 className="text-sm font-semibold text-navy">In your words</h3>
            <p className="mt-0.5 text-xs text-muted">
              These are quotes from what you wrote. They are not a medical interpretation.
            </p>
            <ul className="mt-2 space-y-1.5">
              {result.reportedSymptoms.map((symptom, index) => (
                <li
                  key={`${symptom.start}-${index}`}
                  className="rounded-lg bg-page px-3 py-2 text-sm text-body"
                >
                  “{symptom.wording}”
                </li>
              ))}
            </ul>
          </section>

          {result.redFlags.length ? (
            <section>
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                <AlertTriangle className="h-4 w-4 text-error" aria-hidden="true" /> Possible red
                flags
              </h3>
              <ul className="mt-2 space-y-1.5">
                {result.redFlags.map((flag) => (
                  <li key={flag.id} className="rounded-lg bg-error-bg px-3 py-2 text-sm text-body">
                    <span className="font-semibold text-error">{flag.label}</span>
                    <span className="text-muted"> · matched “{flag.matchedText}”</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {result.followUpQuestions.length ? (
            <section>
              <h3 className="text-sm font-semibold text-navy">Follow-up questions</h3>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-body">
                {result.followUpQuestions.map((question) => (
                  <li key={question.id}>{question.question}</li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-muted">
                Add your answers to the description above and check again. Questions you have
                already seen will not repeat.
              </p>
            </section>
          ) : null}

          <section>
            <h3 className="text-sm font-semibold text-navy">Editable summary</h3>
            <p className="mt-0.5 text-xs text-muted">
              Edit this before sharing it with a clinician. It is not sent automatically.
            </p>
            <textarea
              value={summaryDraft}
              onChange={(event) => setSummaryDraft(event.target.value)}
              rows={5}
              className="mt-2 w-full resize-y rounded-lg border border-border bg-white px-3 py-2.5 text-sm text-body focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20"
            />
          </section>

          <section>
            <h3 className="text-sm font-semibold text-navy">Cautious next steps</h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-body">
              {result.nextSteps.map((step, index) => (
                <li key={`${step}-${index}`}>{step}</li>
              ))}
            </ul>
          </section>

          <div className="flex items-start gap-2 rounded-lg border border-border bg-page px-3 py-3 text-xs leading-relaxed text-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal" aria-hidden="true" />
            <span>{result.disclaimer}</span>
          </div>
        </div>
      ) : null}
    </section>
  );
}
