'use client';

import { useEffect, useRef, useState } from 'react';
import {
  FileText,
  Mic,
  Paperclip,
  RotateCcw,
  Send,
  Sparkles,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react';
import { MarkdownText } from '@/components/markdown-text';
import { PageHeader } from '@/components/page-header';
import { SymptomIntakePanel, type SymptomChatSeed } from '@/components/symptom-intake';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/form';
import { ApiError, apiFetch, apiUpload } from '@/lib/api';
import type {
  ChatAttachmentInfo,
  ChatResponse,
  ChatTurn,
  Language,
  Profile,
} from '@/lib/types';
import { cn, formatBytes } from '@/lib/utils';

interface UiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string;
  latency?: number;
  attachmentName?: string;
  attachmentNote?: string;
}

const ACCEPTED_ATTACHMENTS = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'text/plain',
];
const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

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

function formatAttachmentNote(info?: ChatAttachmentInfo | null): string | undefined {
  if (!info) return undefined;
  if (info.extractionStatus === 'unreadable') return `Could not read ${info.filename}`;
  const parts = [`Read ${info.filename}`];
  if (info.method) parts.push(info.method.replace(/_/g, ' '));
  if (info.pagesProcessed) {
    parts.push(`${info.pagesProcessed} page${info.pagesProcessed === 1 ? '' : 's'}`);
  }
  if (info.ocrConfidence != null) parts.push(`OCR ${Math.round(info.ocrConfidence)}%`);
  if (info.extractionStatus === 'partial') parts.push('partial text');
  return parts.join(' · ');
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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<{ start: () => void; stop: () => void } | null>(null);
  const [attachment, setAttachment] = useState<File | null>(null);
  const [attachmentConsent, setAttachmentConsent] = useState(false);
  const [attachmentError, setAttachmentError] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState('');
  const [intakeOpen, setIntakeOpen] = useState(false);
  const seededSymptomRef = useRef('');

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

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop?.();
    };
  }, []);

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

  function seedSymptomChat(seed: SymptomChatSeed) {
    const key = seed.summary.trim();
    if (!key || seededSymptomRef.current === key) return;
    seededSymptomRef.current = key;
    const userContent = `I completed a symptom check.\n\n${seed.summary}`;
    const assistantContent = [
      '**Symptom check summary**',
      '',
      seed.summary,
      '',
      '**What you can do next**',
      '',
      ...seed.nextSteps.map((step) => `- ${step}`),
      '',
      'You can ask me a follow-up question about these symptoms.',
    ].join('\n');
    setMessages((prev) => [
      ...prev,
      { id: newId(), role: 'user', content: userContent },
      { id: newId(), role: 'assistant', content: assistantContent },
    ]);
    setError('');
    setRetry(null);
  }

  function focusChat() {
    document.getElementById('icare-chat')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => document.getElementById('message')?.focus(), 250);
  }

  function pickAttachment(candidate: File | null | undefined) {
    setAttachmentError('');
    if (!candidate) return;
    const allowedExtension = /\.(pdf|jpe?g|png|webp|heic|txt)$/i.test(candidate.name);
    if (candidate.size > MAX_ATTACHMENT_BYTES) {
      setAttachmentError('File is too large. The maximum size is 25 MB.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (!ACCEPTED_ATTACHMENTS.includes(candidate.type) && !allowedExtension) {
      setAttachmentError('Unsupported file type. Upload a PDF, JPG, PNG, WEBP, HEIC or TXT file.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setAttachment(candidate);
    setAttachmentConsent(false);
  }

  function removeAttachment() {
    setAttachment(null);
    setAttachmentConsent(false);
    setAttachmentError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function sendAttachment(file: File, text: string) {
    if (sending) return;
    if (!attachmentConsent) {
      setAttachmentError('Please confirm consent before sending an attachment.');
      return;
    }

    const trimmed =
      text.trim() || 'Please summarize this document and explain the key values in plain language.';
    const history: ChatTurn[] = messages
      .slice(-10)
      .map((message) => ({ role: message.role, content: message.content }));
    const formData = new FormData();
    formData.append('file', file);
    formData.append('message', trimmed);
    formData.append('language', language);
    formData.append('history', JSON.stringify(history));
    formData.append('consent', 'true');

    setSending(true);
    setError('');
    setRetry(null);
    setAttachmentError('');

    try {
      const response = await apiUpload<ChatResponse>('/icare/chat-with-attachments', formData);
      setMessages((prev) => [
        ...prev,
        { id: newId(), role: 'user', content: trimmed, attachmentName: file.name },
        {
          id: newId(),
          role: 'assistant',
          content: response.reply,
          model: response.model,
          latency: response.latency_ms,
          attachmentNote: formatAttachmentNote(response.attachment),
        },
      ]);
      setInput('');
      setAttachment(null);
      setAttachmentConsent(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'iCare AI could not process this attachment. Please try again.',
      );
    } finally {
      setSending(false);
    }
  }

  function toggleVoice() {
    if (typeof window === 'undefined') return;
    if (listening) {
      recognitionRef.current?.stop?.();
      return;
    }

    const speechWindow = window as unknown as {
      SpeechRecognition?: new () => any;
      webkitSpeechRecognition?: new () => any;
    };
    const SpeechRecognitionCtor = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      setVoiceNotice('Voice input is not supported in this browser. You can type your question.');
      return;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = language === 'hi' ? 'hi-IN' : language === 'mr' ? 'mr-IN' : 'en-IN';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => {
      setListening(true);
      setVoiceNotice('');
    };
    recognition.onresult = (event: any) => {
      let transcript = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        transcript += event.results[i][0].transcript;
      }
      if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    recognition.onerror = (event: any) => {
      setListening(false);
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setVoiceNotice('Microphone permission was denied. You can type your question instead.');
      } else if (event.error === 'no-speech') {
        setVoiceNotice('No speech was detected. Please try again.');
      } else if (event.error !== 'aborted') {
        setVoiceNotice('Voice input stopped. You can type your question instead.');
      }
    };
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setListening(false);
      setVoiceNotice('Voice input could not start. You can type your question instead.');
    }
  }

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (attachment) {
      void sendAttachment(attachment, input);
      return;
    }
    void send(input);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (attachment) {
        void sendAttachment(attachment, input);
        return;
      }
      void send(input);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="iCare AI"
        description="Ask general healthcare questions. iCare AI offers general information and is not a diagnosis or prescription."
      />

      {intakeOpen ? (
        <SymptomIntakePanel
          language={language}
          onClose={() => setIntakeOpen(false)}
          onSeedChat={seedSymptomChat}
          onOpenChat={focusChat}
        />
      ) : null}

      <Card id="icare-chat" className="flex h-[calc(100vh-16rem)] min-h-[520px] flex-col overflow-hidden">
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
            <button
              type="button"
              onClick={() => setIntakeOpen((open) => !open)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold',
                intakeOpen
                  ? 'border-teal/40 bg-teal-soft text-teal'
                  : 'border-border bg-white text-muted hover:bg-page hover:text-navy',
              )}
              aria-label="Symptom check"
              aria-pressed={intakeOpen}
            >
              <Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Symptom check</span>
            </button>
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
                    <>
                      <p className="whitespace-pre-wrap">{message.content}</p>
                      {message.attachmentName ? (
                        <p className="mt-1 flex items-center gap-1 text-xs text-white/80">
                          <FileText className="h-3.5 w-3.5" aria-hidden="true" /> {message.attachmentName}
                        </p>
                      ) : null}
                    </>
                  )}
                  {message.role === 'assistant' &&
                  (message.model || message.latency || message.attachmentNote) ? (
                    <p className="mt-1.5 text-[11px] text-muted">
                      {message.attachmentNote ? `${message.attachmentNote} · ` : ''}
                      {message.model && message.model !== 'none' ? message.model : ''}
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

          {attachment ? (
            <div className="mb-2 rounded-lg border border-border bg-page px-3 py-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <FileText className="h-4 w-4 shrink-0 text-teal" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-navy">{attachment.name}</p>
                    <p className="text-xs text-muted">
                      {formatBytes(attachment.size)} · text is extracted on the server
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={removeAttachment}
                  aria-label="Remove attachment"
                  className="rounded p-1 text-muted hover:bg-white hover:text-navy"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <label className="mt-2 flex items-start gap-2 text-xs leading-relaxed text-muted">
                <input
                  type="checkbox"
                  checked={attachmentConsent}
                  onChange={(event) => setAttachmentConsent(event.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 accent-teal"
                />
                <span>
                  I consent to sending this file&apos;s extracted text to the AI provider for this chat.
                  The file is not stored by iCare AI.
                </span>
              </label>
              {attachmentError ? <p className="mt-1 text-xs text-error">{attachmentError}</p> : null}
            </div>
          ) : attachmentError ? (
            <p className="mb-2 text-xs text-error">{attachmentError}</p>
          ) : null}

          {voiceNotice ? <p className="mb-2 text-xs text-muted">{voiceNotice}</p> : null}
          {listening ? (
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-teal">
              <span className="h-2 w-2 animate-pulse rounded-full bg-teal" /> Listening… speak now.
              Check the transcript before sending.
            </p>
          ) : null}

          <form onSubmit={onSubmit} className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              className="sr-only"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.txt"
              onChange={(event) => pickAttachment(event.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={sending}
              className="rounded-lg border border-border bg-white p-2.5 text-muted hover:bg-page hover:text-navy disabled:opacity-60"
              aria-label="Attach a document"
              title="Attach a document"
            >
              <Paperclip className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={toggleVoice}
              disabled={sending}
              className={cn(
                'rounded-lg border p-2.5 disabled:opacity-60',
                listening
                  ? 'border-error/40 bg-error-bg text-error'
                  : 'border-border bg-white text-muted hover:bg-page hover:text-navy',
              )}
              aria-label={listening ? 'Stop voice input' : 'Start voice input'}
              aria-pressed={listening}
              title={listening ? 'Stop voice input' : 'Voice input'}
            >
              <Mic className="h-4 w-4" />
            </button>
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
              placeholder={attachment ? 'Ask about this document…' : 'Ask a general health question…'}
              className="max-h-40 min-h-[44px] flex-1 resize-none rounded-lg border border-border bg-white px-3 py-2.5 text-sm text-body placeholder:text-muted/70 focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20"
            />
            <Button
              type="submit"
              loading={sending}
              disabled={(!input.trim() && !attachment) || (Boolean(attachment) && !attachmentConsent)}
              aria-label="Send message"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Send</span>
            </Button>
          </form>
          <p className="mt-2 text-center text-[11px] leading-relaxed text-muted">
            {SAFETY_NOTICE} Chats and attachments are processed for this session only and are not
            stored by Medicare AI.
          </p>
        </div>
      </Card>
    </div>
  );
}
