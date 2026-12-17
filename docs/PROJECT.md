# Medicare AI 2.0 — Project Guide

Last updated: 2026-12-14

This is the single project document. It covers the product scope, architecture, modules, data sources, emergency SMS flow, API reference, configuration, database migrations, run and test commands, security rules, current verification status, and known limitations.

- Web: `http://localhost:12000`
- API: `http://localhost:12001/api/v1`
- AI service: `http://localhost:8000` (internal only)
- Repository: `https://github.com/rushabhbramhade/Medicare-2.0`

## 1. Overview

Medicare AI is a patient healthcare web app. The signed-in journey is:

`Login / Sign Up → Dashboard → Emergency SOS, Hospital Intelligence, Medicine Intelligence, Doctor Intelligence, Medical Vault, iCare AI, Profile`

Admins also see an Admin workspace. There is no public landing page.

The app is an existing product with intelligence modules added on top. It is not a rewrite. Hospital, Vault, iCare, and Profile behavior is preserved.

## 2. Architecture

```text
Browser (Next.js 15, port 12000)
  ├─ same-origin /backend/* rewrite
  ▼
NestJS API (port 12001, /api/v1/*)
  ├─ Supabase Auth: verifies bearer token on protected routes
  ├─ Supabase service role: Storage and optional SQL tables
  ├─ Durable JSON store: apps/api/.data (active demo backend)
  ├─ Google Maps Platform: hospitals, geocoding, pharmacies
  ├─ Twilio Programmable SMS: emergency helper alerts
  └─ FastAPI AI service (port 8000, x-internal-token)
       ├─ Gemini: chat, symptom intake, vision
       └─ OpenRouter: Vault document analyzer
```

Key decisions:

- The browser calls same-origin `/backend/*`; `apps/web/next.config.ts` rewrites it to `http://localhost:12001/api/v1/*`.
- The API verifies the Supabase access token on every protected route. Identity comes from the token, never from request bodies.
- FastAPI is not public. The API calls it with `INTERNAL_SERVICE_TOKEN`.
- The API uses the Supabase service-role key server-side only. It enforces ownership explicitly; RLS is defense-in-depth.
- Intelligence modules use `JsonStoreService` under `apps/api/.data` because the current Supabase keys cannot run DDL. The JSON store is atomic, durable, and owner-scoped. SQL migrations mirror the same entities for production.
- The browser map uses OpenStreetMap tiles. No Google browser key is required.
- Next 15 uses async `cookies()`. Middleware excludes `backend` so proxied API calls do not pay for a Supabase `getUser`.

## 3. Modules

### Hospital Intelligence

Nearby hospital search, radius, Leaflet map, list/map selection, details panel, directions, and loading/empty/error states.

Provider order for general hospital search: Google Places (New) → Nominatim → Overpass. Results carry `source`, `fetchedAt`, and a disclaimer. Exact named healthcare searches are resolved first at 0 m. Emergency hospital lookup is Google-only.

**Use my location** asks the browser for GPS coordinates. If the browser blocks location, the page falls back to the saved profile city, labels the results with a warning, and keeps the manual location field available. If no city is saved, it asks for a manual location.

### Emergency Intelligence

Consent-gated helper profile, one-click SOS, automatic location collection, 24-hour helper link, Google Maps-only hospital lookup, verified ambulance directory, Twilio SMS, and honest notification status.

The patient saves a helper and confirms consent. On **Activate SOS**, the browser immediately requests location permission. GPS collection runs for up to 60 seconds with a visible countdown. The fallback chain is:

1. Fresh GPS fix.
2. Last-known fix under five minutes old.
3. Saved profile city, geocoded to a city centroid and clearly labelled approximate.
4. `UNAVAILABLE`, with the secure link still sent.

There is no manual location input. The API creates the event and secure link first, then enriches location, nearest hospital, and ambulance, and only then sends one Twilio SMS. The public helper page polls every five seconds without writing duplicate `EVENT_OPENED` audits. Cancelling the SOS revokes the helper link. Call 112 and Call helper remain available at all times.

### Medicine Intelligence

Live search across RxNav/RxNorm, openFDA drug labels, and DailyMed. Results carry source, region, retrieval time, source record URL, and a disclaimer. No medicine, price, or label text is invented.

Features: search, detail, comparison, official NPPA/CDSCO price links, pharmacy lookup, prescription upload to private storage, OCR candidate extraction with confidence, mandatory human review before creating My Medicines, My Medicines, reminders with manual taken/skipped acknowledgement, and delete cleanup.

NPPA is link-only. US reference data does not establish Indian approval, availability, or prescribing guidance. Interaction checking is disabled.

### Doctor Intelligence

Provider onboarding, source-labelled profiles, weekly schedules and date exceptions, generated availability, idempotent appointment requests, doctor/admin accept/decline, patient cancellation, and reviewer/admin verification decisions.

A profile is published only after an authorized reviewer records an official source, reference, and check date. The public label says what was checked and when, and does not claim clinical competence or ongoing good standing. HPR and UHI are credential-gated adapter boundaries. NMC NMR is manual reviewer entry, never scraping.

When `DOCTOR_DEMO_SEED` is not `false` and the doctor store is empty, the API seeds four clearly labelled demo doctors, clinics, and weekly schedules. Demo profiles cannot be verified and must not be presented as real providers. Set `DOCTOR_DEMO_SEED=false` and remove demo records for production.

The standalone patient My appointments page and navigation entry were removed at the user's request. Booking, doctor decisions, and patient cancellation APIs remain for compatibility.

### Medical Vault

Private report storage, consent-gated AI analysis, server-side text extraction, OCR when available, printed-range lab parsing, cautious findings, red-flag guidance, and saved analysis history.

Vault objects live at `{userId}/...` in the private `medical-records-private` bucket. Signed URLs expire in 60 seconds. Analysis JSON lives at `{userId}/{documentId}/...` in the private `medical-analyses-private` bucket. `GET .../analyses` merges the `document_analyses` table and storage by id. Deleting a document removes both. The analyses bucket has no authenticated policies; only the service role can read it.

Scanned images and scanned PDFs require the system `tesseract` binary plus `poppler-utils`. `scripts/install-ocr.sh` installs them. `scripts/start-all.sh` auto-installs them when missing. The analyzer status reports `ocrAvailable` honestly. Text PDFs and TXT files work without OCR.

### iCare AI

General health chat, attachments with explicit consent, server extraction, browser speech recognition with editable transcript, typed-input fallback, and symptom intake.

iCare chat history is in-memory only and clears on refresh. Chats and attachments are not persisted. Attachment consent is mandatory. Symptom intake returns rules-based follow-up questions, then asks Gemini for 3–5 next steps on the final turn, falling back to rules if the provider fails. The final summary and next steps are seeded into the chat so the patient can continue.

### Admin workspace

Verification queue, publish/suspend/archive, audited verification decisions, ambulance create/verify/disable, and audit log. Access is controlled by `ADMIN_EMAILS`/`DOCTOR_EMAILS` or an explicit role. All decisions are written to the audit log.

## 4. Data sources and real-data boundaries

Medicare AI only shows records returned by a connected source, or a record a provider or reviewer submitted. It does not fabricate nearby hospitals, ambulances, doctors, medicines, prices, or registry results.

### Medicine sources

| Source | Region | Use | Terms / record |
| --- | --- | --- | --- |
| RxNav / RxNorm (`rxnav.nlm.nih.gov`) | US | Normalized names, ingredients, dose form, strength | https://www.nlm.nih.gov/research/umls/rxnorm/ |
| openFDA drug labels (`api.fda.gov`) | US | Label sections, manufacturer, prescription status | https://open.fda.gov/apis/drug/label/ |
| DailyMed (`dailymed.nlm.nih.gov`) | US | Label detail and official label record | https://dailymed.nlm.nih.gov/ |
| NPPA Pharma Sahi Daam (`nppaipdms.gov.in`) | IN | Official price portal, link-only | https://www.nppa.gov.in/ |

Every result carries `source.id`, `source.name`, `source.region`, `source.retrievedAt`, `source.sourceUpdatedAt`, and a `sourceRecordUrl`. Search is cache-backed. If a source fails, the API returns the source status and an error class instead of a partial fabricated result. NPPA is never queried for a price; the app links to the official portal.

### Doctor sources

| Source | Region | Use | Boundary |
| --- | --- | --- | --- |
| Medicare provider directory | IN | Provider-submitted profiles, clinics, schedules | Live |
| ABDM Healthcare Professional Registry (HPR) | IN | Credential enrichment | Adapter only; needs issued credentials |
| ABDM Unified Health Interface (UHI) | IN | Discovery and booking network | Adapter only; needs participant onboarding |
| NMC National Medical Register (NMR) | IN | Manual reviewer check | Reviewer records source and reference; no scraping |

`sourceType`, `sourceRecordId`, `fetchedAt`, and `validUntil` are returned with profiles and availability.

### Emergency sources

- 112 is the national emergency number.
- 108 is a public emergency ambulance number in many states. Availability and response time vary; the app presents it as a dialer action, not a dispatch.
- Nearby hospitals come only from Google Places/Geocoding. If Google is not configured or rejects the key, the UI shows an honest unavailable state and a Google Maps link. It never falls back to OpenStreetMap, Nominatim, or Overpass for emergency.
- The ambulance directory is admin-maintained. There are no demo ambulances in the shipped seed.

## 5. Emergency SOS and Twilio SMS

Firebase and browser Web Push are no longer used for emergency notifications. Twilio Programmable SMS is the provider.

### Flow

1. The patient saves a helper and confirms consent on `/emergency`. Patient name, patient phone, and helper phone come from the saved profile.
2. The patient presses **Activate SOS** and confirms. The browser immediately requests location permission.
3. The browser collects a position for up to 60 seconds, retrying high- and low-accuracy requests. It falls back to a last-known fix under five minutes, then to the saved profile city.
4. The API creates the event and a time-limited helper link immediately. The link is generated before any SMS is sent.
5. The API enriches the event before sending SMS:
   - Reverse-geocodes the captured coordinates with Google Maps.
   - Looks up nearby hospitals with Google Places (New), bounded to five seconds.
   - Selects the nearest hospital and stores its name, verified address, phone, and Google Maps link.
   - Matches a verified ambulance contact when one is available.
6. Only after enrichment finishes or times out does the outbox enqueue exactly one SMS job.
7. One SMS is sent to the saved helper phone through Twilio. The message follows the fixed structure below and contains the real secure link.
8. Twilio status callbacks update the event from queued to sent, delivered, undelivered, or failed.
9. If the SMS fails or is reported undelivered, the patient can press **Retry SMS**. The failed send releases its daily reservation so the manual retry can reserve a new one. There are no automatic SMS retries, and a retry is blocked while Twilio has already accepted the current message.
10. The UI always keeps Call 112 and Call helper available.

### SMS structure

```text
MEDICARE AI — Emergency SOS

Emergency

MEDICARE AI SOS: {patientName} needs urgent help.

Patient: {patientName}

Call: {patientPhone}

Emergency location & hospital details:

{secureEmergencyLink}

Ambulance: 108

Please contact the patient immediately.
```

The patient name is shortened and stripped to safe characters. The phone is normalized to E.164. The link is the real HMAC-derived helper URL. The body is intentionally short (four lines, max three segments) because a six-segment body was carrier-filtered by the Indian network.

### Configuration

```env
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_PHONE_NUMBER=+1...
TWILIO_ENABLED=false
TWILIO_TEST_MODE=true
TWILIO_DRY_RUN=true
TWILIO_MAX_TEST_SMS_PER_DAY=3
TWILIO_MAX_SMS_PER_SOS=1
TWILIO_TEST_ALLOWED_RECIPIENTS=
TWILIO_MAX_SEGMENTS_PER_MESSAGE=3
TWILIO_MAX_SMS_PER_DAY=50
TWILIO_STATUS_CALLBACK_URL=https://your-api.example.com/api/v1/webhooks/twilio/message-status
EMERGENCY_LINK_BASE_URL=https://your-web.example.com
EMERGENCY_TOKEN_SECRET=
```

- `TWILIO_ENABLED=false` is the development default. Twilio is not called and the event reports `NOT_CONFIGURED`.
- `TWILIO_DRY_RUN=true` is the second safety gate. When Twilio is enabled but dry-run is on, the event reports `DRY_RUN` and no request is made.
- `TWILIO_TEST_MODE=true` requires the helper number to be in `TWILIO_TEST_ALLOWED_RECIPIENTS` and verified in Twilio before a real send.
- The daily cap is enforced with an atomic JSON-store reservation before the Twilio request. A failed Twilio hand-off or an undelivered/failed status callback releases that reservation so a manual retry is not blocked by its own failed attempt.
- `TWILIO_MAX_SMS_PER_SOS=1` and the event reservation prevent a duplicate send for the same SOS while a message is pending or accepted.
- `TWILIO_MAX_SEGMENTS_PER_MESSAGE=3` keeps the message short enough for Indian carriers.
- `EMERGENCY_TOKEN_SECRET` is optional. If blank, the API generates a secret and stores it in `DATA_DIR`. Set a stable value in production so tokens survive redeploys.
- `TWILIO_STATUS_CALLBACK_URL` must be the public URL of the API webhook. Twilio signature validation uses this exact URL.

### Enabling real SMS

1. Set `TWILIO_ENABLED=true`.
2. Set `TWILIO_DRY_RUN=false`.
3. Keep `TWILIO_TEST_MODE=true` and add your own verified number to `TWILIO_TEST_ALLOWED_RECIPIENTS`.
4. Activate one SOS and confirm the message and helper link.
5. For production, set `TWILIO_TEST_MODE=false`, set a production daily cap, and configure the status callback URL.

Twilio trial accounts can send only to verified destination numbers. A Twilio error is reported honestly and is not retried automatically.

### Safety and privacy

- One automatic SMS is attempted per SOS event. SOS Again creates a new event and a new link. A failed or undelivered message can be retried manually; the old provider message is never reused.
- No automatic retry after a failed send. The UI offers a manual Retry SMS action.
- Raw phone numbers are not written to logs. The UI shows a masked number.
- The helper link is HMAC-derived. Only the hash is stored in the event record.
- The helper link has a 24-hour lifetime by default. While the event is active, an expired link renews on access instead of showing "Link unavailable"; cancelling or closing the event revokes it. It shows limited event fields only.
- Provider acceptance is not delivery. The UI never claims that the helper received or read the message.
- Medicare AI is a communication aid, not a dispatch service.

### Automated tests

```bash
npm run test:sms
```

The test uses a mocked Twilio client. It never sends a real SMS. It covers the message body, dry-run, test allowlist, daily cap, and duplicate-SOS protection.

## 6. API reference

The browser calls same-origin `/backend/*`; `next.config.ts` rewrites that to the API's `/api/v1/*`. Direct API base: `http://localhost:12001/api/v1`.

All patient endpoints require a Supabase access token:

```http
Authorization: Bearer <supabase-access-token>
```

Identity always comes from the verified token, never from a request body. Cross-user reads and deletes return `404`.

### Health

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/health` | none | API liveness |
| GET | `/api/v1/health/readiness` | none | Dependency readiness |

### Profile

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| GET | `/api/v1/profile` | — | Profile from the database, falling back to `user_metadata` |
| PATCH | `/api/v1/profile` | `{ fullName?, phone?, city?, preferredLanguage?, avatarUrl? }` | Partial update |

### Hospital Intelligence

| Method | Path | Query | Notes |
| --- | --- | --- | --- |
| GET | `/api/v1/hospitals/search` | `location?`, `lat?`, `lng?`, `radius?` (metres, 200–20000), `limit?` (1–30) | Provider order: Google Places → Nominatim → Overpass; an unmatched place name returns `400`, not a provider error |
| GET | `/api/v1/hospitals/:placeId` | `lat?`, `lng?` | Details plus optional distance |

Results include `source`, `fetchedAt`, `disclaimer`, and normalised hospital fields. Hours and emergency capacity are not guaranteed.

### Medical Vault

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| GET | `/api/v1/vault/documents` | — | Owner-scoped list |
| POST | `/api/v1/vault/documents` | multipart `file`, optional `label` | 25 MB limit; PDF, JPG, PNG, WEBP, HEIC, TXT |
| GET | `/api/v1/vault/documents/:id/access` | query `download?` | 60-second signed URL |
| DELETE | `/api/v1/vault/documents/:id` | — | Deletes the file and its saved analyses |
| GET | `/api/v1/vault/documents/analyzer/status` | — | Provider, model, OCR availability |
| POST | `/api/v1/vault/documents/:id/analyze` | `{ consent: true, analysisMode?: "text" \| "auto" }` | Consent is mandatory; extracts text server-side and calls the AI service |
| GET | `/api/v1/vault/documents/:id/analyses` | — | Up to 10 saved analyses, newest first |

`GET .../analyses` returns `{ analyses, available, source }`. `available: false` means the history store could not be read; an empty array with `available: true` means no analyses were saved yet. The API reads the `document_analyses` table when present and the private `medical-analyses-private` bucket as a fallback, merging both by id.

### iCare AI

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| GET | `/api/v1/icare/status` | — | Provider and model status |
| POST | `/api/v1/icare/chat` | `{ message, language?: "en" \| "hi" \| "mr", history?: [{ role, content }] }` | Max 4000 characters, 24 history turns |
| POST | `/api/v1/icare/chat-with-attachments` | multipart `file`, `message`, `language?`, `history?` (JSON string), `consent=true` | Attachment consent is mandatory |
| POST | `/api/v1/icare/symptom-intake` | `{ message, language?, history?, askedQuestions?: string[] }` | Bounded follow-up questions and an editable summary |

iCare history is in-memory only; chats and attachments are not stored by Medicare AI.

### Internal AI service

The API calls FastAPI at `http://localhost:8000` with `x-internal-token: $INTERNAL_SERVICE_TOKEN`. These routes are not public.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/health` | Provider/model status |
| POST | `/chat` | Text chat |
| POST | `/icare/chat-with-attachments` | Attachment extraction plus chat |
| POST | `/icare/symptom-intake` | Symptom intake |
| GET | `/vault/analyzer/status` | Analyzer status |
| POST | `/vault/analyze` | Document analysis |
| POST | `/doctor/recommend-specialty` | Gemini-backed specialty suggestion; validated against the approved specialty list |
| POST | `/medicine/prescription/extract` | Multipart prescription extraction; returns candidates, confidence, and notes |

### Error shapes

NestJS validation returns `400` with `{ message, error, statusCode }`. Missing or invalid tokens return `401`; ownership failures return `404`; provider failures return `502`/`503` with a safe message. AI safety blocks return `422`.

### Emergency Intelligence

| Method | Path | Body / query | Notes |
| --- | --- | --- | --- |
| GET | `/api/v1/emergency/profile` | — | Owner-scoped helper profile |
| PUT | `/api/v1/emergency/profile` | `{ helperName, helperPhone, relationship?, patientPhone?, consentConfirmed: true }` | Consent is mandatory |
| POST | `/api/v1/emergency/geocode` | `{ query }` | Owner only. Geocodes the saved profile city for the automatic approximate-location fallback after the 60-second GPS window |
| POST | `/api/v1/emergency/events` | `{ location?: { latitude, longitude, accuracyMeters?, capturedAt?, source?, formattedAddress? }, locationUnavailable?: true }` + `Idempotency-Key` header | Creates the event and secure link, then enriches location/hospital/ambulance and sends one SMS. Repeat key within 2 minutes returns the same event |
| POST | `/api/v1/emergency/events/:id/retry-sms` | — | Owner only. Manual retry after a failed/disabled/dry-run SMS; no automatic retries |
| GET | `/api/v1/emergency/events/:id` | — | Owner only |
| POST | `/api/v1/emergency/events/:id/cancel` | `{ reason? }` | Owner only |
| GET | `/api/v1/emergency/events/:id/hospitals` | — | Google Places only. Returns `available: false` with a safe message when Google is not configured/rejects the key; never falls back to OSM |
| GET | `/api/v1/emergency/ambulances` | `city?`, `eventId?` | Verified, active directory entries only |
| GET | `/api/v1/emergency/incidents/:id` | — | Authenticated helper incident view. Allowed for the owner, an admin, or a helper whose account phone matches the event helper phone |
| GET | `/api/v1/emergency/sms-status` | — | Twilio readiness without credentials |
| GET | `/api/v1/emergency/share/:token` | — | Public helper view; token is time-limited and shows limited fields only. Add `?refresh=1` for polling without writing another `EVENT_OPENED` audit |
| POST | `/api/v1/webhooks/twilio/message-status` | Twilio form payload | Public Twilio delivery callback. Validates `X-Twilio-Signature` against `TWILIO_STATUS_CALLBACK_URL` |

Send `{ reactivate: true }` with a fresh `Idempotency-Key` to close the recent event and create a new SOS event. The SOS response includes `helperUrl` and a `shareToken`; only a hash of the token is stored. One Twilio SMS is attempted to the saved helper phone with a short `/e/<token>` link when `TWILIO_DRY_RUN=false`; dry-run records `DRY_RUN` without calling Twilio. When GPS is unavailable after a 60-second collection window, the browser calls `/emergency/geocode` with the saved profile city and uses that city centroid as an approximate location. `PROVIDER_ACCEPTED` means Twilio accepted the request, not that the helper received or read it. `DELIVERED` means Twilio's carrier callback reported delivery. Medicare AI never claims that help was dispatched.

### Medicine Intelligence

| Method | Path | Body / query | Notes |
| --- | --- | --- | --- |
| GET | `/api/v1/medicine-intelligence/search` | `q`, `form?`, `region?`, `limit?` (1–50) | Live RxNorm/openFDA/DailyMed results with per-source status |
| GET | `/api/v1/medicine-intelligence/medicines` | `q?`, `form?`, `limit?` (1–50) | Same live search (compatibility alias) |
| GET | `/api/v1/medicine-intelligence/medicines/:source/:recordId` | — | Source-specific detail with provenance |
| GET | `/api/v1/medicine-intelligence/medicines/:id` | — | Detail by encoded id, e.g. `rxnorm:197804` |
| GET | `/api/v1/medicine-intelligence/sources/status` | — | Per-source configured/available state |
| POST | `/api/v1/medicine-intelligence/compare` | `{ ids: string[] }` (2–3) | Factual comparison only |
| GET | `/api/v1/medicine-intelligence/prices/india` | — | Official NPPA/CDSCO links; no live prices |
| GET | `/api/v1/medicine-intelligence/prices/reference` | — | Alias for the official link list |
| GET | `/api/v1/medicine-intelligence/pharmacies` | `lat`, `lng`, `radius?` | Nearby pharmacy lookup with honest fallback message |
| POST | `/api/v1/medicine-intelligence/prescriptions` | multipart `file` | Private storage; PDF/JPG/PNG/WEBP/HEIC/TXT; 25 MB |
| GET | `/api/v1/medicine-intelligence/prescriptions` | — | Owner-scoped list |
| GET | `/api/v1/medicine-intelligence/prescriptions/:id` | — | Owner only |
| POST | `/api/v1/medicine-intelligence/prescriptions/:id/process` | — | Calls the internal AI extractor; returns candidates and confidence |
| POST | `/api/v1/medicine-intelligence/prescriptions/:id/confirm` | `{ medicines: [{ name, strength?, form?, instructions?, reviewed: true }] }` | Every saved item must be explicitly reviewed; otherwise `400` |
| DELETE | `/api/v1/medicine-intelligence/prescriptions/:id` | — | Deletes the record and private file |
| GET | `/api/v1/medicine-intelligence/my-medicines` | — | Owner-scoped |
| POST | `/api/v1/medicine-intelligence/my-medicines` | `{ name, genericName?, strength?, form?, instructions?, startDate?, endDate?, medicineId? }` | User-confirmed record |
| PATCH | `/api/v1/medicine-intelligence/my-medicines/:id` | partial fields, `status?` | Owner only |
| DELETE | `/api/v1/medicine-intelligence/my-medicines/:id` | — | Cascades reminders |
| GET | `/api/v1/medicine-intelligence/reminders` | — | Owner-scoped |
| POST | `/api/v1/medicine-intelligence/reminders` | `{ userMedicineId, times: ["HH:mm"], frequency, startDate, endDate?, timezone? }` | No background push is claimed |
| PATCH | `/api/v1/medicine-intelligence/reminders/:id` | partial fields | Owner only |
| DELETE | `/api/v1/medicine-intelligence/reminders/:id` | — | Owner only |
| POST | `/api/v1/medicine-intelligence/reminders/:id/status` | `{ status: "taken" \| "skipped" }` | Manual acknowledgement |

### Doctor Intelligence and appointments

| Method | Path | Body / query | Notes |
| --- | --- | --- | --- |
| GET | `/api/v1/doctor-intelligence/specialties` | — | Approved specialty list used by the AI suggestion |
| GET | `/api/v1/doctor-intelligence/doctors` | `q?`, `specialty?`, `city?`, `limit?` | Published profiles only |
| GET | `/api/v1/doctor-intelligence/doctors/:id` | — | Profile, clinics, next 21 days of availability |
| GET | `/api/v1/doctor-intelligence/doctors/:id/availability` | — | Slots only |
| GET | `/api/v1/doctor-intelligence/doctors/:id/locations` | — | Clinic locations only |
| POST | `/api/v1/doctor-intelligence/recommend-specialty` | `{ concern, language? }` | Informational specialty suggestion; emergency concerns return `emergency: true` and no specialty |
| GET | `/api/v1/doctor-intelligence/sources/status` | — | Medicare provider, HPR, UHI, and NMR source states |
| GET | `/api/v1/doctor-intelligence/doctor-provider/me` | — | Signed-in provider's profile, schedules, and source status |
| POST | `/api/v1/doctor-intelligence/doctor-provider/apply` | Doctor profile fields | Creates a pending provider profile; never auto-publishes |
| PATCH | `/api/v1/doctor-intelligence/doctor-provider/me` | Doctor profile fields | Updates the signed-in provider's profile |
| GET/POST | `/api/v1/doctor-intelligence/doctor-provider/me/schedules` | schedule rule | Weekly availability rules in the clinic timezone |
| PATCH/DELETE | `/api/v1/doctor-intelligence/doctor-provider/me/schedules/:id` | partial rule | Owner only |
| POST/DELETE | `/api/v1/doctor-intelligence/doctor-provider/me/exceptions` | `{ clinicId, date, type, startTime?, endTime?, reason? }` | Closed or custom-hours exceptions |
| GET | `/api/v1/doctor-intelligence/doctor/appointments` | — | Doctor console; admins see all appointments |
| GET | `/api/v1/appointments/me` | — | Patient's own requests |
| POST | `/api/v1/appointments` | `{ doctorId, clinicId, availabilityId, consultationType, patientNote? }` + `Idempotency-Key` header | Creates a pending request; a doctor cannot be double-booked at overlapping times across in-person and video slots; replay with the same key returns the same booking |
| GET | `/api/v1/appointments/:id` | — | Patient, assigned doctor, or admin |
| PATCH | `/api/v1/appointments/:id/decision` | `{ decision: "confirmed" \| "declined", reason? }` | Doctor or admin only |
| PATCH | `/api/v1/appointments/:id/cancel` | `{ reason? }` | Patient, assigned doctor, or admin |

### Admin

Admin routes require an email in `ADMIN_EMAILS` (or an explicit admin role). All decisions are written to the audit log.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/v1/admin/verification-queue` | Pending doctor profiles |
| GET | `/api/v1/admin/doctors` | All profiles, including unpublished |
| POST | `/api/v1/admin/doctors/:id/verification` | `{ status, method?, sourceName?, sourceReference?, checkedAt?, nextReviewAt?, notes?, publish? }`; a verified status requires an official source name and reference |
| PATCH | `/api/v1/admin/doctors/:id/status` | `{ profileStatus: "published" \| "pending_verification" \| "suspended" \| "archived" }` |
| POST | `/api/v1/admin/doctors/:id/availability` | Adds availability slots |
| GET | `/api/v1/admin/ambulances` | All directory entries |
| POST | `/api/v1/admin/ambulances` | Creates an `UNVERIFIED` entry |
| PATCH | `/api/v1/admin/ambulances/:id` | Partial update |
| POST | `/api/v1/admin/ambulances/:id/verify` | `{ verificationStatus, sourceUrl?, notes? }` |
| DELETE | `/api/v1/admin/ambulances/:id` | Disables the entry |
| GET | `/api/v1/admin/audit-logs` | Recent audit entries |

## 7. Environment and configuration

Copy each app's `.env.example` and fill the values. Never commit real secrets. The root `.env.example` is a combined reference.

| File | Purpose |
| --- | --- |
| `apps/api/.env` | Supabase service role, Google Maps, Twilio, AI service URL, internal token, mail, emergency settings |
| `apps/ai-service/.env` | Gemini, OpenRouter, internal token, OCR/vault limits |
| `apps/web/.env.local` | Public Supabase URL/key, API proxy target, OSM map tiles |

### API service

```env
PORT=12001
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_STORAGE_BUCKET=medical-records-private
GOOGLE_MAPS_SERVER_API_KEY=
GOOGLE_MAPS_REGION=IN
GOOGLE_MAPS_LANGUAGE=en
GOOGLE_MAPS_REFERER=http://localhost:3000/
AI_SERVICE_URL=http://localhost:8000
INTERNAL_SERVICE_TOKEN=
VAULT_MAX_BYTES=26214400
CORS_ORIGINS=http://localhost:12000,http://localhost:3000
ADMIN_EMAILS=
DOCTOR_EMAILS=
DOCTOR_DEMO_SEED=true
APP_BASE_URL=http://localhost:12000
DATA_DIR=
MAIL_HOST=
MAIL_PORT=587
MAIL_SECURE=false
MAIL_USER=
MAIL_PASSWORD=
MAIL_FROM=
MAIL_FROM_NAME=Medicare AI
```

Emergency and Twilio settings are listed in section 5. `ADMIN_EMAILS` grants the demo account admin access; remove or replace it before production.

### AI service

```env
GEMINI_API_KEY=
GEMINI_CHAT_MODEL=gemini-flash-lite-latest
GEMINI_LIGHT_MODEL=gemini-flash-latest
AI_PROVIDER=gemini
INTERNAL_SERVICE_TOKEN=
REQUEST_TIMEOUT_SECONDS=45
MAX_MESSAGE_LENGTH=4000
OPENROUTER_API_KEY=
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
OPENROUTER_DECISIONS_URL=https://openrouter.ai/api/alpha/decisions
OPENROUTER_MODEL=perplexity/pplx-decider-v1.3:free
OPENROUTER_TIMEOUT_SECONDS=45
OPENROUTER_MAX_OUTPUT_TOKENS=1600
VAULT_MAX_PAGES=10
VAULT_MAX_CHARS=24000
TESSERACT_LANG=eng
TESSERACT_TIMEOUT_SECONDS=60
VISION_MODEL=gemini-flash-lite-latest
```

The Gemini client retries 429/5xx/timeouts, rejects malformed JSON as `provider_error`, and falls back across configured models. The OpenRouter key is used by the Vault document analyzer. `VISION_MODEL` defaults to the Gemini chat model.

### Web app

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
NEXT_PUBLIC_API_BASE=/backend
API_PROXY_TARGET=http://localhost:12001
NEXT_PUBLIC_MAP_TILE_URL=https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png
NEXT_PUBLIC_MAP_ATTRIBUTION=OpenStreetMap contributors
```

Never put the Supabase service-role key, Gemini key, Twilio auth token, Google server key, or internal service token in `apps/web` or client code.

## 8. Database and migrations

Apply the SQL files in `supabase/migrations/` in order in the Supabase SQL editor:

1. `0001_init.sql` — profiles, `medical_documents`, and the private `medical-records-private` bucket.
2. `0002_enhancements.sql` — consented `document_analyses` history and the private `medical-analyses-private` bucket.
3. `0003_intelligence_modules.sql` — emergency, medicine, doctor, appointment, and audit tables.
4. `0004_source_provenance.sql` — source provenance, provider schedules, verification scope, and medicine source metadata.
5. `0005_emergency_smsalert.sql` — legacy emergency notification schema. Kept for existing events.
6. `0006_twilio_sms.sql` — Twilio Programmable SMS attempts, daily budget, and removal of the retired push schema.

The intelligence modules currently use the durable JSON store at `apps/api/.data` so the app works without DDL access. The JSON store is owner-scoped and atomic; `0003` is the production schema for the same entities. The existing profile and vault fallbacks remain in place until `0001`/`0002` are applied.

If `0002_enhancements.sql` is not applied, the API still works: consented analyses are stored as JSON in the private `medical-analyses-private` bucket, and the Vault History view reads them back. Deleting a document removes the file and its saved analyses. The database table is the preferred store once the migration is applied.

Only the API uses the Supabase service-role key. Never expose it to the browser.

## 9. Run, test, and verify

```bash
npm install
bash scripts/install-ocr.sh
cd apps/ai-service && uv venv .venv && uv pip install -r requirements.txt && cd ../..
npm run build
bash scripts/start-all.sh
bash scripts/check-health.sh
```

`scripts/start-all.sh` starts the AI service on `8000`, the API on `12001`, and the web app on `12000`. Logs and PIDs are in `.run/`. Use `bash scripts/stop-all.sh` to stop the stack.

The root `package.json` uses npm `overrides` for patched `postcss`, `glob`, and `minimatch` versions. `npm install` applies them; `npm audit` should report zero vulnerabilities.

Tests:

```bash
cd apps/ai-service && .venv/bin/python -m pytest -q
SMOKE_TOKEN="<supabase-access-token>" bash scripts/smoke-test.sh
SMOKE_TOKEN="<supabase-access-token>" bash scripts/test-intelligence.sh
npm --workspace apps/web run typecheck
npm --workspace apps/api run build
npm --workspace apps/web run build
npm run test:sms
```

The AI service is an internal FastAPI app. Its health route reports whether a Gemini key is configured. It tries `GEMINI_CHAT_MODEL`, then `GEMINI_LIGHT_MODEL`, then other Gemini flash models, retrying transient 429/503 responses.

## 10. Security and privacy

- The API uses the Supabase service-role key server-side only and enforces ownership explicitly.
- Cross-user reads and deletes return `404`.
- Vault and analysis buckets are private. Public object requests return HTTP `400`.
- Raw phone numbers are not written to logs. The UI shows a masked number.
- Emergency helper tokens are HMAC-derived; only the hash and expiry are stored. Active events renew an expired link on access; closed or cancelled events do not.
- The helper page is public but limited to the event fields needed by the helper.
- Server-only secrets must never appear in web source, the production bundle, or `.env.example`.
- `.env` files are git-ignored; only `.env.example` templates are tracked.
- `apps/api/.data` must stay git-ignored. It contains user profiles, events, medicines, appointments, and outbox messages.
- Clinical review of red-flag rules and wording is required before production.
- Demo accounts and demo doctor fixtures must be removed before production.

## 11. Current verification status

Verified on 2026-12-14:

| Check | Result |
| --- | --- |
| TypeScript / API build | Pass |
| Production build | Pass (Next 15 + Nest) |
| Dependency audit | `npm audit` reports 0 vulnerabilities after the root `postcss`, `glob`, and `minimatch` overrides |
| AI unit tests | 41 passed |
| API smoke | 7/7 passed |
| Intelligence API checks | 8/8 passed |
| New-module API smoke | 30/30 passed |
| Health | AI ok, API ok, web 200 |
| OCR end-to-end | `201 completed`, image OCR, confidence 95.7 |
| Hospital exact match | Asian Heart Institute first at 0 m |
| Emergency SOS | Event created, hospital resolved, helper link generated, Twilio SMS delivered |
| Browser QA | Dashboard, Emergency SOS/helper, Medicines, Doctors, Doctor workspace, Admin, Hospitals, Vault, iCare, Profile |

The emergency flow was verified with browser geolocation blocked: one Activate SOS click retried GPS for up to 60 seconds, then automatically geocoded the saved profile city (`Mumbai`) as an approximate location, enriched the event to JJ Hospital Mumbai and the verified 108 ambulance, generated the secure `/e/<token>` link, and sent one live Twilio SMS that Twilio reported `delivered`. A six-segment SMS was carrier-filtered with Twilio error 30044, so the body was shortened to four lines/two segments and the segment cap was lowered to three.

## 12. Known limitations

- `0002_enhancements.sql` is not applied to the current Supabase project because the available keys do not allow DDL. Consented analyses use the private `medical-analyses-private` bucket and the History view works. Applying the migration switches new writes to `document_analyses`; reads merge both.
- `0003_intelligence_modules.sql` is not applied. The JSON store is the active backend. Applying the schema does not automatically switch the API to SQL yet.
- Clinical review of red-flag rules and wording is still required before production.
- The Google server key works for Places when `GOOGLE_MAPS_REFERER` matches the key restrictions. If Google rejects it, the UI shows an honest unavailable state and OSM remains the fallback for general hospital search. Emergency never falls back to OSM.
- ABDM HPR and UHI adapters report `not_configured` until credentials and participant onboarding are issued. NMC NMR verification is manual reviewer entry, not automated scraping.
- Medicine reference data is US-centric (RxNorm/openFDA/DailyMed). Indian approval, availability, and pricing must be confirmed with CDSCO/NPPA and a licensed pharmacy.
- Voice dictation depends on the browser Web Speech API. Unsupported browsers use the typed-input fallback.
- iCare attachment upload was verified through the API; the native file-picker interaction is a manual browser check.
- Keyboard semantics and responsive Tailwind breakpoints are in place, but an automated mobile-viewport/screen-reader audit was not run (Playwright is not installed in this environment).
- iCare chat history is in-memory only by design; chats and attachments are not persisted.
- Analysis history is capped at 10 items; storage-backed analysis JSON is limited to 1 MB per object.
- Email is not configured; booking and verification messages are written to the demo outbox.
- Twilio trial accounts can send only to verified destination numbers.
- Demo accounts (`demo@medicare.ai`, `demo2@medicare.ai`) must be removed before production.
- Doctor demo fixtures are labelled `demo` and cannot be verified. Set `DOCTOR_DEMO_SEED=false` and remove them for production.
- The patient My appointments page and navigation entry were removed. Appointment APIs remain for compatibility.

## 13. Repository map

```text
apps/web                 Next.js 15 App Router, React 19, Tailwind v4, Leaflet
apps/api                 NestJS 11 gateway and intelligence modules
apps/ai-service          FastAPI + Gemini + OpenRouter (internal)
supabase/migrations      SQL schema, RLS, buckets, and module tables
scripts                  start-all, stop-all, check-health, smoke-test, test-intelligence
docs/PROJECT.md          This document
AGENTS.md                Persistent repository notes for future agent sessions
```

Key API files: `apps/api/src/{emergency,medicine,doctor,vault,icare,hospitals,profile,admin}/*`.
Key AI files: `apps/ai-service/app/{main,config,gemini_client,openrouter_client,extraction,lab_parser,vault_analysis,symptom_intake}.py`.
Key web files: `apps/web/src/app/(app)/*`, `apps/web/src/components/*`, `apps/web/src/lib/*`.

## 14. Demo accounts (dev only)

- `demo@medicare.ai` / `Medicare@123` — local admin via `ADMIN_EMAILS`.
- `demo2@medicare.ai` / `Medicare@123` — email-confirmed patient.

Remove both before production.
