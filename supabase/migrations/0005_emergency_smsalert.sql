-- Emergency Intelligence with SMSAlert
-- Production parity for the JSON-backed runtime used by the self-hosted app.
-- Review before applying. This migration is additive and does not drop old columns.

create table if not exists public.emergency_contacts (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null unique references auth.users(id) on delete cascade,
  helper_name           text not null,
  helper_phone_e164     text not null,
  relationship          text,
  patient_phone_e164    text,
  consent_confirmed     boolean not null default false,
  consent_confirmed_at  timestamptz,
  is_active             boolean not null default true,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

alter table public.emergency_contacts enable row level security;

drop policy if exists "emergency_contacts_owner" on public.emergency_contacts;
create policy "emergency_contacts_owner" on public.emergency_contacts
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

alter table public.emergency_events
  add column if not exists emergency_contact_id uuid references public.emergency_contacts(id) on delete set null,
  add column if not exists location_source text,
  add column if not exists nearest_hospital_place_id text,
  add column if not exists nearest_hospital_name text,
  add column if not exists nearest_hospital_address text,
  add column if not exists nearest_hospital_phone text,
  add column if not exists nearest_hospital_maps_url text,
  add column if not exists nearest_hospital_distance_meters double precision,
  add column if not exists ambulance_service_id uuid,
  add column if not exists ambulance_name text,
  add column if not exists ambulance_phone_snapshot text,
  add column if not exists ambulance_last_verified_at timestamptz,
  add column if not exists sms_status text not null default 'PENDING',
  add column if not exists sms_status_message text,
  add column if not exists sms_template_key text,
  add column if not exists sms_provider_message_id text,
  add column if not exists sms_provider_batch_id text,
  add column if not exists sms_accepted_at timestamptz,
  add column if not exists sms_delivered_at timestamptz,
  add column if not exists cancellation_sms_status text not null default 'NOT_REQUESTED',
  add column if not exists cancellation_sms_message text,
  add column if not exists share_token_revoked_at timestamptz;

alter table public.emergency_events drop constraint if exists emergency_events_status_check;
alter table public.emergency_events
  add constraint emergency_events_status_check
  check (status in ('CREATED','LOCATION_PENDING','ACTIVE','CANCELLED','CLOSED','EXPIRED'));

alter table public.emergency_events drop constraint if exists emergency_events_location_status_check;
alter table public.emergency_events
  add constraint emergency_events_location_status_check
  check (location_status in ('PENDING','CAPTURED','UNAVAILABLE','MANUAL'));

create index if not exists emergency_events_status_created_idx
  on public.emergency_events (status, created_at desc);
create index if not exists emergency_events_sms_status_idx
  on public.emergency_events (sms_status, created_at desc);

create table if not exists public.emergency_notifications (
  id                    uuid primary key default gen_random_uuid(),
  event_id              uuid not null references public.emergency_events(id) on delete cascade,
  recipient_user_id     uuid references auth.users(id) on delete set null,
  recipient_phone_masked text,
  recipient_phone_hash  text,
  channel               text not null check (channel in ('SMS')),
  provider_name         text not null,
  template_key          text,
  provider_message_id   text,
  provider_batch_id     text,
  provider_reference    text,
  provider_status       text,
  status                text not null,
  deduplication_key     text not null unique,
  attempt_count         integer not null default 0,
  last_attempt_at       timestamptz,
  accepted_at           timestamptz,
  delivered_at          timestamptz,
  failed_at             timestamptz,
  error_code            text,
  error_message_safe    text,
  detail                text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

alter table public.emergency_notifications
  add column if not exists recipient_user_id uuid references auth.users(id) on delete set null,
  add column if not exists recipient_phone_masked text,
  add column if not exists recipient_phone_hash text,
  add column if not exists provider_name text,
  add column if not exists template_key text,
  add column if not exists provider_message_id text,
  add column if not exists provider_batch_id text,
  add column if not exists provider_reference text,
  add column if not exists provider_status text,
  add column if not exists deduplication_key text,
  add column if not exists attempt_count integer not null default 0,
  add column if not exists last_attempt_at timestamptz,
  add column if not exists accepted_at timestamptz,
  add column if not exists delivered_at timestamptz,
  add column if not exists failed_at timestamptz,
  add column if not exists error_code text,
  add column if not exists error_message_safe text,
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists emergency_notifications_dedup_idx
  on public.emergency_notifications (deduplication_key)
  where deduplication_key is not null;

create index if not exists emergency_notifications_event_idx
  on public.emergency_notifications (event_id, channel, status, created_at desc);
create index if not exists emergency_notifications_provider_msg_idx
  on public.emergency_notifications (provider_message_id);

create table if not exists public.emergency_outbox (
  id              uuid primary key default gen_random_uuid(),
  job_key         text not null unique,
  event_id        uuid not null references public.emergency_events(id) on delete cascade,
  job_type        text not null,
  state           text not null default 'PENDING',
  attempts        integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error_safe text,
  payload         jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists emergency_outbox_due_idx
  on public.emergency_outbox (state, next_attempt_at);

create table if not exists public.emergency_share_tokens (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.emergency_events(id) on delete cascade,
  token_hash  text not null unique,
  expires_at  timestamptz not null,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now()
);

create index if not exists emergency_share_tokens_lookup_idx
  on public.emergency_share_tokens (token_hash, expires_at);

create table if not exists public.emergency_audit_logs (
  id              uuid primary key default gen_random_uuid(),
  event_id        uuid references public.emergency_events(id) on delete set null,
  actor_user_id   uuid references auth.users(id) on delete set null,
  action          text not null,
  metadata_safe   jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);

create index if not exists emergency_audit_logs_event_idx
  on public.emergency_audit_logs (event_id, created_at desc);

alter table public.ambulance_services
  add column if not exists display_phone text,
  add column if not exists address text,
  add column if not exists latitude double precision,
  add column if not exists longitude double precision;

alter table public.ambulance_services
  drop constraint if exists ambulance_services_verification_status_check;
alter table public.ambulance_services
  add constraint ambulance_services_verification_status_check
  check (verification_status in ('VERIFIED','UNVERIFIED','STALE','DISABLED'));

alter table public.emergency_notifications enable row level security;

drop policy if exists "emergency_notifications_owner" on public.emergency_notifications;
create policy "emergency_notifications_owner" on public.emergency_notifications
  for select to authenticated
  using (
    exists (
      select 1 from public.emergency_events e
      where e.id = event_id and e.user_id = auth.uid()
    )
  );

comment on table public.emergency_notifications is
  'Emergency SMS notification attempts. Provider acceptance is separate from handset delivery.';
comment on table public.emergency_outbox is
  'Durable emergency jobs. Never store API keys, raw share tokens or full SMS bodies here.';
