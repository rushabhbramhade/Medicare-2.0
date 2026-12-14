# Medicare AI — Doctor Intelligence Architecture (Real-Data Edition)

## 1. Architecture decisions

- Preserve the existing Next.js, NestJS, Supabase/PostgreSQL and optional FastAPI architecture.
- NestJS remains the public API gateway and authority for business rules.
- Keep HPR and UHI as independent server-side adapters; neither is assumed to be accessible until onboarding and credentials are confirmed.
- NMR is manual-review evidence unless NMC documents an approved public API.
- Medicare-managed providers are the dependable MVP directory and availability source.
- No provider/doctor/slot demo seed data in production.
- Availability must be maintained by an actual doctor/clinic or returned by a participating network. Never use AI-generated slots.

## 2. High-level flow

```text
Patient / Doctor / Admin browser
          |
          v
Next.js Web (existing shell)
          | same-origin /backend/* rewrite
          v
NestJS API Gateway
   |          |               |                |
   v          v               v                v
Provider DB  HPR Adapter     UHI Adapter       Notification module
              |
              +--> HFR facility adapter (optional, if approved)
   |          |               |                |
   +----------+---------------+----------------+
                          |
                          v
                 Supabase PostgreSQL
                 profiles / credentials / clinics /
                 schedules / slots / appointments /
                 audit / notification events
```

## 3. Data-source adapter contract

```ts
interface DoctorDirectoryProvider {
  search(query: DoctorSearchQuery): Promise<DoctorSearchResponse>;
  getProfile?(externalId: string): Promise<ExternalDoctor | null>;
  getAvailability?(query: AvailabilityQuery): Promise<ProviderSlot[] | ProviderAvailabilityResult>;
  createBooking?(request: ProviderBookingRequest): Promise<ProviderBookingResult>;
}
```

Every adapter response carries provider ID, source type, retrieval time, region/scope and fields exactly as supplied. A provider failure is not an empty search result.

## 4. Integrations

### Medicare provider directory (MVP)
- Doctor application creates a pending profile.
- Admin checks credentials and publishes only approved profile fields.
- Doctor/clinic manages contact, clinic locations and schedule.
- Database is authoritative for Medicare-managed slots.

### ABDM HPR (official registry enrichment)
- Official ABDM guidance describes HPR APIs including enroll doctors, search doctors, get doctor profile and master data.
- Apply via current official sandbox process; use issued client credentials and current API specifications.
- Verify actual response scopes and allowed retention/display before saving data.
- HPR identifies healthcare professionals; it is not live clinic availability or a guarantee of every profile attribute.
- Keep HPR profile identifier and last successful check; do not treat a stale cache as a fresh check.

### NMC NMR (manual verification until supported API access)
- Open `https://nmr.nmc.org.in/search-doctor` from the admin verification queue.
- Reviewer searches by doctor name, State Medical Council registration number, year, NMR ID or council.
- Reviewer records outcome/source/reference and date.
- Never scrape portal pages, automate user login, or reverse engineer internal endpoints.

### ABDM HFR (optional clinic/facility enrichment)
- Official ABDM guidance describes HFR as a national repository for hospitals, clinics, diagnostic centres and pharmacies and notes HFR APIs such as search and facility onboarding.
- Use only documented official endpoints after sandbox/access approval.
- Treat HFR as facility identity/location evidence, not proof of doctor affiliation, clinic hours, slot availability or current service capacity.

### ABDM UHI (optional network integration)
- The public UHI repository describes protocol version `0.0.1` and gateway/network-registry components as pre-release/upcoming in the version information visible at review time. Do not assume a stable national production directory.
- First identify exact current supported protocol, participant role, gateway, network registry and callback requirements from official ABDM documents.
- Use correlation IDs and asynchronous callback state machine; authenticate callbacks as required by specification.
- A discover/search response is not a confirmed booking. Complete protocol-defined select/init/confirm/callback lifecycle.
- Start in sandbox; production only after eligibility, access, testing and certification/onboarding.

## 5. Suggested NestJS module boundaries

Adapt to current repository naming; do not duplicate existing equivalents.

```text
apps/api/src/doctor-intelligence/
  doctors/
  provider-onboarding/
  credentials/
  clinics/
  availability/
  appointments/
  notifications/
  sources/
    doctor-source.interface.ts
    medicare-provider.adapter.ts
    hpr.adapter.ts
    uhi.adapter.ts
    nmr-manual-review.service.ts
```

## 6. Suggested database model

Inspect current schema and migrations first. Add only missing tables in new migrations.

### `doctor_profiles`
`id`, `auth_user_id`, `display_name`, `profile_status`, `system_of_medicine`, `bio`, `public_image_path`, `public_phone`, `public_email`, `source_type`, `source_record_id`, `profile_updated_at`, `created_at`.

### `doctor_credentials`
`id`, `doctor_id`, `registration_body`, `registration_number_encrypted`, `nmr_id`, `hpid`, `qualification`, `institution`, `year`, `verification_status`, `verified_at`, `verified_by`, `evidence_source`, `evidence_reference_private`, `next_review_at`.

### `doctor_clinics`
`id`, `provider_owner_id`, `name`, address fields, `latitude`, `longitude`, `timezone`, public phone/website, `source_type`, `updated_at`, `is_active`.

### `specialties` and `doctor_specialties`
Controlled taxonomy with many-to-many doctor mapping. AI can return only IDs from this taxonomy.

### `doctor_availability_rules`
Doctor/clinic, weekday, local start/end, timezone, consultation type, effective dates, active flag, exception rules.

### `doctor_slot_instances`
Doctor/clinic, `start_at`, `end_at` in UTC, `clinic_timezone`, status, source, `fetched_at`, `valid_until`. Use constraints to prevent overlapping bookable intervals.

### `appointments`
Patient, doctor, clinic, slot, consultation type, status, idempotency key, external provider/network reference, created/updated/decision timestamps. Store minimum patient data required.

### `verification_checks`, `notification_events`, `audit_logs`, `provider_sync_events`
Persist source and reviewer metadata, notification delivery status and safe operational events. Do not log credentials, private evidence or raw health concerns.

## 7. Live availability and booking consistency

### Medicare-managed slot lifecycle
1. Doctor saves a weekly schedule plus holiday/exception overrides.
2. Backend validates timezone, working hours and minimum booking window.
3. Generate slot instances only for configured future horizon.
4. Patient requests availability; API returns current slots with `fetchedAt` and timezone.
5. On booking, execute transaction: lock slot, verify `available`, insert appointment with idempotency key, transition slot to `pending`/`reserved`.
6. Doctor accepts/declines; state transition is authorized and audited.
7. Publish DB change via existing Realtime; fallback to polling.
8. UI re-fetches before booking confirmation. Client cache is never authoritative.

### UHI slot lifecycle
- Treat returned availability as provider-supplied offer with expiry when specified.
- Perform protocol-required selection and confirmation.
- Reconcile only from authenticated provider callbacks.
- Deduplicate callbacks by protocol message/transaction ID.
- Keep `pending` until provider confirmation; on timeout show pending/unknown and reconcile instead of fabricating success/failure.

## 8. API contract (adapt existing prefix/version)

- `GET /api/v1/doctors` — search published providers.
- `GET /api/v1/doctors/:id` — public profile.
- `GET /api/v1/doctors/:id/availability?date=&consultationType=` — available slots.
- `POST /api/v1/doctor-provider/apply` — onboarding application.
- `GET/PATCH /api/v1/doctor-provider/me` — own profile.
- `POST/PATCH /api/v1/doctor-provider/me/schedules` — schedule management.
- `POST /api/v1/appointments` — idempotent request.
- `GET /api/v1/appointments/me` — patient's bookings.
- `PATCH /api/v1/appointments/:id/decision` — assigned doctor decision.
- `POST /api/v1/appointments/:id/cancel` — authorized cancellation.
- `GET /api/v1/admin/doctor-verifications` and `POST /api/v1/admin/doctors/:id/verification-checks` — admin only.

Add UHI callback routes only after selecting exact protocol version and use its exact message contract; do not invent endpoints.

## 9. Response transparency

Search response should include `items`, source statuses, `coverage`, `retrievedAt`, and warnings. Every provider/slot item should disclose `sourceType`, external identifier where permissible, `sourceCheckedAt`, `profileUpdatedAt`, `availabilityFetchedAt`, `availabilityValidUntil`, clinic timezone and verification state.

## 10. Security

- Verify Supabase JWT for all private routes.
- Derive user identity from JWT, never client-supplied user ID.
- Separate patient/doctor/admin/verifier authorization.
- RLS on all private data; backend checks as second boundary.
- Doctors can only update their own profile/schedule and assigned appointments.
- Patients can only access their own appointments.
- Store credential numbers securely; keep uploaded evidence private.
- Audit every verification change and booking decision.
- Rate-limit search, booking and AI suggestion routes.
- Keep keys server-side and redact health details from logs.

## 11. Map behavior

Reuse the current map package and tile provider already used by Medicare. Plot only clinics with sourced/approved coordinates. If geocoding is needed, use a documented provider and obey its terms/rate limits. Map display does not establish live clinic hours or appointment availability. HFR can be considered for facility identity only after approved access.

## 12. Notifications and free-first limitations

Use existing Medicare hosting/database tier and in-app notifications. HPR/UHI sandbox may be no-cost under current program terms, but sandbox access is not production access. Production integration may require onboarding, security evaluation, certification and approved credentials. Do not add paid listing APIs, SMS, WhatsApp or paid mail provider to MVP. Free hosting/API quotas are not unlimited or guaranteed.

## 13. References

- NMC NMR: https://nmr.nmc.org.in/search-doctor
- ABDM guidelines (HPR APIs/sandbox/production access): https://abdm.gov.in/strapicms/uploads/HIP_HIU_Guidelines_f85df336ec.pdf
- ABDM sandbox: https://sandbox.abdm.gov.in/
- ABDM HFR: https://facility.abdm.gov.in/
- UHI public repo/specification: https://github.com/NHA-ABDM/UHI
