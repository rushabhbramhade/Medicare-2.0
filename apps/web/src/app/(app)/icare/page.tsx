'use client';

import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Send, Sparkles, Trash2 } from 'lucide-react';
import { MarkdownText } from '@/components/markdown-text';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/form';
import { ApiError, apiFetch } from '@/lib/api';
import type { ChatResponse, ChatTurn, Language, Profile } from '@/lib/types';
import { cn } from '@/lib/utils';

interface UiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string;
  latency?: number;
}

const SUGGESTIONS = [
  'How can I manage a mild fever at home?',
  'What are common signs of dehydration?',
  'How can I lower my risk of high blood pressure?',
];

const SAFETY_NOTICE =
  'AI responses are informational and do not replace a qualified healthcare professional. For emergencies, seek immediate local emergency help.';

function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function IcarePage() {
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [input, setInput] = useState('');
  const [language, setLanguage] = useState<Language>('en');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [available, setAvailable] = useState<boolean | null>(null);
  const [retry, setRetry] = useState<{ text: string; history: ChatTurn[] } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    apiFetch<{ available: boolean }>('/icare/status')
      .then((data) => setAvailable(data.available))
      .catch(() => setAvailable(false));
    apiFetch<Profile>('/profile')
      .then((profile) => {
        if (profile.preferredLanguage === 'en' || profile.preferredLanguage === 'hi' || profile.preferredLanguage === 'mr') {
          setLanguage(profile.preferredLanguage);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, sending]);

  async function send(text: string, historyOverride?: ChatTurn[]) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    const history: ChatTurn[] =
      historyOverride ?? messages.slice(-10).map((message) => ({ role: message.role, content: message.content }));

    if (!historyOverride) {
      setMessages((prev) => [...prev, { id: newId(), role: 'user', content: trimmed }]);
    }
    setInput('');
    setSending(true);
    setError('');
    setRetry(null);

    try {
      const response = await apiFetch<ChatResponse>('/icare/chat', {
        method: 'POST',
        body: JSON.stringify({ message: trimmed, language, history }),
      });
      setMessages((prev) => [
        ...prev,
        {
          id: newId(),
          role: 'assistant',
          content: response.reply,
          model: response.model,
          latency: response.latency_ms,
        },
      ]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'iCare AI could not answer right now. Please try again.');
      setRetry({ text: trimmed, history });
    } finally {
      setSending(false);
    }
  }

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    void send(input);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void send(input);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="iCare AI"
        description="Ask general healthcare questions. iCare AI offers general information and is not a diagnosis or prescription."
      />

      <Card className="flex h-[calc(100vh-16rem)] min-h-[520px] flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-soft text-teal">
              <Sparkles className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-navy">iCare Assistant</p>
              <p className="text-xs text-muted">
                {available === false ? 'Service unavailable' : 'General health information'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="language" className="sr-only">
              Response language
            </label>
            <Select
              id="language"
              value={language}
              onChange={(event) => setLanguage(event.target.value as Language)}
              className="w-auto py-1.5 text-xs"
            >
              <option value="en">English</option>
              <option value="hi">हिन्दी</option>
              <option value="mr">मराठी</option>
            </Select>
            {messages.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setError('');
                  setRetry(null);
                }}
                className="rounded-lg p-2 text-muted hover:bg-page hover:text-navy"
                aria-label="Clear conversation"
                title="Clear conversation"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </div>

        <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto px-4 py-5 scroll-slim">
          {messages.length === 0 ? (
            <div className="mx-auto max-w-md text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-teal-soft text-teal">
                <Sparkles className="h-6 w-6" aria-hidden="true" />
              </span>
              <h2 className="mt-3 text-base font-semibold text-navy">How can I help today?</h2>
              <p className="mt-1 text-sm text-muted">
                Ask a general health question. For anything urgent, contact emergency services.
              </p>
              <div className="mt-4 flex flex-col gap-2">
                {SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => void send(suggestion)}
                    className="rounded-lg border border-border bg-white px-3 py-2 text-left text-sm text-body hover:border-teal/40 hover:bg-page"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message) => (
              <div
                key={message.id}
                className={cn('flex', message.role === 'user' ? 'justify-end' : 'justify-start')}
              >
                <div
                  className={cn(
                    'max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed',
                    message.role === 'user'
                      ? 'rounded-br-md bg-teal text-white'
                      : 'rounded-bl-md border border-border bg-surface text-body',
                  )}
                >
                  {message.role === 'assistant' ? (
                    <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-teal">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> iCare AI
                    </p>
                  ) : null}
                  {message.role === 'assistant' ? (
                    <MarkdownText text={message.content} />
                  ) : (
                    <p className="whitespace-pre-wrap">{message.content}</p>
                  )}
                  {message.role === 'assistant' && (message.model || message.latency) ? (
                    <p className="mt-1.5 text-[11px] text-muted">
                      {message.model}
                      {message.latency ? ` · ${(message.latency / 1000).toFixed(1)}s` : ''}
                    </p>
                  ) : null}
                </div>
              </div>
            ))
          )}

          {sending ? (
            <div className="flex justify-start">
              <div className="flex items-center gap-2 rounded-2xl rounded-bl-md border border-border bg-surface px-4 py-3 text-sm text-muted">
                <span className="flex gap-1">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-teal [animation-delay:-0.2s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-teal [animation-delay:-0.1s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-teal" />
                </span>
                iCare AI is preparing a response…
              </div>
            </div>
          ) : null}
        </div>

        <div className="border-t border-border px-4 py-3">
          {error ? (
            <Alert variant="error" className="mb-2">
              <div className="flex items-center justify-between gap-3">
                <span>{error}</span>
                {retry ? (
                  <button
                    type="button"
                    onClick={() => void send(retry.text, retry.history)}
                    className="inline-flex shrink-0 items-center gap-1 font-semibold underline"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Retry
                  </button>
                ) : null}
              </div>
            </Alert>
          ) : null}

          <form onSubmit={onSubmit} className="flex items-end gap-2">
            <label htmlFor="message" className="sr-only">
              Your message
            </label>
            <textarea
              id="message"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={onKeyDown}
              rows={2}
              maxLength={4000}
              placeholder="Ask a general health question…"
              className="max-h-40 min-h-[44px] flex-1 resize-none rounded-lg border border-border bg-white px-3 py-2.5 text-sm text-body placeholder:text-muted/70 focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20"
            />
            <Button type="submit" loading={sending} disabled={!input.trim()} aria-label="Send message">
              <Send className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Send</span>
            </Button>
          </form>
          <p className="mt-2 text-center text-[11px] leading-relaxed text-muted">{SAFETY_NOTICE}</p>
        </div>
      </Card>
    </div>
  );
}
