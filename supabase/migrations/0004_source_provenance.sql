-- Source provenance and provider scheduling.
-- Production schema for the real-data intelligence modules. The API also supports
-- a durable JSON-store fallback for local demos without running this migration.

alter table public.doctors
  add column if not exists primary_specialty_id text,
  add column if not exists currency text not null default 'INR',
  add column if not exists system_of_medicine text,
  add column if not exists timezone text not null default 'Asia/Kolkata',
  add column if not exists source_type text not null default 'medicare_provider',
  add column if not exists source_record_id text,
  add column if not exists profile_updated_at timestamptz,
  add column if not exists registration_number_hash text,
  add column if not exists registration_body text,
  add column if not exists nmr_id text,
  add column if not exists hpr_id text,
  add column if not exists consent_to_verify boolean not null default false,
  add column if not exists consent_at timestamptz,
  add column if not exists verification_method text,
  add column if not exists verification_source text,
  add column if not exists verification_scope text,
  add column if not exists verification_checked_at timestamptz,
  add column if not exists verification_next_review_at timestamptz;

alter table public.doctor_clinics
  add column if not exists website text,
  add column if not exists timezone text not null default 'Asia/Kolkata',
  add column if not exists source_type text not null default 'medicare_provider',
  add column if not exists owner_user_id uuid references auth.users(id) on delete set null,
  add column if not exists is_active boolean not null default true,
  add column if not exists updated_at timestamptz not null default now();

alter table public.doctor_verifications
  add column if not exists method text,
  add column if not exists source_reference text,
  add column if not exists checked_at timestamptz,
  add column if not exists next_review_at timestamptz;

create table if not exists public.doctor_schedule_rules (
  id                 text primary key,
  doctor_id          text not null references public.doctors(id) on delete cascade,
  clinic_id          text not null references public.doctor_clinics(id) on delete cascade,
  weekday            integer not null check (weekday between 0 and 6),
  start_time         text not null,
  end_time           text not null,
  slot_minutes       integer not null default 20 check (slot_minutes between 5 and 240),
  consultation_types text[] not null default '{}',
  timezone           text not null default 'Asia/Kolkata',
  effective_from     timestamptz,
  effective_to       timestamptz,
  active             boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index if not exists doctor_schedule_rules_lookup_idx
  on public.doctor_schedule_rules (doctor_id, active, weekday);

alter table public.doctor_schedule_rules enable row level security;

drop policy if exists "doctor_schedule_rules_public_read" on public.doctor_schedule_rules;
create policy "doctor_schedule_rules_public_read" on public.doctor_schedule_rules
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.doctors d
      where d.id = doctor_id and d.profile_status = 'published'
    )
  );

drop policy if exists "doctor_schedule_rules_owner_write" on public.doctor_schedule_rules;
create policy "doctor_schedule_rules_owner_write" on public.doctor_schedule_rules
  for all to authenticated
  using (
    exists (
      select 1 from public.doctors d
      where d.id = doctor_id and d.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.doctors d
      where d.id = doctor_id and d.user_id = auth.uid()
    )
  );

create table if not exists public.doctor_schedule_exceptions (
  id          text primary key,
  doctor_id   text not null references public.doctors(id) on delete cascade,
  clinic_id   text not null references public.doctor_clinics(id) on delete cascade,
  date        date not null,
  type        text not null check (type in ('closed','custom')),
  start_time  text,
  end_time    text,
  reason      text,
  created_at  timestamptz not null default now()
);

create unique index if not exists doctor_schedule_exceptions_unique_idx
  on public.doctor_schedule_exceptions (doctor_id, clinic_id, date);

alter table public.doctor_schedule_exceptions enable row level security;

drop policy if exists "doctor_schedule_exceptions_public_read" on public.doctor_schedule_exceptions;
create policy "doctor_schedule_exceptions_public_read" on public.doctor_schedule_exceptions
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.doctors d
      where d.id = doctor_id and d.profile_status = 'published'
    )
  );

drop policy if exists "doctor_schedule_exceptions_owner_write" on public.doctor_schedule_exceptions;
create policy "doctor_schedule_exceptions_owner_write" on public.doctor_schedule_exceptions
  for all to authenticated
  using (
    exists (
      select 1 from public.doctors d
      where d.id = doctor_id and d.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.doctors d
      where d.id = doctor_id and d.user_id = auth.uid()
    )
  );

alter table public.appointments
  add column if not exists idempotency_key text;

create unique index if not exists appointments_patient_idempotency_idx
  on public.appointments (patient_id, idempotency_key)
  where idempotency_key is not null;

alter table public.medicine_catalog
  alter column prescription_only drop not null,
  add column if not exists manufacturer text,
  add column if not exists source_id text,
  add column if not exists source_record_id text,
  add column if not exists region text not null default 'US',
  add column if not exists retrieved_at timestamptz,
  add column if not exists source_updated_at timestamptz,
  add column if not exists source_record_url text,
  add column if not exists label_sections jsonb not null default '[]'::jsonb,
  add column if not exists cache_status text not null default 'live';

alter table public.user_medicines
  add column if not exists source_classification text not null default 'user_entered'
  check (source_classification in ('catalogue_linked','prescription_confirmed','user_entered'));

alter table public.prescription_uploads
  add column if not exists reviewed_at timestamptz;

create table if not exists public.medicine_search_cache (
  cache_key    text primary key,
  source_id    text not null,
  payload      jsonb not null,
  retrieved_at timestamptz not null default now(),
  expires_at   timestamptz not null
);

create index if not exists medicine_search_cache_expiry_idx
  on public.medicine_search_cache (expires_at);

alter table public.medicine_search_cache enable row level security;

drop policy if exists "medicine_search_cache_service_only" on public.medicine_search_cache;
create policy "medicine_search_cache_service_only" on public.medicine_search_cache
  for all to authenticated
  using (false)
  with check (false);
