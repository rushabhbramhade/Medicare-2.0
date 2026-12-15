<div align="center">

<!-- Brand mark: drop the logo at docs/assets/logo.png and uncomment the line below. -->
<!-- <img src="docs/assets/logo.png" alt="Medicare AI logo" width="96" /> -->

# Medicare AI 2.0

**Emergency-ready, intelligence-driven healthcare for patients — SOS, hospitals, doctors, medicines, and your medical records in one private workspace.**

[![Next.js](https://img.shields.io/badge/Next.js-15-black)](https://nextjs.org/)
[![NestJS](https://img.shields.io/badge/NestJS-11-e0234e)](https://nestjs.com/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python-009688)](https://fastapi.tiangolo.com/)
[![Supabase](https://img.shields.io/badge/Supabase-Auth%20%2B%20Storage-3ecf8e)](https://supabase.com/)
[![Twilio](https://img.shields.io/badge/Twilio-Programmable%20SMS-f22f46)](https://www.twilio.com/sms)
[![Gemini](https://img.shields.io/badge/AI-Gemini%20%2B%20OpenRouter-4285f4)](https://ai.google.dev/)

[Project guide](docs/PROJECT.md) · [Report an issue](https://github.com/rushabhbramhade/Medicare-2.0/issues) · [Repository](https://github.com/rushabhbramhade/Medicare-2.0)

</div>

---

## Table of contents

1. [Project overview](#project-overview)
2. [Key features](#key-features)
3. [Screenshots](#screenshots)
4. [Technology stack](#technology-stack)
5. [System architecture](#system-architecture)
6. [Feature workflows](#feature-workflows)
7. [Emergency SOS](#emergency-sos)
8. [Installation](#installation)
9. [Environment variables](#environment-variables)
10. [API documentation](#api-documentation)
11. [Database](#database)
12. [Security](#security)
13. [Testing](#testing)
14. [Deployment](#deployment)
15. [Limitations](#limitations)
16. [Contributing](#contributing)
17. [License](#license)

---

## Project overview

**Medicare AI** is a patient-facing healthcare web application. A signed-in patient lands on a dashboard and from there can raise an emergency SOS, find nearby hospitals, look up doctors, research medicines, upload medical reports for AI-assisted reading, and ask an AI health assistant — all in one place, with every result labelled with the source it came from.

The app exists because the parts of an emergency or a diagnosis are usually scattered: a hospital search here, a prescription PDF there, a phone number written on a slip of paper. Medicare AI pulls those into a single signed-in workspace and, most importantly, makes **Emergency SOS** a one-click action that shares a live, time-limited link with a trusted helper over SMS.

The product is deliberately conservative about what it claims:

- Every clinical or provider result carries its **source and retrieval time**, or it is not shown at all.
- No hospitals, ambulances, doctors, medicines, prices, or registry entries are fabricated.
- Notification status is reported honestly — provider acceptance is never described as delivery, and Medicare AI never claims to dispatch an ambulance.
- AI output is an aid, not a diagnosis, and every AI-derived medicine entry requires explicit human confirmation.

There is **no public landing page**. Unauthenticated visitors go to Login / Sign Up; the helper page (`/emergency/helper/<token>`) is the only public route, because a helper may not have an account.

**Signed-in journey**

```text
Login / Sign Up → Dashboard → Emergency SOS · Hospital Intelligence · Medicine Intelligence
                              · Doctor Intelligence · Medical Vault · iCare AI · Profile
Admin users additionally see the Admin workspace.
```

> Full project guide — modules, data sources, SMS configuration, migrations, verification status: [`docs/PROJECT.md`](docs/PROJECT.md).

---

## Key features

| Module | What it does | Honest boundary |
| --- | --- | --- |
| **Emergency SOS** | One click collects GPS, creates an event, finds the nearest hospital, matches a verified ambulance, and sends **one** Twilio SMS with a secure helper link. | Communication aid, not a dispatch service. Never claims an ambulance was sent. |
| **Hospital Intelligence** | Nearby hospital search by location/radius with a Leaflet map, list/map sync, details, directions, and loading/empty/error states. | Google Places → Nominatim → Overpass for general search. Exact named healthcare searches resolve first at 0 m. |
| **Doctor Intelligence** | Provider search, AI specialty suggestion, source-labelled profiles, weekly schedules with exceptions, slot generation, and idempotent appointment requests. | A profile is published only after a reviewer records an official source, reference, and check date. Demo profiles are labelled `demo` and cannot be verified. |
| **Medicine Intelligence** | Live medicine search (RxNav/RxNorm, openFDA, DailyMed), detail, compare, NPPA price links, pharmacy lookup, prescription upload + OCR candidate extraction, My Medicines, and reminders. | No demo catalogue, no invented prices or label text. Extracted medicines are never saved until the patient confirms each one. Interaction checking is disabled. |
| **Medical Vault** | Private report storage with consent-gated AI analysis, server-side text extraction, OCR for scans, lab-range parsing, cautious findings, and saved analysis history. | Objects live in private Supabase buckets with 60-second signed URLs. Red-flag wording still needs clinical review before production. |
| **iCare AI** | Health chat, consented attachments, voice dictation with editable transcript, and a symptom intake flow that ends with 3–5 AI next steps. | Chat history is in-memory only and clears on refresh. Attachments require explicit consent. |
| **Profile** | Patient details, saved emergency helper, and account settings. | Profile data falls back to Supabase `user_metadata` until migrations are applied. |
| **Admin workspace** | Doctor verification queue, publish/suspend/archive, ambulance create/verify/disable, provider status, and an audit log. | Access is email- or role-gated (`ADMIN_EMAILS`, `DOCTOR_EMAILS`). Every decision is audited. |

---

## Screenshots

| Screen | Route | File to add | What to show |
| --- | --- | --- | --- |
| Dashboard | `/dashboard` | `docs/screenshots/dashboard.png` | Module cards, greeting, SOS entry point |
| Emergency SOS | `/emergency` | `docs/screenshots/emergency-sos.png` | Helper profile + consent + Activate SOS confirmation |
| SOS in progress | `/emergency` | `docs/screenshots/emergency-progress.png` | GPS countdown, hospital, ambulance, SMS status |
| Helper page | `/emergency/helper/<token>` | `docs/screenshots/emergency-helper.png` | Public, time-limited view a helper receives |
| Hospital Intelligence | `/hospitals` | `docs/screenshots/hospitals.png` | Map + result list + details panel |
| Medicine Intelligence | `/medicines` | `docs/screenshots/medicines.png` | Source-labelled results and filters |
| Medicine detail | `/medicines/[id]` | `docs/screenshots/medicine-detail.png` | Label sections, price links, pharmacy lookup |
| Doctor Intelligence | `/doctors` | `docs/screenshots/doctors.png` | Search, AI specialty suggestion, profile card |
| Medical Vault | `/vault` | `docs/screenshots/vault.png` | Document list, analyzer status, analysis history |
| iCare AI | `/icare` | `docs/screenshots/icare.png` | Chat with symptom intake and next steps |
| Admin workspace | `/admin` | `docs/screenshots/admin.png` | Verification queue and audit log |
| Mobile responsive | any | `docs/screenshots/mobile.png` | Dashboard and SOS at ~390px width |

<img width="1710" height="1022" alt="Screenshot 2026-12-15 at 9 34 40 AM" src="https://github.com/user-attachments/assets/3d7d029c-6830-46a1-807a-0e5aeb296ee2" />
<img width="1710" height="1023" alt="Screenshot 2026-12-15 at 9 36 37 AM" src="https://github.com/user-attachments/assets/97afeaf0-fd91-4ac3-a6df-9180c160bce6" />
<img width="1710" height="1023" alt="Screenshot 2026-12-15 at 9 37 02 AM" src="https://github.com/user-attachments/assets/a560b9d6-a0a5-4ab4-93d4-cd4332368838" />
<img width="1710" height="1023" alt="Screenshot 2026-12-15 at 9 37 41 AM" src="https://github.com/user-attachments/assets/1b6e4154-afdf-47d7-8f5d-a994d949c89d" />
<img width="1710" height="1022" alt="Screenshot 2026-12-15 at 9 38 02 AM" src="https://github.com/user-attachments/assets/c31107bc-fab8-47ce-8c5d-179d0824990a" />
<img width="1710" height="1024" alt="Screenshot 2026-12-15 at 9 38 16 AM" src="https://github.com/user-attachments/assets/9a86af9c-8abc-4889-9d9a-0de0ee72ebd6" />
<img width="1710" height="1022" alt="Screenshot 2026-12-15 at 9 42 06 AM" src="https://github.com/user-attachments/assets/21df944d-e342-4dd5-929c-21e08646309c" />




---

## Technology stack

| Layer | Technology | Version / notes |
| --- | --- | --- |
| Web | Next.js (App Router), React, Tailwind CSS v4, Leaflet | Next 15.1, React 19, Tailwind 4, `react-leaflet` 5, port `12000` |
| API gateway | NestJS, TypeScript, `class-validator` | Nest 11, port `12001`, prefix `/api/v1` |
| AI service | FastAPI, Python, Google Gemini, OpenRouter | Internal only on port `8000`, guarded by `x-internal-token` |
| Database | **PostgreSQL via Supabase** | Schema, RLS, and storage policies in `supabase/migrations/` |
| Active demo persistence | Durable JSON store (`JsonStoreService`) | `apps/api/.data`, atomic temp-write, owner-scoped keys |
| Auth | Supabase Auth (email + password, email confirmation ON) | JWT verified by the API on every protected route |
| Storage | Supabase Storage (private buckets) | `medical-records-private`, `medical-analyses-private` |
| Maps / places | Google Maps Platform (Places New, Geocoding), Nominatim, Overpass, OSM tiles | Browser map uses OSM tiles; no Google browser key needed |
| SMS | Twilio Programmable SMS | One SMS per SOS event, daily cap, dry-run and test-mode gates |
| Email | SMTP, or a durable local outbox | `EmailService`; responses expose `emailStatus` |
| OCR | `tesseract` + `poppler-utils` | Installed by `scripts/install-ocr.sh` |
| Tests | `pytest`, `node --test`, shell smoke scripts, TypeScript build | See [Testing](#testing) |

**Not used:** Redis, a message broker, Docker, and CI pipelines are not part of this repository today. Rate limiting and caching are in-process; the JSON store is a single-node file store. See [Limitations](#limitations).

---

## System architecture

```text
┌──────────────────────────────────────────────────────────────────────┐
│  Browser — Next.js 15 App Router (port 12000)                        │
│  Server components + client pages, Tailwind v4 tokens, Leaflet map   │
└───────────────┬──────────────────────────────────────────────────────┘
                │ same-origin fetch  /backend/*
                ▼  (next.config.ts rewrite)
┌──────────────────────────────────────────────────────────────────────┐
│  NestJS API gateway (port 12001, /api/v1/*)                          │
│  ├─ AuthGuard: verifies Supabase bearer token on protected routes    │
│  ├─ Supabase service role: Storage + optional SQL tables             │
│  ├─ JsonStoreService: apps/api/.data (active demo backend)           │
│  ├─ Google Maps Platform: places, geocoding, pharmacies              │
│  ├─ Twilio Programmable SMS: one emergency helper SMS per event      │
│  ├─ EmailService: SMTP or durable local outbox                       │
│  └─ Outbox + in-process scheduler: enrichment, SMS, DLR reconcile    │
└───────────────┬──────────────────────────────────────────────────────┘
                │ INTERNAL_SERVICE_TOKEN (x-internal-token)
                ▼
┌──────────────────────────────────────────────────────────────────────┐
│  FastAPI AI service (port 8000, not public)                          │
│  ├─ Gemini: chat, symptom intake, vision, extraction                 │
│  ├─ OpenRouter: Vault document analyzer                              │
│  └─ OCR / PDF text extraction, lab-range parsing                     │
└──────────────────────────────────────────────────────────────────────┘
```

**Architectural decisions**

- The browser never calls the API directly in production builds: it calls `/backend/*`, and Next rewrites that to `http://localhost:12001/api/v1/*` (`API_PROXY_TARGET`). This keeps cookies and CORS simple.
- Identity always comes from the verified token, never from a request body. The API uses the Supabase **service-role** key, so it enforces ownership explicitly; RLS is defense-in-depth.
- FastAPI is not internet-facing. Only the API talks to it, with a shared internal token.
- Intelligence modules write to the durable JSON store so the app runs without DDL access. `0003_intelligence_modules.sql` is the production schema for the same entities.
- Middleware explicitly excludes `backend` from its matcher so proxied API calls do not each pay for a Supabase `getUser`.

---

## Feature workflows

### Hospital Intelligence

```text
Dashboard → Hospitals → allow location or type a city
  → API resolves a center (exact healthcare geocode wins, then Nominatim)
  → Google Places (New) search → empty/failed? Nominatim → Overpass
  → results rendered on the Leaflet map and in the list
  → select a result → details panel → directions / call
```

Radius, result count, and map selection are all preserved across list/map interaction. Every response carries `source`, `retrievedAt`, and a disclaimer.

### Medicine Intelligence

```text
Search → source-labelled results (RxNav/RxNorm, openFDA, DailyMed, PharmEasy listings)
  → detail (label sections, pack size, MRP/price, product URL)
  → compare 2–3 medicines
  → pharmacy lookup by location or city
  → prices → official NPPA portal (link only)

Prescription path:
  upload to private bucket → process (OCR / text extraction)
  → candidate medicines with confidence → patient reviews each candidate
  → confirm (reviewed: true) → appears in My Medicines → optional reminders
```

Nothing is written to My Medicines without explicit per-item confirmation. Reminders are acknowledged manually as taken/skipped.

### Doctor Intelligence

```text
Search (name, specialty, city, language, consultation type, date)
  or "describe your concern" → AI specialty suggestion
  → source-labelled profile (what was checked, when, by whom)
  → clinic + weekly schedule + exceptions → generated slots
  → request appointment (idempotent per slot)
  → doctor/admin confirms or declines → patient can cancel

Provider path:
  apply → reviewer records official source + reference + check date
  → publish → schedule rules/exceptions → appear in search
```

One active request per slot. A profile is published only after a reviewer records an official source; demo fixtures are excluded from verification decisions.

### Medical Vault

```text
Upload (PDF / image / TXT) → private bucket at {userId}/...
  → consent → analyze → server text extraction (OCR when available)
  → printed-range lab parsing → cautious findings + red-flag guidance
  → analysis JSON saved at {userId}/{documentId}/... → History view
  → open with 60-second signed URL → delete removes file and analyses
```

The UI shows the OCR warning only when the analyzer reports `ocrAvailable: false`.

### iCare AI

```text
Chat → optional attachment (consent required) → Gemini reply
Symptom intake → rules-based follow-up questions → final turn asks Gemini
  for 3–5 next steps → summary + next steps seeded into chat
Voice → browser Web Speech API → editable transcript → typed-input fallback
```

History is in-memory only and clears on refresh.

### Admin workspace

```text
Verification queue → review → record decision (source, reference, check date)
  → publish / suspend / archive → audited
Ambulances → create (UNVERIFIED) → verify with source → disable
Audit log → recent decisions and admin actions
```

---

## Emergency SOS

Emergency SOS is the most safety-critical flow in the app, so every step is explicit and every failure is visible.

### Flow

1. **Set up the helper once.** On `/emergency`, the patient saves a helper name and phone, and confirms the helper agreed to be contacted. Consent is mandatory; without it the SOS button refuses to create an event.
2. **Activate SOS.** A confirmation dialog appears, and the click immediately triggers the browser location permission prompt.
3. **Collect location automatically, for up to 60 seconds.** High-accuracy request (10s), then low-accuracy retries (12s each), with a visible countdown. There is **no manual location input**.
4. **Fallback chain**, in order:
   1. Fresh GPS fix.
   2. Last-known fix under five minutes old.
   3. Saved profile city, geocoded to a city centroid and clearly labelled *approximate* (10 km accuracy) via `POST /api/v1/emergency/geocode`.
   4. `locationStatus: UNAVAILABLE` — the event is still created and the SMS still sends with the secure link.
5. **Create the event and the secure link first.** The API returns the event and a helper token before any SMS is attempted. Creation uses an `Idempotency-Key` window so a double-click cannot create two events.
6. **Enrich before notifying.** Reverse-geocode the coordinates (Google), look up nearby hospitals (Google Places, bounded to five seconds), select the nearest hospital with address, phone, and maps link, then match a verified ambulance contact.
7. **Send exactly one SMS.** Only after enrichment completes or times out does the outbox enqueue a single `SEND_SMS` job for the saved helper phone.
8. **Track status honestly.** Twilio status callbacks move the event through `QUEUED → PROCESSING → PROVIDER_ACCEPTED → SENT → DELIVERED` (or `UNDELIVERED`, `FAILED_*`, `DRY_RUN`, `NOT_CONFIGURED`, `BLOCKED_BY_*`). Provider acceptance is never rendered as "delivered".
9. **Manual retry only.** If sending fails, the UI offers **Retry SMS** (and **Send SMS now** for dry-run events). There are no automatic SMS retries.
10. **Cancel revokes the link.** Cancelling the SOS revokes the helper link by default (`EMERGENCY_REVOKE_SHARE_ON_CANCEL=true`). **Call 112** and **Call helper** stay available at all times.

### Secure helper link

- The token is **HMAC-derived** from the event id and a stored seed. Only the SHA-256 hash and an expiry are stored, never the token.
- Default lifetime: `EMERGENCY_SHARE_TOKEN_TTL_MINUTES=240` (four hours).
- The SMS link is `/e/<token>`, which redirects to the public helper page `/emergency/helper/<token>`.
- The helper page is outside the authenticated `(app)` layout and returns limited fields only. It polls the event every five seconds **without** writing duplicate `EVENT_OPENED` audits, so location, hospital, and SMS status update without a reload.
- Set `EMERGENCY_TOKEN_SECRET` in production. If it is blank, the API generates a secret and stores it in `DATA_DIR`, so tokens do not survive a redeploy.
- The authenticated incident view `/emergency/incidents/<id>` authorizes the owner, an admin, or a helper whose account phone matches the event helper phone.

### SMS content

The body is intentionally short — four lines, at most three segments — because a six-segment body was carrier-filtered by the Indian network (Twilio error `30044`):

```text
MEDICARE AI SOS: {patientName} needs urgent help.
Call: {patientPhone}
Location, hospital, ambulance: {secureEmergencyLink}
Medicare AI is not a dispatch service.
```

The patient name is shortened and stripped to safe characters, the phone is normalized to E.164, and the link is the real HMAC-derived helper URL. Raw phone numbers are never written to logs; the UI shows a masked number.

### Safety rails

| Rail | Behaviour |
| --- | --- |
| `EMERGENCY_FEATURE_ENABLED` | `false` returns `503` for every emergency route. |
| `TWILIO_ENABLED=false` | Twilio is never called; the event reports `NOT_CONFIGURED`. |
| `TWILIO_DRY_RUN=true` | No request is made; the event reports `DRY_RUN`. |
| `TWILIO_TEST_MODE=true` | The helper must be in `TWILIO_TEST_ALLOWED_RECIPIENTS` **and** verified in Twilio. |
| `TWILIO_MAX_SMS_PER_SOS=1` | The event reservation prevents a duplicate send. |
| `TWILIO_MAX_SMS_PER_DAY` | Reserved atomically **before** the send. |
| `TWILIO_MAX_SEGMENTS_PER_MESSAGE=3` | Keeps the body inside the Indian carrier limit. |
| `TWILIO_STATUS_CALLBACK_URL` | Must be the public webhook URL; signature validation uses that exact URL. |

### Enabling real SMS

1. Set `TWILIO_ENABLED=true`.
2. Set `TWILIO_DRY_RUN=false`.
3. Keep `TWILIO_TEST_MODE=true` and add your own verified number to `TWILIO_TEST_ALLOWED_RECIPIENTS`.
4. Activate one SOS and confirm the message and helper link.
5. For production, set `TWILIO_TEST_MODE=false`, a production daily cap, and a public `TWILIO_STATUS_CALLBACK_URL`.

> Stale exported `TWILIO_*`, `EMERGENCY_*`, or `GOOGLE_MAPS_*` shell variables override `.env` (Nest `ConfigService` does not replace existing env vars). Unset them before restarting if SMS status or allowlist counts look wrong.

---

## Installation

### Prerequisites

| Requirement | Why |
| --- | --- |
| Node.js ≥ 20 and npm | Web + API workspaces |
| Python 3.11+ with [`uv`](https://docs.astral.sh/uv/) | AI service virtualenv and dependencies |
| Supabase project | Auth, Storage, and (optionally) SQL tables |
| Google Maps Platform key | Hospitals, geocoding, pharmacies, emergency lookup |
| Twilio account (optional) | Real emergency SMS; dry-run works without it |
| Gemini API key | iCare chat, symptom intake, Vault analysis |
| `tesseract` + `poppler-utils` | OCR for scanned reports; install script provided |

### Setup

```bash
# 1. Clone and install
git clone https://github.com/rushabhbramhade/Medicare-2.0.git
cd Medicare-2.0
npm install

# 2. OCR (scanned images / scanned PDFs). Skippable for text PDFs and TXT.
bash scripts/install-ocr.sh

# 3. AI service virtualenv
cd apps/ai-service
uv venv .venv
uv pip install -r requirements.txt
cd ../..

# 4. Configure environment (see the next section)
cp .env.example apps/api/.env
cp .env.example apps/ai-service/.env      # keep only the AI keys
cp .env.example apps/web/.env.local       # keep only the NEXT_PUBLIC_* keys

# 5. Apply Supabase migrations (SQL editor) — optional for a quick local run
#    supabase/migrations/0001 ... 0006, in order

# 6. Build and start the whole stack
npm run build
bash scripts/start-all.sh
bash scripts/check-health.sh
```

| Service | URL | Logs |
| --- | --- | --- |
| Web | http://localhost:12000 | `.run/web.log` |
| API | http://localhost:12001/api/v1 | `.run/api.log` |
| AI | http://localhost:8000 (internal) | `.run/ai.log` |

```bash
bash scripts/stop-all.sh    # stop web, API, and AI
npm run dev                 # API + web in watch mode (run uvicorn separately)
```

> `next start` spawns a separate `next-server` process. `scripts/start-all.sh` records the real server PID and `stop-all.sh` stops it too; killing only the launcher leaves port 12000 bound.

### Demo accounts (development only)

| Account | Password | Role |
| --- | --- | --- |
| `demo@medicare.ai` | `Medicare@123` | Admin, via `ADMIN_EMAILS` |
| `demo2@medicare.ai` | `Medicare@123` | Email-confirmed patient |

Remove both, and the doctor demo fixtures, before production.

---

## Environment variables

Three files, one per service. The root `.env.example` is a combined reference containing every key. Never commit real secrets — only the `*.example` templates are tracked.

| File | Purpose |
| --- | --- |
| `apps/api/.env` | Supabase service role, Google Maps, Twilio, AI service URL, internal token, mail, emergency settings |
| `apps/ai-service/.env` | Gemini, OpenRouter, internal token, OCR and Vault limits |
| `apps/web/.env.local` | Public Supabase URL/anon key, API proxy target, map tiles |

### API service — `apps/api/.env`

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
INTERNAL_SERVICE_TOKEN=change-me-to-a-long-random-string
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

Emergency and Twilio settings:

```env
EMERGENCY_FEATURE_ENABLED=true
EMERGENCY_DEFAULT_HOSPITAL_RADIUS_METERS=5000
EMERGENCY_MAX_HOSPITAL_RESULTS=5
EMERGENCY_ENRICHMENT_DEADLINE_MS=8000
EMERGENCY_SHARE_TOKEN_TTL_MINUTES=240
EMERGENCY_REVOKE_SHARE_ON_CANCEL=true
EMERGENCY_LINK_BASE_URL=http://localhost:12000
EMERGENCY_TOKEN_SECRET=
GOOGLE_PLACES_PHONE_FIELDS_ENABLED=false

TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_PHONE_NUMBER=+10000000000
TWILIO_ENABLED=false
TWILIO_TEST_MODE=true
TWILIO_DRY_RUN=true
TWILIO_MAX_TEST_SMS_PER_DAY=3
TWILIO_MAX_SMS_PER_SOS=1
TWILIO_TEST_ALLOWED_RECIPIENTS=
TWILIO_MAX_SEGMENTS_PER_MESSAGE=3
TWILIO_MAX_SMS_PER_DAY=50
TWILIO_STATUS_CALLBACK_URL=
```

### AI service — `apps/ai-service/.env`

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

`INTERNAL_SERVICE_TOKEN` must match the API's value. The Gemini client retries 429/5xx/timeouts, rejects malformed JSON as `provider_error`, and falls back across configured models.

### Web app — `apps/web/.env.local`

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
NEXT_PUBLIC_API_BASE=/backend
API_PROXY_TARGET=http://localhost:12001
NEXT_PUBLIC_MAP_TILE_URL=https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png
NEXT_PUBLIC_MAP_ATTRIBUTION=OpenStreetMap contributors
```

### Key rules

- `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `TWILIO_AUTH_TOKEN`, `GOOGLE_MAPS_SERVER_API_KEY`, and `INTERNAL_SERVICE_TOKEN` are **server-only**. Never place them in `apps/web` or client code.
- `APP_BASE_URL` and `EMERGENCY_LINK_BASE_URL` control the host in helper links. If they are wrong, the copied link and the SMS link point to the wrong origin even though the token is valid.
- `DATA_DIR` defaults to `apps/api/.data`. It contains user profiles, events, medicines, appointments, and outbox messages — keep it git-ignored and backed up.

---

## API documentation

- Base URL (direct): `http://localhost:12001/api/v1`
- Base URL (browser): same-origin `/backend/*`, rewritten by Next
- Auth: `Authorization: Bearer <supabase-access-token>` on every protected route
- Content types: `application/json`, or `multipart/form-data` for uploads
- Internal AI service: `x-internal-token: $INTERNAL_SERVICE_TOKEN` (never exposed to the browser)

### Error shapes

```json
{ "statusCode": 400, "message": ["helperPhone must be a valid phone number"], "error": "Bad Request" }
```

| Status | Meaning |
| --- | --- |
| `400` | Validation failed |
| `401` | Missing or invalid bearer token |
| `404` | Not found **or not owned by the caller** (cross-user access is always `404`) |
| `422` | AI safety block |
| `502` / `503` | Upstream provider failure, or the feature is disabled |

### Endpoints

**Health** (unauthenticated)

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Liveness |
| `GET` | `/api/v1/health/readiness` | Supabase, storage, and AI service readiness |

**Profile**

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/profile` | Owner profile (falls back to `user_metadata`) |
| `PATCH` | `/api/v1/profile` | Update owner profile |

**Hospital Intelligence**

| Method | Path | Query |
| --- | --- | --- |
| `GET` | `/api/v1/hospitals/search` | `location` or `lat`/`lng`, `radius` 200–20000, `limit` 1–30 |
| `GET` | `/api/v1/hospitals/:placeId` | optional `lat`, `lng` for distance |

**Emergency SOS**

| Method | Path | Body / notes |
| --- | --- | --- |
| `GET` | `/api/v1/emergency/profile` | Owner helper profile + `smsStatus` |
| `PUT` | `/api/v1/emergency/profile` | `{ helperName, helperPhone, relationship?, patientPhone?, consentConfirmed }` |
| `POST` | `/api/v1/emergency/geocode` | `{ query }` — city centroid fallback |
| `GET` | `/api/v1/emergency/sms-status` | Provider configuration and caps |
| `POST` | `/api/v1/emergency/events` | `{ location?, locationUnavailable?, reactivate? }` + `Idempotency-Key` header |
| `GET` | `/api/v1/emergency/events` | Owner's events |
| `GET` | `/api/v1/emergency/events/:id` | Owner only |
| `POST` | `/api/v1/emergency/events/:id/retry-sms` | Owner only, manual retry |
| `POST` | `/api/v1/emergency/events/:id/cancel` | `{ reason? }` — revokes the helper link |
| `GET` | `/api/v1/emergency/events/:id/hospitals` | Nearby hospitals for the event |
| `GET` | `/api/v1/emergency/ambulances` | Verified ambulance directory |
| `POST` | `/api/v1/emergency/events/:id/share-token` | Issue/reissue a helper link |
| `GET` | `/api/v1/emergency/incidents/:id` | Owner, admin, or matching helper phone |
| `GET` | `/api/v1/emergency/share/:token` | **Public.** Limited event fields |
| `POST` | `/api/v1/webhooks/twilio/message-status` | Twilio delivery status callback (signature-validated) |

**Medicine Intelligence**

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/api/v1/medicine-intelligence/search` | `q`, `ingredient`, `form`, `strength`, `region` (`IN`/`US`), `page`, `limit` |
| `GET` | `/api/v1/medicine-intelligence/medicines/:id` | Detail (id encodes the source payload) |
| `POST` | `/api/v1/medicine-intelligence/compare` | `{ ids: [2–3 ids] }` |
| `GET` | `/api/v1/medicine-intelligence/prices/india` | Official NPPA portal links |
| `GET` | `/api/v1/medicine-intelligence/pharmacies` | `lat`/`lng` or `city` |
| `GET` | `/api/v1/medicine-intelligence/sources/status` | Per-source health |
| `GET/POST` | `/api/v1/medicine-intelligence/my-medicines` | Owner's medicines |
| `PATCH/DELETE` | `/api/v1/medicine-intelligence/my-medicines/:id` | Owner only |
| `POST` | `/api/v1/medicine-intelligence/prescriptions` | Upload (multipart) |
| `POST` | `/api/v1/medicine-intelligence/prescriptions/:id/process` | Extract candidates |
| `GET` | `/api/v1/medicine-intelligence/prescriptions/:id/extractions` | Candidates with confidence |
| `POST` | `/api/v1/medicine-intelligence/prescriptions/:id/confirm` | Requires `reviewed: true` per item |
| `GET/POST/PATCH/DELETE` | `/api/v1/medicine-intelligence/reminders[/:id]` | Reminders |
| `POST` | `/api/v1/medicine-intelligence/reminders/:id/status` | Manual taken/skipped |

**Doctor Intelligence and appointments**

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/api/v1/doctor-intelligence/doctors` | `q`, `specialty`, `city`, `language`, `systemOfMedicine`, `consultationType`, `date` |
| `GET` | `/api/v1/doctor-intelligence/doctors/:id` | Source-labelled profile |
| `GET` | `/api/v1/doctor-intelligence/doctors/:id/availability` | Generated slots |
| `GET` | `/api/v1/doctor-intelligence/doctors/:id/locations` | Clinics |
| `GET` | `/api/v1/doctor-intelligence/specialties` | Specialty list |
| `GET` | `/api/v1/doctor-intelligence/places` | External place suggestions |
| `POST` | `/api/v1/doctor-intelligence/recommend-specialty` | `{ concern, language? }` |
| `GET` | `/api/v1/doctor-intelligence/sources/status` | HPR/UHI/NMR adapter status |
| `POST` | `/api/v1/doctor-intelligence/doctor-provider/apply` | Provider onboarding |
| `GET/PATCH` | `/api/v1/doctor-intelligence/doctor-provider/me` | Provider profile |
| `GET/POST/PATCH/DELETE` | `.../doctor-provider/me/schedules[/:id]` | Weekly rules |
| `POST/DELETE` | `.../doctor-provider/me/exceptions[/:id]` | Date exceptions |
| `POST` | `/api/v1/appointments` | `{ doctorId, clinicId, availabilityId, consultationType, patientNote?, idempotencyKey? }` |
| `GET` | `/api/v1/appointments/me` | Owner's requests |
| `PATCH` | `/api/v1/appointments/:id/decision` | `{ decision: "confirmed" \| "declined", reason? }` |
| `PATCH` | `/api/v1/appointments/:id/cancel` | `{ reason? }` |

**Medical Vault**

| Method | Path | Notes |
| --- | --- | --- |
| `POST` | `/api/v1/vault/documents` | Multipart `file` + optional `label`; ≤ 25 MB |
| `GET` | `/api/v1/vault/documents` | Owner-scoped list |
| `GET` | `/api/v1/vault/documents/analyzer/status` | Includes `ocrAvailable` |
| `POST` | `/api/v1/vault/documents/:id/analyze` | Consent-gated analysis |
| `GET` | `/api/v1/vault/documents/:id/analyses` | Saved analysis history |
| `GET` | `/api/v1/vault/documents/:id/access` | 60-second signed URL |
| `DELETE` | `/api/v1/vault/documents/:id` | Removes file and analyses |

**iCare AI**

| Method | Path | Notes |
| --- | --- | --- |
| `POST` | `/api/v1/icare/chat` | `{ message, language?, history? }` |
| `POST` | `/api/v1/icare/chat-with-attachments` | Multipart `file` + `consent: true` |
| `POST` | `/api/v1/icare/symptom-intake` | Structured symptom answers |
| `GET` | `/api/v1/icare/status` | Provider configured + `ocrAvailable` |

**Admin**

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/api/v1/admin/doctors` | All provider profiles |
| `GET` | `/api/v1/admin/verification-queue` | Pending review |
| `POST` | `/api/v1/admin/doctors/:id/verification` | Requires official source name + reference |
| `PATCH` | `/api/v1/admin/doctors/:id/status` | `published` / `pending_verification` / `suspended` / `archived` |
| `GET/POST/PATCH/DELETE` | `/api/v1/admin/ambulances[/:id]` | Directory management |
| `POST` | `/api/v1/admin/ambulances/:id/verify` | Verification decision |
| `GET` | `/api/v1/admin/audit-logs` | Recent audit entries |
| `GET` | `/api/v1/admin/emergency/provider-status` | Maps/Twilio readiness |

### Examples

**Liveness**

```bash
curl -s http://localhost:12001/health
```

```json
{
  "status": "ok",
  "service": "medicare-api",
  "version": "1.0.0",
  "timestamp": "2026-12-15T09:12:04.221Z"
}
```

**Readiness**

```bash
curl -s http://localhost:12001/api/v1/health/readiness
```

```json
{
  "status": "degraded",
  "checks": { "supabase": "ok", "storage": "ok", "ai": "degraded" },
  "timestamp": "2026-12-15T09:12:04.221Z"
}
```

`ai: "degraded"` means the AI service is reachable but has no provider key configured.

**Hospital search** (trimmed)

```bash
curl -s "http://localhost:12001/api/v1/hospitals/search?lat=19.076&lng=72.8777&radius=5000&limit=10" \
  -H "Authorization: Bearer $TOKEN"
```

```json
{
  "results": [
    {
      "id": "ChIJ...",
      "name": "Asian Heart Institute",
      "address": "Bandra Kurla Complex, Mumbai",
      "lat": 19.06,
      "lng": 72.87,
      "phone": "+91 22 ...",
      "types": ["hospital", "health"],
      "distanceMeters": 0,
      "source": "google",
      "retrievedAt": "2026-12-15T09:12:04.221Z"
    }
  ],
  "center": { "lat": 19.076, "lng": 72.8777, "label": "Mumbai" },
  "source": "google",
  "count": 1,
  "degraded": false,
  "retrievedAt": "2026-12-15T09:12:04.221Z"
}
```

**Create an SOS event**

```bash
curl -s -X POST http://localhost:12001/api/v1/emergency/events \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: sos-2026-12-15-0912" \
  -d '{
    "location": {
      "latitude": 19.076,
      "longitude": 72.8777,
      "accuracyMeters": 18,
      "source": "gps",
      "capturedAt": "2026-12-15T09:11:58.000Z"
    }
  }'
```

```json
{
  "id": "8f3c1e2a-...",
  "publicId": "evt_a1b2c3d4e5",
  "status": "ACTIVE",
  "locationStatus": "CAPTURED",
  "nearestHospitalName": "JJ Hospital",
  "nearestHospitalAddress": "Byculla, Mumbai",
  "nearestHospitalPhone": "+91 22 ...",
  "nearestHospitalDistanceMeters": 2400,
  "ambulanceName": "108 Emergency Response",
  "ambulancePhone": "108",
  "smsStatus": "PENDING",
  "smsStatusMessage": "Preparing the emergency SMS after location and hospital lookup.",
  "helperUrl": "https://your-web.example.com/e/abc123...",
  "disclaimer": "Medicare AI is a communication aid, not a dispatch service."
}
```

The link is created before the SMS. Poll `GET /api/v1/emergency/events/:id` for `smsStatus` transitions; the public helper page does the same every five seconds.

**Medicine search** (trimmed)

```bash
curl -s "http://localhost:12001/api/v1/medicine-intelligence/search?q=paracetamol&region=IN&limit=5" \
  -H "Authorization: Bearer $TOKEN"
```

```json
{
  "items": [
    {
      "id": "web:...",
      "sourceId": "web",
      "displayName": "Paracetamol 500mg",
      "genericName": "Paracetamol",
      "dosageForm": "Tablet",
      "manufacturer": "...",
      "region": "IN",
      "dataStatus": "source-backed",
      "source": {
        "name": "PharmEasy retail listing",
        "url": "https://pharmeasy.in/...",
        "region": "IN",
        "type": "web_product"
      },
      "product": {
        "retailer": "PharmEasy",
        "pack": "15 tablets",
        "price": "₹27",
        "mrp": "₹30",
        "imageUrl": "https://..."
      },
      "sourceRecordUrl": "https://pharmeasy.in/online-medicine-order/...",
      "retrievedAt": "2026-12-15T09:12:04.221Z"
    }
  ],
  "sources": [
    { "id": "rxnorm", "status": "ok", "itemCount": 3, "cacheStatus": "live" },
    { "id": "nppa", "status": "link_only", "configured": true }
  ],
  "coverage": {
    "requestedRegion": "IN",
    "complete": false,
    "message": "A retail listing does not prove composition, Indian approval, stock, price or suitability. Confirm with a pharmacist."
  },
  "total": 1,
  "page": 1,
  "hasMore": false,
  "sourceNotice": "Live web product search plus public reference databases."
}
```

Every item carries `dataStatus: "source-backed"`, its source, its region, and a retrieval timestamp. There is no demo catalogue and no invented price.

**Vault upload + analyze**

```bash
curl -s -X POST http://localhost:12001/api/v1/vault/documents \
  -H "Authorization: Bearer $TOKEN" \
  -F "file=@blood-report.pdf" -F "label=Annual blood report"

curl -s -X POST http://localhost:12001/api/v1/vault/documents/$DOC_ID/analyze \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{ "consent": true }'
```

**iCare chat**

```bash
curl -s -X POST http://localhost:12001/api/v1/icare/chat \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{ "message": "I have had a mild headache for two days.", "language": "en" }'
```

```json
{
  "reply": "Thanks for sharing. A few questions...",
  "model": "gemini-flash-lite-latest",
  "provider": "gemini",
  "language": "en",
  "request_id": "req_...",
  "latency_ms": 1840,
  "safety_notice": "This is general information, not a diagnosis."
}
```

**Cross-user access** always returns `404`, never `403`, so the API does not reveal whether another user's record exists.

---

## Database

Supabase provides PostgreSQL, Auth, and Storage. Apply the SQL files in `supabase/migrations/` **in order** in the Supabase SQL editor:

| Migration | Contents |
| --- | --- |
| `0001_init.sql` | `profiles`, `medical_documents`, private `medical-records-private` bucket, RLS policies |
| `0002_enhancements.sql` | `document_analyses`, RLS, private `medical-analyses-private` bucket |
| `0003_intelligence_modules.sql` | Emergency, medicine, doctor, appointment, and audit tables |
| `0004_source_provenance.sql` | Source provenance, provider schedules, verification scope, medicine source metadata |
| `0005_emergency_smsalert.sql` | Legacy emergency schema, retained for existing events |
| `0006_twilio_sms.sql` | Twilio SMS attempts, daily budget, removal of the retired push schema |

### Current state of this project

The SQL tables are **not applied** to the current Supabase project because the available keys cannot run DDL. The app therefore runs on these fallbacks:

- Profile data falls back to Supabase `user_metadata`.
- Vault listing falls back to Storage objects.
- Analyses are stored as JSON in the private `medical-analyses-private` bucket, and the History view reads them back.
- All intelligence modules persist to the durable JSON store at `apps/api/.data`.

The JSON store is atomic (temp-write + rename), durable, and owner-scoped by key. Applying `0003` prepares the production schema but does **not** automatically switch the API to SQL yet. Reads for analyses merge the table and storage by id, so applying `0002` is safe.

### Storage layout

```text
medical-records-private/
  {userId}/{documentId}-{filename}          medical reports
  prescriptions/{userId}/...                uploaded prescriptions

medical-analyses-private/                   service-role only, no authenticated policies
  {userId}/{documentId}/...                 analysis JSON, ≤ 1 MB per object
```

- Both buckets are private. Public object requests return HTTP `400`.
- Signed URLs expire in **60 seconds**.
- Deleting a document removes the file and its saved analyses.

---

## Security

### Authentication

- Supabase Auth with email + password. **Email confirmation is ON**, so new signups must confirm before login.
- The API verifies the Supabase access token on every protected route through `AuthGuard`.
- Identity comes from the token only. No route trusts a user id in a body or query string.
- The public helper route is deliberately outside the authenticated layout, returns limited fields, and expires.

### Authorization

- The API uses the service-role key, so **ownership is enforced explicitly in code**; RLS is defense-in-depth, not the only barrier.
- Cross-user reads and deletes return `404`.
- The incident view allows the owner, an admin, or a helper whose account phone matches the event helper phone.
- Admin access is `ADMIN_EMAILS` or an explicit role; doctor console access is `DOCTOR_EMAILS` or a role. Admin decisions are audited.

### Privacy

- Vault and analysis buckets are private; every read goes through a 60-second signed URL.
- Raw phone numbers are never logged; the UI shows a masked number.
- Helper tokens are HMAC-derived. Only the SHA-256 hash and the expiry are stored.
- iCare chat history is in-memory only and is never persisted.
- Attachments and analyses require explicit consent; AI-derived medicine entries require explicit human confirmation.
- `.data` and `.env` files are git-ignored and contain personal data — back them up securely, never commit them.

### Secret management

| Secret | Where it may live |
| --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` | `apps/api/.env` only |
| `GEMINI_API_KEY`, `OPENROUTER_API_KEY` | `apps/ai-service/.env` only |
| `TWILIO_AUTH_TOKEN` | `apps/api/.env` only |
| `GOOGLE_MAPS_SERVER_API_KEY` | `apps/api/.env` only |
| `INTERNAL_SERVICE_TOKEN` | API **and** AI service `.env` (must match) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `apps/web/.env.local` (public, protected by RLS) |

Before shipping:

- [ ] Rotate every key that has been used in development.
- [ ] Confirm no secret appears in `apps/web` source, the production bundle, or `.env.example`.
- [ ] Set a stable `EMERGENCY_TOKEN_SECRET`.
- [ ] Set `TWILIO_STATUS_CALLBACK_URL` to the public HTTPS webhook and keep signature validation on.
- [ ] Remove demo accounts, `ADMIN_EMAILS` demo entry, and demo doctor fixtures (`DOCTOR_DEMO_SEED=false`).
- [ ] Complete clinical review of red-flag rules and wording.

---

## Testing

### Unit and component tests

```bash
# AI service — 41 tests
cd apps/ai-service && .venv/bin/python -m pytest -q

# Emergency SMS — mocked Twilio client, never sends a real SMS
npm run test:sms

# Type and build checks
npm --workspace apps/web run typecheck
npm --workspace apps/api run build
npm --workspace apps/web run build
```

`npm run test:sms` covers the message body, dry-run gate, test allowlist, daily cap, and duplicate-SOS protection.

### Integration / API checks

Both scripts need a real Supabase access token:

```bash
export SMOKE_TOKEN="<supabase-access-token>"
bash scripts/smoke-test.sh          # legacy 7 API checks
bash scripts/test-intelligence.sh   # read-only intelligence checks
```

### Health checks

```bash
bash scripts/check-health.sh        # AI ok, API ok, web 200
```

`GET /api/v1/health/readiness` reports Supabase, storage, and AI status independently, so a degraded provider does not read as a healthy stack.

### End-to-end (manual)

Automated browser E2E is not in the repository (Playwright is not installed). The manual pass covers:

1. Sign up → email confirm → login → logout → password reset.
2. Profile view and update.
3. Hospital search by city and by coordinates; empty and error states.
4. Vault upload (text PDF, scanned image) → analyze → history → signed URL → delete.
5. iCare chat, attachment with consent, symptom intake → next steps seeded into chat.
6. Emergency: helper consent → SOS → GPS fallback → hospital + ambulance → helper link → SMS status → cancel/revoke → invalid and expired link.
7. Medicine: search → detail → compare → prices → pharmacy → prescription extract → confirm → reminder.
8. Doctor: search → AI suggestion → profile → booking; provider schedule; admin verification.
9. Admin: queue, ambulance create/verify, audit log.
10. Cross-user isolation: another user's document/event/medicine returns `404`.
11. Mobile viewport pass at ~390 px.

### Verified on 2026-12-14

| Check | Result |
| --- | --- |
| TypeScript / API build | Pass |
| Production build (Next + Nest) | Pass |
| `npm audit` | 0 vulnerabilities after the root `postcss`, `glob`, `minimatch` overrides |
| AI unit tests | 41 passed |
| API smoke | 7/7 |
| Intelligence API checks | 8/8 |
| New-module API smoke | 30/30 |
| OCR end-to-end | `201 completed`, image OCR, confidence 95.7 |
| Hospital exact match | `Asian Heart Institute` first at 0 m |
| Emergency SOS | Event created, hospital resolved, helper link generated, SMS delivered |
| Browser QA | Dashboard, SOS/helper, Medicines, Doctors, Doctor workspace, Admin, Hospitals, Vault, iCare, Profile |

---

## Deployment

The repository contains **no Dockerfiles and no CI pipeline**. Deployment is therefore three services plus Supabase, deployed by hand or with your own pipeline.

### Topology

| Component | Suggested host | Notes |
| --- | --- | --- |
| Web (`apps/web`) | Vercel or any Node host | `next build` + `next start`; set `API_PROXY_TARGET` to the private API URL |
| API (`apps/api`) | Node 20 container or VM | `npm --workspace apps/api run build` then `node dist/main.js`; needs a persistent volume for `DATA_DIR` |
| AI (`apps/ai-service`) | Container, private network only | `uvicorn app.main:app --host 0.0.0.0 --port 8000`; never expose publicly |
| Data | Supabase | Auth, Storage, and Postgres after migrations |
| SMS | Twilio | Public HTTPS webhook for status callbacks |

### Steps

1. **Provision Supabase.** Create the project, enable email confirmation, and run migrations `0001`–`0006` in order. Confirm both buckets are private.
2. **Deploy the AI service** on a private network with `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, and `INTERNAL_SERVICE_TOKEN`. Health-check `/health`.
3. **Deploy the API** with the service-role key, Google key, Twilio credentials, `AI_SERVICE_URL`, the same `INTERNAL_SERVICE_TOKEN`, a persistent `DATA_DIR`, and `CORS_ORIGINS` set to the web origin.
4. **Deploy the web app** with only the `NEXT_PUBLIC_*` values and `API_PROXY_TARGET` pointing at the API.
5. **Point links at production.** Set `APP_BASE_URL` and `EMERGENCY_LINK_BASE_URL` to the public web origin, and `TWILIO_STATUS_CALLBACK_URL` to `https://<api-host>/api/v1/webhooks/twilio/message-status`.
6. **Harden SMS.** `TWILIO_ENABLED=true`, `TWILIO_DRY_RUN=false`, `TWILIO_TEST_MODE=false`, and a production `TWILIO_MAX_SMS_PER_DAY`.
7. **Verify.** Run `scripts/check-health.sh` against the deployment, activate one real SOS to a verified helper, and confirm the helper link and delivery status.
8. **Remove development fixtures.** Delete demo accounts, clear `.data` test records, set `DOCTOR_DEMO_SEED=false`, and remove `ADMIN_EMAILS` demo entries.

### Production checklist

- [ ] HTTPS everywhere; API and AI service not publicly reachable except the documented webhook and helper routes.
- [ ] Persistent, backed-up `DATA_DIR` (or migrate intelligence modules to SQL).
- [ ] Rotated secrets in the host's secret manager, not in files.
- [ ] Stable `EMERGENCY_TOKEN_SECRET`.
- [ ] Log retention that never captures phone numbers or tokens.
- [ ] Monitoring on `/api/v1/health/readiness` and on Twilio delivery failures.
- [ ] Clinical sign-off on red-flag wording.

---

## Limitations

**Infrastructure**

- No Redis, queue, or distributed cache. Rate limiting and caches are in-process; the JSON store is single-node.
- Intelligence modules run on the JSON store, not SQL, because the current keys cannot run DDL. `0003` is ready but not wired to a SQL repository.
- `0002_enhancements.sql` is not applied; analyses live in the private bucket and the History view merges both sources once it is applied.

**External APIs**

- Google Maps keys are referer-restricted. If Google rejects the key, general hospital search falls back to Nominatim/Overpass and the UI shows an honest unavailable state. **Emergency never falls back to OSM.**
- Reverse geocoding falls back to Places text search when the legacy Geocoding API rejects the key.
- PharmEasy search parses server-rendered HTML; product prices and stock change without notice. Results are labelled retail listings, not clinical references.
- Medicine reference data (RxNorm, openFDA, DailyMed) is US-centric. Indian approval, availability, and pricing must be confirmed with CDSCO/NPPA and a licensed pharmacy. NPPA is link-only. Interaction checking is disabled.
- ABDM HPR and UHI adapters report `not_configured` until credentials and participant onboarding are issued. NMC NMR is manual reviewer entry, never scraping.

**Twilio**

- Trial accounts can send **only to verified destination numbers** (Twilio Console → Phone Numbers → Verified Caller IDs).
- Indian carriers filter long bodies: a six-segment message failed with error `30044`, so the body is capped at three segments.
- Only one SMS per SOS event. No automatic retries — a manual **Retry SMS** action only.
- Delivery depends on the carrier. Provider acceptance is never presented as delivery.

**Product boundaries**

- Medicare AI is a communication aid, not an emergency dispatch service. Call **112** for a real emergency.
- iCare chat history is in-memory only; chats and attachments are not persisted.
- Voice dictation depends on the browser Web Speech API; unsupported browsers fall back to typed input.
- Analysis history is capped at 10 items; stored analysis JSON is limited to 1 MB per object.
- Email is not configured by default; booking and verification messages go to the local outbox and responses report `emailStatus`.
- The standalone patient *My appointments* page and nav entry were removed. Appointment APIs remain for compatibility.
- Scanned images and scanned PDFs require `tesseract` and `poppler-utils`; without them only text PDFs and TXT files are analyzed.
- Automated mobile-viewport and screen-reader audits have not been run.
- Clinical review of red-flag rules and wording is still required before production.

---

## Contributing

### Workflow

```bash
git checkout -b feat/short-description
# ... make the change ...
npm run typecheck && npm run build
cd apps/ai-service && .venv/bin/python -m pytest -q && cd ../..
npm run test:sms
git commit -m "feat: short description"
```

Open a pull request describing **what changed, why, and how you verified it**. Include screenshots for UI changes and the exact commands you ran for backend changes.

### Ground rules

- **Never fabricate data.** A hospital, doctor, medicine, price, or registry result must come from a connected source or a reviewer-entered record, and must carry its source and retrieval time. If a source fails, show an honest error — not a plausible-looking placeholder.
- **No secrets in `apps/web`.** Anything in the web app is public.
- **Enforce ownership in the API.** New routes must scope every read and write to the token's user, and return `404` for cross-user access.
- **Keep the design tokens.** Tailwind v4 tokens live in `apps/web/src/app/globals.css` under `@theme` (`bg-teal`, `text-navy`, `bg-page`, …). Do not hardcode hex values.
- **Keep the `/backend` middleware exclusion.** Removing it makes every proxied API call pay for a Supabase `getUser`.
- **Do not commit `.data` or `.env`.** They contain personal data and secrets.
- **Do not weaken the emergency rails.** One SMS per SOS, manual retries only, honest status labels, and no OSM fallback in emergency.
- **Label demo data.** Demo doctors and fixtures must stay clearly labelled and must never be presented as real providers.

### Code layout

```text
apps/web                 Next.js App Router pages, components, lib
apps/api                 NestJS modules: emergency, medicine, doctor, vault, icare,
                         hospitals, profile, admin, health, common
apps/ai-service/app      FastAPI app, Gemini/OpenRouter clients, extraction, OCR,
                         lab parsing, symptom intake, prompts
supabase/migrations      SQL schema, RLS, buckets, module tables
scripts                  start-all, stop-all, check-health, smoke-test,
                         test-intelligence, install-ocr
docs/PROJECT.md          Consolidated project guide
AGENTS.md                Persistent repository notes for agent sessions
```

### Reporting issues

Open an issue at <https://github.com/rushabhbramhade/Medicare-2.0/issues> with the route, expected vs actual behaviour, console/network errors, and whether the stack was built (`npm run build`) or running in dev mode. **Do not include real patient data, tokens, phone numbers, or live helper links** in an issue.

---

## License

**Proprietary — all rights reserved.**

Copyright © 2026 Rushabh Bramhade. This repository is private and no license is granted for use, copying, modification, or distribution without written permission.

No `LICENSE` file is included yet. If this project is intended to be open source, add one (for example MIT or Apache-2.0) and update this section — until then, treat it as proprietary.

Third-party services and data remain subject to their own terms: Supabase, Google Maps Platform, Twilio, Google Gemini, OpenRouter, RxNav/RxNorm (NLM), openFDA, DailyMed, NPPA, Nominatim, OpenStreetMap, Overpass, and PharmEasy. Attribution for map data is shown in the UI as required by the OpenStreetMap licence.

---

<div align="center">

**Medicare AI is a communication and information aid, not a substitute for emergency services or professional medical advice. In an emergency, call 112.**

</div>
