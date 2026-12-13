-- =====================================================================
-- Medicare AI - intelligence modules
-- Emergency, medicine, and doctor intelligence.
--
-- The running demo uses the durable JSON store in apps/api/.data so the
-- product works without DDL access. Apply this file in the Supabase SQL
-- editor to provision the production tables. The API uses the service
-- role and enforces ownership itself; the RLS policies below are
-- defence-in-depth for any direct client access.
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- Emergency Intelligence
-- ---------------------------------------------------------------------
create table if not exists public.emergency_profiles (
  user_id            uuid primary key references auth.users(id) on delete cascade,
  helper_name        text not null,
  helper_phone       text not null,
  helper_whatsapp    text,
  relationship       text,
  patient_phone      text,
  consent_confirmed  boolean not null default false,
  consent_at         timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

alter table public.emergency_profiles enable row level security;

drop policy if exists "emergency_profiles_owner" on public.emergency_profiles;
create policy "emergency_profiles_owner" on public.emergency_profiles
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create table if not exists public.emergency_events (
  id                      uuid primary key default gen_random_uuid(),
  public_id               text not null unique,
  user_id                 uuid not null references auth.users(id) on delete cascade,
  status                  text not null check (status in ('ACTIVE','CANCELLED','EXPIRED')),
  location_status         text not null check (location_status in ('CAPTURED','UNAVAILABLE')),
  latitude                double precision,
  longitude               double precision,
  accuracy_meters         double precision,
  formatted_address       text,
  place_id                text,
  captured_at             timestamptz,
  helper_name             text,
  helper_phone            text,
  helper_whatsapp         text,
  patient_phone           text,
  share_token_hash        text not null,
  share_token_expires_at  timestamptz not null,
  notification_status     text not null default 'NOT_CONFIGURED',
  notification_message    text,
  cancelled_reason        text,
  cancelled_at            timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create index if not exists emergency_events_user_created_idx
  on public.emergency_events (user_id, created_at desc);
create unique index if not exists emergency_events_share_token_idx
  on public.emergency_events (share_token_hash);

alter table public.emergency_events enable row level security;

drop policy if exists "emergency_events_owner" on public.emergency_events;
create policy "emergency_events_owner" on public.emergency_events
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create table if not exists public.emergency_notifications (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.emergency_events(id) on delete cascade,
  channel     text not null check (channel in ('FCM','WHATSAPP','SMS')),
  status      text not null,
  detail      text,
  created_at  timestamptz not null default now()
);

create index if not exists emergency_notifications_event_idx
  on public.emergency_notifications (event_id, created_at desc);

alter table public.emergency_notifications enable row level security;

drop policy if exists "emergency_notifications_owner" on public.emergency_notifications;
create policy "emergency_notifications_owner" on public.emergency_notifications
  for all to authenticated
  using (
    exists (
      select 1 from public.emergency_events e
      where e.id = event_id and e.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.emergency_events e
      where e.id = event_id and e.user_id = auth.uid()
    )
  );

create table if not exists public.ambulance_services (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null,
  phone                text not null,
  city                 text not null,
  service_areas        text[] not null default '{}',
  notes                text,
  source_url           text,
  verification_status  text not null default 'UNVERIFIED'
                       check (verification_status in ('VERIFIED','UNVERIFIED','DISABLED')),
  is_active            boolean not null default true,
  is_demo              boolean not null default false,
  last_verified_at     timestamptz,
  verified_by_user_id  uuid references auth.users(id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index if not exists ambulance_services_city_idx
  on public.ambulance_services (city, verification_status, is_active);

alter table public.ambulance_services enable row level security;

drop policy if exists "ambulance_services_public_read" on public.ambulance_services;
create policy "ambulance_services_public_read" on public.ambulance_services
  for select to anon, authenticated
  using (is_active and verification_status = 'VERIFIED');

-- ---------------------------------------------------------------------
-- Medicine Intelligence
-- ---------------------------------------------------------------------
create table if not exists public.medicine_catalog (
  id                text primary key,
  display_name      text not null,
  generic_name      text,
  brand_name        text,
  dosage_form       text,
  route             text,
  ingredients       jsonb not null default '[]'::jsonb,
  prescription_only boolean not null default false,
  overview          text,
  uses              text[] not null default '{}',
  side_effects      text[] not null default '{}',
  warnings          text[] not null default '{}',
  storage           text,
  source            jsonb not null default '{}'::jsonb,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

alter table public.medicine_catalog enable row level security;

drop policy if exists "medicine_catalog_public_read" on public.medicine_catalog;
create policy "medicine_catalog_public_read" on public.medicine_catalog
  for select to anon, authenticated using (true);

create table if not exists public.user_medicines (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid not null references auth.users(id) on delete cascade,
  medicine_id            text references public.medicine_catalog(id) on delete set null,
  name                   text not null,
  generic_name           text,
  strength               text,
  form                   text,
  instructions           text,
  notes                  text,
  start_date             date,
  end_date               date,
  status                 text not null default 'active'
                         check (status in ('active','completed','archived')),
  source_prescription_id uuid,
  confirmed_at           timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create index if not exists user_medicines_user_idx
  on public.user_medicines (user_id, status, created_at desc);

alter table public.user_medicines enable row level security;

drop policy if exists "user_medicines_owner" on public.user_medicines;
create policy "user_medicines_owner" on public.user_medicines
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create table if not exists public.prescription_uploads (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  file_name     text not null,
  mime_type     text not null,
  file_size     bigint not null check (file_size >= 0),
  storage_path  text not null unique,
  status        text not null default 'uploaded'
                check (status in ('uploaded','processing','extracted','confirmed','failed')),
  extraction    jsonb,
  error         text,
  processed_at  timestamptz,
  confirmed_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists prescription_uploads_user_idx
  on public.prescription_uploads (user_id, created_at desc);

alter table public.prescription_uploads enable row level security;

drop policy if exists "prescription_uploads_owner" on public.prescription_uploads;
create policy "prescription_uploads_owner" on public.prescription_uploads
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create table if not exists public.medication_reminders (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users(id) on delete cascade,
  user_medicine_id  uuid not null references public.user_medicines(id) on delete cascade,
  times             text[] not null,
  frequency         text not null default 'daily'
                    check (frequency in ('daily','weekly','custom')),
  start_date        date not null,
  end_date          date,
  timezone          text not null default 'Asia/Kolkata',
  last_status       text check (last_status in ('taken','skipped')),
  last_status_at    timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists medication_reminders_user_idx
  on public.medication_reminders (user_id, created_at desc);
create index if not exists medication_reminders_medicine_idx
  on public.medication_reminders (user_medicine_id);

alter table public.medication_reminders enable row level security;

drop policy if exists "medication_reminders_owner" on public.medication_reminders;
create policy "medication_reminders_owner" on public.medication_reminders
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- Doctor Intelligence
-- ---------------------------------------------------------------------
create table if not exists public.doctors (
  id                        text primary key,
  user_id                   uuid references auth.users(id) on delete set null,
  name                      text not null,
  specialties               text[] not null default '{}',
  experience_years          integer not null default 0 check (experience_years >= 0),
  qualifications            jsonb not null default '[]'::jsonb,
  languages                 text[] not null default '{}',
  consultation_fee          integer not null default 0 check (consultation_fee >= 0),
  consultation_types        text[] not null default '{}',
  bio                       text,
  public_phone              text,
  public_email              text,
  registration_number_masked text,
  profile_status            text not null default 'pending_verification'
                            check (profile_status in ('pending_verification','published','suspended','archived')),
  verification_status       text not null default 'pending'
                            check (verification_status in ('demo','pending','verified','unverified','rejected')),
  verification_explanation  text,
  verification_history      jsonb not null default '[]'::jsonb,
  is_demo                   boolean not null default false,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);

create index if not exists doctors_public_idx
  on public.doctors (profile_status, verification_status, name);

alter table public.doctors enable row level security;

drop policy if exists "doctors_public_read" on public.doctors;
create policy "doctors_public_read" on public.doctors
  for select to anon, authenticated
  using (profile_status = 'published');

drop policy if exists "doctors_owner_read" on public.doctors;
create policy "doctors_owner_read" on public.doctors
  for select to authenticated
  using (user_id = auth.uid());

create table if not exists public.doctor_clinics (
  id            text primary key,
  doctor_id     text not null references public.doctors(id) on delete cascade,
  name          text not null,
  address       text not null,
  city          text not null,
  state         text,
  postal_code   text,
  latitude      double precision not null,
  longitude     double precision not null,
  public_phone  text,
  created_at    timestamptz not null default now()
);

create index if not exists doctor_clinics_doctor_idx
  on public.doctor_clinics (doctor_id);

alter table public.doctor_clinics enable row level security;

drop policy if exists "doctor_clinics_public_read" on public.doctor_clinics;
create policy "doctor_clinics_public_read" on public.doctor_clinics
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.doctors d
      where d.id = doctor_id and d.profile_status = 'published'
    )
  );

create table if not exists public.doctor_availability (
  id                text primary key,
  doctor_id         text not null references public.doctors(id) on delete cascade,
  clinic_id         text not null references public.doctor_clinics(id) on delete cascade,
  start_at          timestamptz not null,
  end_at            timestamptz not null,
  consultation_type text not null check (consultation_type in ('in_person','video')),
  status            text not null default 'available'
                    check (status in ('available','booked','blocked')),
  created_at        timestamptz not null default now()
);

create index if not exists doctor_availability_lookup_idx
  on public.doctor_availability (doctor_id, start_at, status);

alter table public.doctor_availability enable row level security;

drop policy if exists "doctor_availability_public_read" on public.doctor_availability;
create policy "doctor_availability_public_read" on public.doctor_availability
  for select to anon, authenticated
  using (
    status = 'available'
    and exists (
      select 1 from public.doctors d
      where d.id = doctor_id and d.profile_status = 'published'
    )
  );

create table if not exists public.doctor_verifications (
  id           uuid primary key default gen_random_uuid(),
  doctor_id    text not null references public.doctors(id) on delete cascade,
  status       text not null check (status in ('demo','pending','verified','unverified','rejected')),
  source_name  text,
  notes        text,
  reviewer_id  uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);

create index if not exists doctor_verifications_doctor_idx
  on public.doctor_verifications (doctor_id, created_at desc);

alter table public.doctor_verifications enable row level security;

drop policy if exists "doctor_verifications_owner_read" on public.doctor_verifications;
create policy "doctor_verifications_owner_read" on public.doctor_verifications
  for select to authenticated
  using (
    exists (
      select 1 from public.doctors d
      where d.id = doctor_id and d.user_id = auth.uid()
    )
  );

create table if not exists public.appointments (
  id                  uuid primary key default gen_random_uuid(),
  public_id           text not null unique,
  patient_id          uuid not null references auth.users(id) on delete cascade,
  doctor_id           text not null references public.doctors(id) on delete restrict,
  clinic_id           text not null references public.doctor_clinics(id) on delete restrict,
  availability_id     text not null references public.doctor_availability(id) on delete restrict,
  consultation_type   text not null check (consultation_type in ('in_person','video')),
  status              text not null default 'pending'
                      check (status in ('pending','confirmed','declined','cancelled')),
  patient_note        text,
  patient_name        text,
  patient_email       text,
  start_at            timestamptz not null,
  end_at              timestamptz not null,
  notification_status text not null default 'NOT_CONFIGURED',
  decision_reason     text,
  decided_by          uuid references auth.users(id) on delete set null,
  decided_at          timestamptz,
  cancelled_reason    text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create unique index if not exists appointments_availability_active_idx
  on public.appointments (availability_id)
  where status in ('pending','confirmed');
create index if not exists appointments_patient_idx
  on public.appointments (patient_id, created_at desc);
create index if not exists appointments_doctor_idx
  on public.appointments (doctor_id, start_at);

alter table public.appointments enable row level security;

drop policy if exists "appointments_patient_read" on public.appointments;
create policy "appointments_patient_read" on public.appointments
  for select to authenticated
  using (
    patient_id = auth.uid()
    or exists (
      select 1 from public.doctors d
      where d.id = doctor_id and d.user_id = auth.uid()
    )
  );

drop policy if exists "appointments_patient_insert" on public.appointments;
create policy "appointments_patient_insert" on public.appointments
  for insert to authenticated
  with check (patient_id = auth.uid());

drop policy if exists "appointments_participant_update" on public.appointments;
create policy "appointments_participant_update" on public.appointments
  for update to authenticated
  using (
    patient_id = auth.uid()
    or exists (
      select 1 from public.doctors d
      where d.id = doctor_id and d.user_id = auth.uid()
    )
  )
  with check (
    patient_id = auth.uid()
    or exists (
      select 1 from public.doctors d
      where d.id = doctor_id and d.user_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------
-- Audit log
-- ---------------------------------------------------------------------
create table if not exists public.audit_logs (
  id           uuid primary key default gen_random_uuid(),
  actor_id     uuid references auth.users(id) on delete set null,
  action       text not null,
  entity_type  text not null,
  entity_id    text not null,
  metadata     jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);

create index if not exists audit_logs_created_idx
  on public.audit_logs (created_at desc);

alter table public.audit_logs enable row level security;
-- No client policies: only the service role writes and reads audit entries.
