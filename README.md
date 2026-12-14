# Medicare AI 2.0

This repository contains the existing Medicare AI product plus the Hospital, Vault, iCare, Emergency, Medicine, and Doctor intelligence modules. The original enhancement specification is in `01-PRD.md`, `02-ARCHITECTURE.md`, `03-DESIGN.md`, and `04-PHASE-PLAN.md`.

Read in this order:

1. `01-PRD.md` — product scope, user journeys and acceptance criteria.
2. `02-ARCHITECTURE.md` — service boundaries, APIs, data flow and security.
3. `03-DESIGN.md` — UI/UX behavior and screen states.
4. `04-PHASE-PLAN.md` — implementation order, tests and definition of done.

These documents describe enhancements to the existing Medicare AI repository. They do not authorize a rewrite. OpenHands must inspect the actual code and `AGENTS.md` before implementation.

## Database setup

Apply the SQL files in `supabase/migrations/` in order in the Supabase SQL editor:

1. `0001_init.sql` — profiles, `medical_documents`, and the private `medical-records-private` bucket.
2. `0002_enhancements.sql` — consented `document_analyses` history and the private `medical-analyses-private` bucket.
3. `0003_intelligence_modules.sql` — emergency, medicine, doctor, appointment, and audit tables.
4. `0004_source_provenance.sql` — source provenance, provider schedules, verification scope, and medicine source metadata.
5. `0005_emergency_smsalert.sql` — legacy emergency notification schema. Kept for existing events.
6. `0006_twilio_sms.sql` — Twilio Programmable SMS attempts, daily budget, and removal of the retired push schema.

The intelligence modules currently use the durable JSON store at `apps/api/.data` so the app works without DDL access. The JSON store is owner-scoped and atomic; `0003` is the production schema for the same entities. The existing profile and vault fallbacks remain in place until `0001`/`0002` are applied.

If `0002_enhancements.sql` is not applied yet, the API still works: consented analyses are stored as JSON in the private `medical-analyses-private` bucket, and the Vault History view reads them back. Deleting a document removes the file and its saved analyses. The database table is the preferred store once the migration is applied.

Only the API uses the Supabase service-role key. Never expose it to the browser.

## Modules

- **Hospital Intelligence** — nearby hospital search, map, details, and directions.
- **Emergency Intelligence** — helper profile, SOS, 24-hour helper link, Google Maps-only hospital lookup, verified ambulance directory, and honest notification status.
- **Medicine Intelligence** — live search across RxNav/RxNorm, openFDA drug labels, and DailyMed; prescription review; My Medicines; reminders; comparison; and official NPPA price links. No medicine, price, or label text is invented.
- **Doctor Intelligence** — provider onboarding, source-labelled profiles, weekly schedules and exceptions, live availability, appointment requests with idempotency, and reviewer/admin verification decisions.
- **Medical Vault** — private report storage and consented AI analysis.
- **iCare AI** — general health chat, attachments, and symptom intake.

## Environment

Copy each app's `.env.example` and fill the values. New variables used by the intelligence modules:

```bash
# apps/api/.env
ADMIN_EMAILS=demo@medicare.ai       # comma-separated; remove for production
DOCTOR_DEMO_SEED=true                # seeds clearly labeled demo doctors when the directory is empty
DOCTOR_EMAILS=                       # comma-separated doctor accounts
APP_BASE_URL=http://localhost:12000  # public URL used in helper links
DATA_DIR=                            # optional; defaults to apps/api/.data
MAIL_HOST=                           # empty => demo outbox
MAIL_PORT=587
MAIL_SECURE=false
MAIL_USER=
MAIL_PASSWORD=
MAIL_FROM=
MAIL_FROM_NAME=Medicare AI
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_PHONE_NUMBER=+1...
TWILIO_ENABLED=false                # development default; no Twilio request
TWILIO_TEST_MODE=true               # require an allowlisted recipient for real sends
TWILIO_DRY_RUN=true                 # second safety gate; set false to send real SMS
TWILIO_MAX_TEST_SMS_PER_DAY=3
TWILIO_MAX_SMS_PER_SOS=1
TWILIO_TEST_ALLOWED_RECIPIENTS=     # comma-separated E.164 numbers
TWILIO_MAX_SEGMENTS_PER_MESSAGE=3
TWILIO_MAX_SMS_PER_DAY=50
TWILIO_STATUS_CALLBACK_URL=https://your-api.example.com/api/v1/webhooks/twilio/message-status
EMERGENCY_LINK_BASE_URL=http://localhost:12000
EMERGENCY_TOKEN_SECRET=             # optional; generated and persisted in DATA_DIR when blank
```

Emergency alerts use Twilio Programmable SMS. One SMS is sent to the saved helper phone after each SOS, containing a secure time-limited helper link. No browser notification permission or helper account is required. Twilio status callbacks update the event, and the UI always keeps Call 112 and Call helper available. Provider acceptance is not delivery. See `docs/emergency-sms.md` for the test-mode, allowlist, dry-run, and cost-control behavior.

The supplied Google Maps server key is used for emergency hospitals and pharmacy search only. If Google rejects the key, the UI shows an honest unavailable state and links to Google Maps; emergency never falls back to OSM/Nominatim/Overpass. The browser map for hospital and doctor clinic views uses OSM tiles unless `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is set.

### Real-data source configuration

```bash
# apps/api/.env
HPR_BASE_URL=                       # optional ABDM HPR enrichment boundary
HPR_CLIENT_ID=
HPR_CLIENT_SECRET=
UHI_BASE_URL=                       # optional ABDM UHI discovery boundary
UHI_PARTICIPANT_CODE=
UHI_CLIENT_ID=
UHI_CLIENT_SECRET=
```

Medicine search requires outbound HTTPS to `rxnav.nlm.nih.gov`, `api.fda.gov`, and `dailymed.nlm.nih.gov`. The API caches responses in memory and returns a per-source status. NPPA Pharma Sahi Daam is link-only; Medicare never generates an Indian price.

Doctor search returns provider-submitted profiles plus clearly labeled demo fixtures when `DOCTOR_DEMO_SEED` is enabled and the directory is empty. Demo profiles cannot be verified or published as real providers. ABDM HPR, UHI, and the NMC National Medical Registrar are explicit boundaries: without issued credentials or a reviewer-recorded official-source check, the API reports `not_configured` or `manual` and makes no claim. Verification is a credential check, not a claim of clinical competence or good standing.

See `docs/REAL_DATA_SOURCES.md` for source URLs, terms, and the no-invention policy.

## Run and verify

```bash
npm install
bash scripts/install-ocr.sh                  # Tesseract for scanned images/PDFs
cd apps/ai-service && uv venv .venv && uv pip install -r requirements.txt && cd ../..
npm run build
bash scripts/start-all.sh
bash scripts/check-health.sh
```

OCR is a system dependency, not a Python package. Without Tesseract, text-based PDFs and TXT files still work, but scanned images and scanned PDFs cannot be read. Verify with `tesseract --version` and the Vault analyzer status endpoint.

Tests:

```bash
cd apps/ai-service && .venv/bin/python -m pytest -q
SMOKE_TOKEN="<supabase-access-token>" bash scripts/smoke-test.sh
bash scripts/test-intelligence.sh          # API-level source, search, provider and appointment checks
```

Demo accounts (dev only): `demo@medicare.ai` / `Medicare@123` and `demo2@medicare.ai` / `Medicare@123`. The local `.env` grants the demo account admin access for the admin workspace; remove `ADMIN_EMAILS` before production.
