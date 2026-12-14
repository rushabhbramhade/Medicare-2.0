-- =====================================================================
-- Medicare AI - Phase 2/5 enhancements
-- Apply after 0001_init.sql. Never edit an already-applied migration.
--
-- Persistence policy:
--   * Vault AI analyses are stored only after explicit user consent.
--   * An analysis belongs to one owner and one medical_documents row.
--   * Deleting a document cascades to its analyses.
--   * iCare chats, attachments and symptom-intake results are NOT stored.
-- =====================================================================

create table if not exists public.document_analyses (
  id                  uuid primary key default gen_random_uuid(),
  owner_id            uuid not null references auth.users(id) on delete cascade,
  document_id         uuid not null references public.medical_documents(id) on delete cascade,
  provider            text not null default 'openrouter',
  model               text not null default '',
  status              text not null check (status in ('completed','partial','unavailable','failed')),
  result_json         jsonb not null,
  extraction_metadata jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now()
);

comment on table public.document_analyses is
  'Consented Vault AI analysis results. Owner-scoped by RLS; deleted with the document.';
comment on column public.document_analyses.result_json is
  'Full structured analyzer response, including health-related findings. Never log this column.';

create index if not exists document_analyses_owner_doc_idx
  on public.document_analyses(owner_id, document_id, created_at desc);

alter table public.document_analyses enable row level security;

drop policy if exists "document_analyses_select_own" on public.document_analyses;
create policy "document_analyses_select_own" on public.document_analyses
  for select using (owner_id = auth.uid());

drop policy if exists "document_analyses_insert_own" on public.document_analyses;
create policy "document_analyses_insert_own" on public.document_analyses
  for insert with check (owner_id = auth.uid());

drop policy if exists "document_analyses_delete_own" on public.document_analyses;
create policy "document_analyses_delete_own" on public.document_analyses
  for delete using (owner_id = auth.uid());

-- Analyses are append-only from the application's perspective. No update policy.

-- ---------------------------------------------------------------------
-- private storage bucket for analysis-history fallback
-- The API writes here when the document_analyses table is not yet applied.
-- Only the service role reads/writes it; no authenticated-user policies are
-- granted, so patients never access this bucket directly.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'medical-analyses-private',
  'medical-analyses-private',
  false,
  1048576,
  array['application/json']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
