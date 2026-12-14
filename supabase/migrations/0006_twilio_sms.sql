-- Twilio Programmable SMS is the emergency helper notification provider.
-- This migration removes the retired Firebase/FCM schema and records the
-- SMS-specific state used by the application.

drop table if exists public.emergency_devices;

alter table public.emergency_events
  drop column if exists fcm_status,
  drop column if exists fcm_status_message,
  add column if not exists share_token_seed text;

alter table public.emergency_notifications
  drop constraint if exists emergency_notifications_channel_check;
delete from public.emergency_notifications where channel <> 'SMS';
alter table public.emergency_notifications
  add constraint emergency_notifications_channel_check check (channel in ('SMS'));

comment on column public.emergency_events.sms_status is
  'Twilio SMS request and carrier delivery status for the helper alert.';
comment on column public.emergency_events.sms_status_message is
  'Safe human-readable SMS status. Never contains credentials or the raw helper URL.';
comment on column public.emergency_notifications.channel is
  'Emergency alerts use Twilio Programmable SMS only.';

create table if not exists public.emergency_sms_attempts (
  id                    uuid primary key default gen_random_uuid(),
  event_id              uuid not null references public.emergency_events(id) on delete cascade,
  recipient_phone_hash  text not null,
  recipient_phone_masked text,
  provider              text not null default 'TWILIO',
  provider_message_id   text,
  provider_status       text,
  status                text not null,
  segments              integer,
  error_code            text,
  error_message_safe    text,
  requested_at          timestamptz not null default now(),
  delivered_at          timestamptz,
  created_at            timestamptz not null default now(),
  unique (event_id)
);

create index if not exists emergency_sms_attempts_sid_idx
  on public.emergency_sms_attempts (provider_message_id);
create index if not exists emergency_sms_attempts_event_idx
  on public.emergency_sms_attempts (event_id, requested_at desc);

create table if not exists public.emergency_sms_budget (
  budget_date   date primary key,
  sent_count    integer not null default 0,
  updated_at    timestamptz not null default now()
);

alter table public.emergency_sms_attempts enable row level security;
drop policy if exists "emergency_sms_attempts_owner" on public.emergency_sms_attempts;
create policy "emergency_sms_attempts_owner" on public.emergency_sms_attempts
  for select to authenticated
  using (
    exists (
      select 1 from public.emergency_events e
      where e.id = event_id and e.user_id = auth.uid()
    )
  );

comment on table public.emergency_sms_attempts is
  'One Twilio SMS attempt per SOS event. Raw phone numbers and message bodies are not stored.';
comment on table public.emergency_sms_budget is
  'Daily SMS send budget used to prevent accidental spend.';
