# Medicare AI 2.0 — completion report

Date: 2026-12-14
Status: All phases, including the Emergency, Medicine, and Doctor Intelligence packs, implemented and verified. Stack runs locally on web `12000`, API `12001`, AI `8000`.

## Delivered

- **Phase 1 — Hospital Intelligence:** location search, radius, Leaflet map, list/map selection, details panel, directions, provider fallback (Google Places → Nominatim → Overpass), loading/empty/error states, and a visible data disclaimer. The OpenStreetMap fallback maps phone, email, website, operator, emergency department, beds, opening hours and specialties when the source provides them, and resolves an exact named hospital (for example `Asian Heart Institute`) as the first result instead of relying only on name-matched POI search.
- **Phase 2 — Vault AI Analyzer:** consent-gated analysis, server-side text extraction (PDF/TXT/images with OCR when available), printed-range lab parsing, cautious findings, red-flag guidance, and loading/error/partial states. Documents are never sent to the provider automatically. Scanned images and scanned PDFs use Tesseract; `scripts/install-ocr.sh` installs the system packages, `scripts/start-all.sh` auto-installs them when missing, and the analyzer status reports `ocrAvailable` honestly.
- **Phase 3 — iCare attachments and voice:** attachment picker with size/type validation and explicit consent, server extraction, browser speech recognition with editable transcript, typed-input fallback, and the existing text chat preserved.
- **Phase 4 — Symptom intake:** typed request/response schemas, symptom extraction that preserves user wording, bounded follow-up questions, duplicate-question prevention, reviewed red-flag ordering, emergency guidance first, and an editable summary with a disclaimer.
- **Phase 5 — Persistence and privacy:** owner-scoped analysis persistence, Vault History UI, delete-document cleanup of analyses, RLS policies in `0002_enhancements.sql`, and two-user isolation checks. Documents and analyses stay in private Storage buckets.
- **Phase 6 — Integration, security and QA:** typecheck/build/test runs, smoke and API integration checks, browser regression checks, secret scanning, private-bucket verification, and documentation.
- **Emergency Intelligence:** helper profile with consent, timestamped SOS event, Google-only nearby hospital lookup, verified ambulance directory, 24-hour helper token, honest notification status, and no demo ambulances.
- **Medicine Intelligence:** live RxNav/RxNorm, openFDA, and DailyMed search with per-source provenance; label detail; comparison; prescription review with explicit `reviewed` confirmation; My Medicines and reminders; NPPA link-only price references. The demo catalogue was removed.
- **Doctor Intelligence:** provider onboarding, source-labelled profiles, weekly schedules and exceptions, generated availability, idempotent appointment requests, reviewer verification with NMC NMR references, and admin audit. Clearly labeled demo doctors, clinics, and schedule rules are seeded when the directory is empty and `DOCTOR_DEMO_SEED` is not `false`; demo profiles cannot be verified.

## Verification

| Check | Command | Result |
| --- | --- | --- |
| TypeScript / API build | `npm run typecheck` | Pass |
| Production build | `npm run build` | Pass (Next 15 + Nest) |
| AI unit tests | `cd apps/ai-service && .venv/bin/python -m pytest -q` | 39 passed |
| API smoke | `SMOKE_TOKEN=... bash scripts/smoke-test.sh` | 7/7 passed |
| Intelligence API checks | `SMOKE_TOKEN=... bash scripts/test-intelligence.sh` | 8/8 passed |
| Doctor booking flow | demo search → profile → slot request → doctor accept → patient cancel | Pass |
| Medicine save/reminder | live web product → My Medicines → reminder → taken | Pass |
| Health | `bash scripts/check-health.sh` | AI ok, API ok, web 200 |
| OCR end-to-end | upload PNG → `POST /vault/documents/:id/analyze` | `201 completed`, method `image_ocr`, 37 chars, confidence 95.7 |
| Hospital exact match | `GET /hospitals/search?location=Asian Heart Institute Mumbai` | `Asian Heart Institute` first at 0 m with website, email and cardiology; response 0.9 s |

### API and browser checks

- Analyze a text document → `201`, status `completed`, analysis saved.
- `GET .../analyses` → `200`, `available: true`, one item; History panel lists it and opens the saved result.
- Document with no analyses → `available: true`, `count: 0`; UI shows “No saved analyses yet”.
- Delete document → storage objects removed (`1 → 0`), analyses removed.
- Cross-user isolation: user A received `404` for B's analyses, analyze and delete; A did not see B's document; B saw its own analysis. Temp user and storage prefix were removed.
- Symptom intake UI: the normal case showed the quoted wording, one bounded follow-up, an editable summary, and cautious next steps; the red-flag case showed “Seek emergency help now” and matched red flags before routine content.
- Browser: dashboard, profile, hospital search (20 Mumbai results + details), iCare chat answer, symptom intake (normal + red flag), Vault history, and empty-history states all render correctly.
- Auth: sign out redirected to `/login`; the demo account signed back in and restored the dashboard and navigation.
- Provider errors: 429, timeout and malformed JSON map to safe retry/provider errors; unit tests cover them.
- Medicine search returned 25 live RxNorm/openFDA results for `acetaminophen`; the detail page and comparison rendered source metadata and disclaimers.
- Doctor provider apply → reviewer verification → search → weekly schedule → 36 generated slots → appointment `201` → idempotent replay `201` → duplicate slot `409`; test records were removed afterwards.
- Emergency SOS created an event, returned a helper link, resolved a nearby hospital through Google Places, and recorded Twilio SMS status honestly (`DRY_RUN` in the safe default configuration; `PROVIDER_ACCEPTED` when live test sending is enabled). The public helper page loaded the same event. Ambulance directory contains only the verified 108 entry.
- Browser checks covered login, dashboard, medicines search/detail, doctor profile/booking, doctor workspace, admin workspace, emergency SOS/helper, location-unavailable SOS, and empty states.
- Emergency verification on 2026-12-14 (final automatic flow): with browser geolocation blocked, one Activate SOS click retried GPS for up to 60 seconds with a visible countdown, then automatically geocoded the saved profile city (`Mumbai`) as an approximate location. The event was enriched to JJ Hospital Mumbai and the verified 108 ambulance, generated the secure `/e/<token>` link, and sent one live Twilio SMS that Twilio reported `delivered`. The helper view showed honest unavailable text and no fake hospital when location was missing. A later six-segment SMS was carrier-filtered with Twilio error 30044, so the body was shortened to four lines/two segments and the segment cap was lowered to three; the shortened SMS was then reported `delivered` by Twilio. Cancelling the SOS revoked the helper link and showed the cancellation notice.

### Security checks

- No server-only secret (service role, internal token, Gemini key, Google server key) in web source, the production bundle, or `.env.example`.
- `.env` files are git-ignored; only `.env.example` templates are tracked.
- Public requests to objects in `medical-records-private` and `medical-analyses-private` return HTTP `400`; both buckets are private.
- No API `500` responses or health-content leakage in the final logs.

## Manual setup

1. Fill `apps/api/.env`, `apps/ai-service/.env`, and `apps/web/.env.local` from their templates. Keep the service-role, internal, and Gemini keys server-side.
2. Apply `supabase/migrations/0001_init.sql`, then `supabase/migrations/0002_enhancements.sql`, in the Supabase SQL editor.
3. Confirm the `medical-records-private` and `medical-analyses-private` buckets exist and are private. The migrations create them; the API also works with the analyses bucket created through the Storage API.
4. Install and build:
   ```bash
   npm install
   cd apps/ai-service && uv venv .venv && uv pip install -r requirements.txt && cd ../..
   npm run build
   bash scripts/start-all.sh
   bash scripts/check-health.sh
   ```
5. Sign in, then run the authenticated smoke test:
   ```bash
   SMOKE_TOKEN="<supabase-access-token>" bash scripts/smoke-test.sh
   ```

API details are in [`docs/api.md`](api.md). Run and architecture notes are in `AGENTS.md`.

## Known limitations

- **`0002_enhancements.sql` is not applied to the current Supabase project** because the available keys do not allow DDL. Consented analyses are stored as JSON in the private `medical-analyses-private` bucket and the History view works. Applying the migration in the SQL editor switches new writes to `document_analyses`; reads merge the table and the bucket by id, so earlier storage-backed analyses stay visible.
- Clinical review of red-flag rules and wording is still required before production (Phase 4, task 10).
- The supplied Google server key works for Places when `GOOGLE_MAPS_REFERER` matches the key restrictions. If Google rejects it, the UI shows an honest unavailable state and OSM remains the fallback. The browser map uses OSM tiles because `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is empty.
- ABDM HPR and UHI adapters are present but report `not_configured` until credentials and participant onboarding are issued. NMC NMR verification is manual reviewer entry, not automated scraping.
- Medicine reference data is US-centric (RxNorm/openFDA/DailyMed). Indian approval, availability, and pricing must be confirmed with CDSCO/NPPA and a licensed pharmacy; the UI states this.
- Voice dictation depends on the browser Web Speech API. Unsupported browsers use the typed-input fallback.
- iCare attachment upload was verified through the API (TXT and mocked image extraction); the native file-picker interaction is a manual browser check.
- Keyboard semantics and responsive Tailwind breakpoints are in place, but an automated mobile-viewport/screen-reader audit was not run (Playwright is not installed in this environment).
- iCare chat history is in-memory only by design; chats and attachments are not persisted.
- Analysis history is capped at 10 items; storage-backed analysis JSON is limited to 1 MB per object.
- Demo accounts (`demo@medicare.ai`, `demo2@medicare.ai`) must be removed before production.

## Main files changed

- API: `apps/api/src/vault/*`, `apps/api/src/icare/*`, `apps/api/src/hospitals/*`, `apps/api/src/profile/*`, `apps/api/src/emergency/*`, `apps/api/src/medicine/*`, `apps/api/src/doctor/*`.
- Migrations: `supabase/migrations/0003_intelligence_modules.sql`, `supabase/migrations/0004_source_provenance.sql`.
- Docs: `docs/REAL_DATA_SOURCES.md`, `docs/api.md`.
- AI service: `apps/ai-service/app/{gemini_client,extraction,lab_parser,vault_analysis,symptom_intake,main,config}.py`, `apps/ai-service/tests/*`.
- Web: `apps/web/src/app/(app)/{vault,icare,hospitals}/page.tsx`, `apps/web/src/components/{vault-analysis,symptom-intake,hospital-details}.tsx`, `apps/web/src/lib/{types,hospital}.ts`.
- Data: `supabase/migrations/0002_enhancements.sql`.
- Tooling/docs: `scripts/{start-all,stop-all,smoke-test}.sh`, `README.md`, `AGENTS.md`, `docs/api.md`, this report.

## Intelligence modules (Emergency, Medicine, Doctor)

Status: implemented and verified on 2026-12-14. The existing Hospital Intelligence, Vault, iCare, and Profile flows were preserved and re-checked.

### Delivered

- **Emergency Intelligence:** consent-gated helper profile, one-click SOS with bounded high-accuracy GPS retry, a low-accuracy network-location fallback, and a five-minute last-known fallback, automatic profile/location/hospital/ambulance processing, an immediately returned 24-hour helper link, public helper view that refreshes every 5 seconds, Twilio Programmable SMS sent only after enrichment and link generation, honest acceptance/delivery status, a manual Retry SMS action with no automatic retries, Google Maps Platform-only hospital lookup (no OSM/Nominatim/Overpass fallback), verified ambulance directory, cancel flow, and call links at all times. There is no manual location input. Activate SOS immediately triggers the browser location permission request and shows an in-app instruction if permission is blocked. After a 60-second GPS collection window, the app falls back to a recent last-known fix or the saved profile city, clearly labelled as approximate.
- **Medicine Intelligence:** live RxNorm/openFDA/DailyMed search with source metadata, search/detail/compare, official NPPA/CDSCO price references, pharmacy lookup, prescription upload to private storage, OCR candidate extraction with confidence, mandatory human review before creating `My Medicines`, reminders with manual taken/skipped acknowledgement, and delete cleanup.
- **Doctor Intelligence:** specialty directory, published-profile search, AI specialty suggestion validated against the approved list with emergency short-circuit, demo/verified/pending labels, clinic map, 14-day availability, appointment requests with conflict prevention, doctor/admin accept/decline, and patient cancellation.
- **Admin workspace:** verification queue, publish/suspend/archive, audited verification decisions, ambulance create/verify/disable, and audit log. Access is controlled by `ADMIN_EMAILS`/`DOCTOR_EMAILS` or an explicit role.
- **Shared foundation:** durable JSON store for the demo, Google Maps service (emergency/pharmacy only), email outbox fallback, roles/admin guard, and audit service.

### Verification

| Check | Result |
| --- | --- |
| API build (`npm --workspace apps/api run build`) | Pass |
| Web typecheck (`npm --workspace apps/web run typecheck`) | Pass |
| Production web build (`npm --workspace apps/web run build`) | Pass, 23 routes including all new pages |
| AI tests (`cd apps/ai-service && .venv/bin/python -m pytest -q`) | 39 passed |
| New-module API smoke (emergency, medicine, doctor, appointments, admin) | 30/30 passed |
| Legacy smoke suite (`scripts/smoke-test.sh`) | 7/7 passed |
| Backend smoke suite (earlier run) | 31/31 passed |
| Isolation/idempotency/admin suite | 32/32 passed after the verification-status fix |
| Browser QA | Dashboard, Emergency SOS + helper view + invalid link, Medicines search/detail/compare/prices, Prescription scanner, My Medicines, Doctors + AI suggestion, Doctor profile + booking, Doctor workspace + admin accept, Admin queue/ambulance/audit, Hospitals, Vault, iCare, Profile all render |
| Vault AI Analyzer (text lab report) | `completed`; OpenRouter decisions model returned 3 findings; document and analysis deleted cleanly |
| iCare attachment chat | `201`; 145 text characters extracted and answered by Gemini; existing text chat still works |

Key checks included: two-user 404 isolation for SOS, prescriptions, and medicines; consent rejection; SOS idempotency; no-location fallback; pending doctors hidden from public search; double-booking blocked with `409`; admin acceptance visible to the patient; verification changes audited; and verified-only ambulance visibility.

### Configuration notes

- `ADMIN_EMAILS=demo@medicare.ai` is set in the local `.env` so the demo account can review the admin workspace. Remove or replace it before production.
- `APP_BASE_URL` is set to the public workspace URL so helper links are usable from a phone.
- Google Maps server key is configured and Places calls succeed when `GOOGLE_MAPS_REFERER` matches the key restrictions. If Google rejects the key, the UI shows an honest unavailable state and hospital search falls back to source-labelled OpenStreetMap data; emergency never falls back to OSM. The browser map still uses OSM tiles because `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is empty.
- Email is not configured; booking and verification messages are written to the demo outbox.
- Twilio Programmable SMS is the emergency helper notification provider. The API sends one SMS per SOS to the saved helper phone with a secure time-limited link, only after enrichment completes. The SMS body includes the patient name, patient call number, secure location/hospital link, and the 108 ambulance fallback.
- Twilio credentials are server-side only. The template defaults are `TWILIO_ENABLED=false` and `TWILIO_DRY_RUN=true`; the local demo `.env` uses `TWILIO_ENABLED=true` with `TWILIO_DRY_RUN=false`, test mode off, and a 3-per-day cap. `npm run test:sms` uses a mocked Twilio client. Provider acceptance is not delivery, and the UI always keeps call links available.
- Live verification on 2026-12-14 sent test SMS through the Twilio trial account to the verified test handset. Twilio reported `delivered`, and the status callback updated each event from queued to delivered. The local demo `.env` uses `TWILIO_ENABLED=true` with `TWILIO_DRY_RUN=false`, test mode off, and a 3-per-day cap. A six-segment body was carrier-filtered with error 30044; the four-line body is two segments and was delivered. A Twilio trial account can send only to verified destination numbers, so verify the helper in the Twilio console before testing a new number.
- The patient My appointments page and navigation entry were removed at the user's request. Booking, doctor decisions, and patient cancellation APIs remain available for compatibility.
- `supabase/migrations/0003_intelligence_modules.sql` provisions the production tables. The current demo uses `apps/api/.data` because the available keys do not allow DDL. The JSON store is durable and owner-scoped; the migration is ready for the SQL editor.
- Doctor demo fixtures are labelled `demo` and cannot be verified. They are interface fixtures only and must not be used for real care. Set `DOCTOR_DEMO_SEED=false` and remove them for production. Ambulance seed records remain labelled and verified-only where applicable.

