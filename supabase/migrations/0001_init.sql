-- =====================================================================
-- Medicare AI - initial schema, RLS and private storage policies
-- Run this once in the Supabase SQL editor (or `supabase db push`).
-- The application also works without these tables by falling back to
-- Supabase Auth user metadata + private Storage; applying this file
-- enables the fully DB-backed profile/metadata model.
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- profiles : one row per auth user
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id                uuid primary key references auth.users(id) on delete cascade,
  full_name         text,
  phone             text,
  city              text,
  preferred_language text not null default 'en' check (preferred_language in ('en','hi','mr')),
  avatar_url        text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (id = auth.uid());

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (id = auth.uid());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- ---------------------------------------------------------------------
-- medical_documents : metadata only; binaries live in private storage
-- ---------------------------------------------------------------------
create table if not exists public.medical_documents (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null references auth.users(id) on delete cascade,
  original_filename text not null,
  storage_path      text not null unique,
  mime_type         text not null,
  file_size         bigint not null check (file_size >= 0),
  document_label    text,
  created_at        timestamptz not null default now()
);

create index if not exists medical_documents_owner_idx
  on public.medical_documents(owner_id, created_at desc);

alter table public.medical_documents enable row level security;

drop policy if exists "medical_documents_select_own" on public.medical_documents;
create policy "medical_documents_select_own" on public.medical_documents
  for select using (owner_id = auth.uid());

drop policy if exists "medical_documents_insert_own" on public.medical_documents;
create policy "medical_documents_insert_own" on public.medical_documents
  for insert with check (owner_id = auth.uid());

drop policy if exists "medical_documents_delete_own" on public.medical_documents;
create policy "medical_documents_delete_own" on public.medical_documents
  for delete using (owner_id = auth.uid());

-- ---------------------------------------------------------------------
-- optional: chat history (disabled by default in the MVP)
-- ---------------------------------------------------------------------
create table if not exists public.ai_conversations (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users(id) on delete cascade,
  title      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  owner_id        uuid not null references auth.users(id) on delete cascade,
  role            text not null check (role in ('user','assistant','system')),
  content         text not null,
  created_at      timestamptz not null default now()
);

alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;

drop policy if exists "ai_conversations_own" on public.ai_conversations;
create policy "ai_conversations_own" on public.ai_conversations
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "ai_messages_own" on public.ai_messages;
create policy "ai_messages_own" on public.ai_messages
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- ---------------------------------------------------------------------
-- auto-create a profile row for every new auth user
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, preferred_language)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(new.raw_user_meta_data->>'preferred_language', 'en')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- private storage bucket + owner-scoped policies
-- objects are stored under "{auth.uid()}/..." so ownership is path-based
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'medical-records-private',
  'medical-records-private',
  false,
  26214400,
  array['application/pdf','image/jpeg','image/png','image/webp','image/heic','text/plain']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "medical_objects_select_own" on storage.objects;
create policy "medical_objects_select_own" on storage.objects
  for select using (
    bucket_id = 'medical-records-private'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "medical_objects_insert_own" on storage.objects;
create policy "medical_objects_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'medical-records-private'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "medical_objects_delete_own" on storage.objects;
create policy "medical_objects_delete_own" on storage.objects
  for delete using (
    bucket_id = 'medical-records-private'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
