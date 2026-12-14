# Doctor Intelligence — Real-Data Phase 0 Audit

> Historical audit of the pre-fix implementation. Current behavior is summarized in `docs/completion-report.md`.

Date: 2026-12-13

## Existing implementation

- Pages: `/doctors`, `/doctors/[id]`, `/doctors/compare`, `/doctor/workspace`, `/admin`. The patient `/appointments` page and navigation entry were removed; appointment APIs remain for compatibility.
- API: `apps/api/src/doctor/doctor.controller.ts`, `doctor-admin.controller.ts`, `appointments.controller.ts`.
- Store: `doctor-directory`, `appointments`, `doctor-extra-slots`, `doctor-notifications` in `apps/api/.data`.
- Existing routes: search, profile, availability, locations, specialty suggestion, profile submission, doctor appointments, admin verification/status/availability, appointment create/list/get/decision/cancel.
- Existing schema: `0003_intelligence_modules.sql` has `doctors`, `doctor_clinics`, `doctor_availability`, `doctor_verifications`, `appointments`, `audit_logs`.

## Problems found

- Public search loads eight fictitious demo doctors and nine demo clinics from `doctor.seed.ts`; all are marked `published`. This violates the real-data requirement.
- `directory()` seeds demo records whenever the store is empty, so deleting data re-creates demo profiles.
- Provider onboarding only accepts pre-existing demo clinic IDs. A real provider cannot add a clinic.
- Availability is generated from a global demo timetable (`AVAILABILITY_DAYS`, `SLOT_TIMES`), not provider-managed schedules or timezone rules.
- No schedule exception/holiday model and no slot `fetchedAt`/`validUntil` metadata.
- Registration number is stored only as a masked suffix; there is no private evidence or reviewer source record.
- Verification statuses are generic (`verified`/`unverified`) and do not state whether the check was manual NMR or HPR.
- No HPR/UHI adapter boundary or source-status endpoint.
- Booking has no idempotency key. The JSON store serializes updates per process, but there is no persisted slot reservation record or SQL idempotency constraint.
- UI copy explicitly describes demo profiles and demo availability.

## Source-access findings

| Source | Current access | Decision |
|---|---|---|
| Medicare provider records | Available in app | Build as MVP source. |
| NMC NMR portal | Public web portal; no documented general search API confirmed | Manual admin verification only. Never scrape. |
| ABDM HPR | No issued client credentials in this environment | Adapter boundary + `not_configured` status. |
| ABDM HFR | No issued credentials | Not implemented; facility data comes from provider-supplied clinics. |
| ABDM UHI | No participant/gateway credentials or live provider network | Adapter boundary + `not_configured`; no invented callbacks. |
| Gemini specialty helper | Existing AI service available | Keep as optional suggestion, validate against controlled taxonomy. |

## Smallest safe changes

1. Add a production flag for demo data; default false and filter demo records from public routes.
2. Extend provider onboarding with clinics, registration evidence metadata and consent.
3. Add provider-managed weekly schedule rules and date exceptions; generate slots from them.
4. Add idempotent booking and source/freshness metadata.
5. Add manual NMR verification metadata and HPR/UHI adapter statuses.
6. Add a provider portal and honest empty/source-status UI.
7. Add migration `0004_real_data_sources.sql` for production SQL constraints.
