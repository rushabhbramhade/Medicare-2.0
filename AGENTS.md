# Medicare AI — repository notes

Persistent context for future agent sessions. Keep it short and factual.

## What this is
Patient healthcare web app: Login/Sign Up → Dashboard → Emergency SOS, Hospital Intelligence, Medicine Intelligence, Doctor Intelligence, Appointments, Medical Vault, iCare AI, Profile. Admins also see an Admin workspace. **No public landing page.**

## Layout
- `apps/web` — Next.js 15 App Router, React 19, Tailwind v4, Leaflet.
- `apps/api` — NestJS 11 gateway: Supabase JWT auth, profile, hospitals, vault, iCare proxy, emergency, medicine, doctor, appointments, admin.
- `apps/ai-service` — FastAPI + Gemini, internal-only (`x-internal-token`).
- `supabase/migrations/0001_init.sql` — schema, RLS, private bucket policies.
- `supabase/migrations/0002_enhancements.sql` — `document_analyses`, RLS, and the private `medical-analyses-private` bucket.
- `supabase/migrations/0003_intelligence_modules.sql` — emergency, medicine, doctor, appointment, and audit tables.
- `supabase/migrations/0004_source_provenance.sql` — source provenance, provider schedules, verification scope, medicine source metadata.
- `apps/api/.data` — durable owner-scoped JSON store used by the intelligence modules until `0003` is applied.

## Ports
- web `12000`, API `12001`, AI `8000`.

## Commands
```bash
npm install
cd apps/ai-service && uv venv .venv && uv pip install -r requirements.txt && cd ../..
npm run build
bash scripts/start-all.sh      # logs in .run/
bash scripts/check-health.sh
bash scripts/stop-all.sh
```
Dev: `npm run dev` (API+web) plus uvicorn for the AI service.
Tests: `cd apps/ai-service && .venv/bin/python -m pytest -q` (29 unit tests); `SMOKE_TOKEN="<token>" bash scripts/smoke-test.sh` (legacy 7 API checks); `SMOKE_TOKEN="<token>" bash scripts/test-intelligence.sh` (read-only intelligence checks); `npm --workspace apps/web run typecheck`; `npm --workspace apps/api run build`; `npm --workspace apps/web run build`.

## Architecture decisions
- The browser calls same-origin `/backend/*`; `next.config.ts` rewrites it to `http://localhost:12001/api/v1/*`.
- The API verifies the Supabase access token on every protected route. Identity comes from the token, never from request bodies.
- FastAPI is not public; the API calls it with `INTERNAL_SERVICE_TOKEN`.
- Supabase SQL tables are **not created** on the current project. Profile data falls back to `user_metadata`; vault listing falls back to Storage objects. `0002_enhancements.sql` is also not applied, so analyses use the private `medical-analyses-private` bucket. Applying the migrations enables `profiles`, `medical_documents`, and `document_analyses`.
- Vault objects live at `{userId}/...` in the private `medical-records-private` bucket; signed URLs expire in 60s.
- Analysis JSON lives at `{userId}/{documentId}/...` in the private `medical-analyses-private` bucket. `GET .../analyses` merges `document_analyses` and storage by id; deleting a document removes both. The bucket has no authenticated policies; only the service role can read it.
- Gemini client retries 429/5xx/timeouts, rejects malformed JSON as `provider_error`, and falls back across configured models.
- Hospital provider order: Google Places (New) → Nominatim → Overpass. The supplied Google key returns `403 PERMISSION_DENIED` for Places, so the general Hospital Intelligence page normally uses OSM. Nominatim is the fast search path; Overpass is used only as an empty-result fallback and for details enrichment (single element, 5s budget). Search resolves an exact healthcare geocode (for example `Asian Heart Institute`) and puts it first at 0 m. Emergency hospital lookup is Google-only and shows an honest unavailable state when the key is rejected.
- Browser map uses OSM tiles; `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is empty.
- PharmEasy search HTML uses `medicineName`/`productName` card classes and `/online-medicine-order/...` hrefs. The adapter is server-side only; keep the browser UA, 30-minute cache, and rate limiter. Product prices and stock can change, so the UI labels these as retail listings, not clinical references.
- Scanned images and scanned PDFs require the system `tesseract` binary plus `poppler-utils`; `scripts/install-ocr.sh` installs them. The AI status endpoint reports `ocrAvailable`, and the Vault UI only shows the OCR warning when it is false. Text PDFs and TXT files work without OCR.
- iCare chat history is in-memory only (cleared on refresh).
- Symptom intake returns rules-based follow-ups, then asks Gemini for 3-5 next steps on the final turn (`nextStepsSource: ai`), falling back to rules if the provider fails. The final summary and next steps are seeded into the iCare chat as a user/assistant pair so the patient can continue the conversation.
- The appointments UI was removed (nav, dashboard card, page, and doctor booking card). Backend appointment routes remain for API compatibility.
- Supabase email confirmation is ON; new signups must confirm before login.
- Intelligence modules use `JsonStoreService` under `apps/api/.data` (atomic temp-write, owner-scoped keys) because the current Supabase keys cannot run DDL. `0003_intelligence_modules.sql` mirrors the same entities for production.
- Emergency hospital and pharmacy lookup use Google Maps Platform only. There is deliberately no OSM/Nominatim/Overpass fallback in emergency. The supplied server key currently returns `403`, so the UI shows an honest unavailable state and a Google Maps link.
- Emergency helper tokens are random 32-byte values; only a SHA-256 hash and a 24-hour expiry are stored. The public helper route is outside the `(app)` auth layout and returns limited fields only.
- SOS creates the event before asking for location, uses an `Idempotency-Key` window, and reports `NOT_CONFIGURED` unless FCM credentials exist. It never claims dispatch.
- Email uses `EmailService`: SMTP when configured, otherwise a durable local outbox. Booking and verification responses expose `emailStatus` so the UI does not claim delivery.
- Admin access is email-based (`ADMIN_EMAILS`) or role-based; doctor console access is `DOCTOR_EMAILS`/role-based. Admin decisions are audited.
- Provider profile updates may omit the registration number; the API keeps the existing hash and mask so editing a bio or clinic does not require re-entering a credential.
- Doctor profiles are published only after a reviewer records an official source, reference, and check date. Demo doctor fixtures and demo slots were removed; an empty directory is expected until a provider onboards. Weekly schedule rules and exceptions generate slots in the clinic timezone; one active request is allowed per slot. HPR/UHI are credential-gated adapter boundaries; NMR is manual-review only. The patient doctor page hides the HPR/UHI status cards and does not render an empty participating-provider card when there are no published providers.
- Medicine search is live against a PharmEasy product search plus RxNav/RxNorm, openFDA, and DailyMed; results carry source/retrieval metadata. PharmEasy results include the real product URL, pack size, manufacturer, MRP, price, and image. The product payload is encoded into the record id, so detail pages work after restart without scraping again. NPPA is link-only. There is no demo medicine catalogue. Prescriptions are stored in the private `medical-records-private` bucket under `prescriptions/{userId}/...`; extracted candidates are never saved as medicines until the user explicitly reviews and confirms each one (`reviewed: true` is required).
- Medicine pharmacy search accepts `lat`/`lng` or `city`. City search geocodes with Nominatim, then uses Google Places; if Google fails or returns only veterinary clinics, it falls back to Nominatim `pharmacy in <city>` and finally Overpass. The prices page keeps location optional, so a denied browser permission is an informational notice rather than an error.

## Gotchas
- `next start` spawns a separate `next-server` process; `scripts/start-all.sh` records that PID and `stop-all.sh` also stops it. Killing only the launcher leaves port 12000 bound.
- Middleware matcher excludes `backend`; do not remove that exclusion or every proxied API call pays for a Supabase `getUser`.
- Tailwind v4 design tokens are declared in `apps/web/src/app/globals.css` under `@theme` (`bg-teal`, `text-navy`, `bg-page`, etc.). Use those, not raw hex.
- Next 15: `cookies()` is async; Supabase server client awaits it.
- The API uses the service-role key, so it enforces ownership explicitly; RLS is defense-in-depth.
- Never put `SUPABASE_SERVICE_ROLE_KEY` or the Gemini key in `apps/web` env or client code.
- `.data` must stay git-ignored. It contains user profiles, events, medicines, appointments, and outbox messages; do not commit it. Delete test records after API verification so the shipped state has no fixture providers or appointments.
- `APP_BASE_URL` controls the host in helper links. If it is wrong, the copied link points to the wrong origin even though the token is valid.
- The public helper route is `/emergency/helper/[token]`; it is intentionally outside `(app)` so a helper does not need an account. Do not move it under the authenticated layout.
- `window.confirm` is used for destructive actions in several pages. Browser automation may auto-dismiss it; use the API for scripted cleanup.
- The local `.env` sets `ADMIN_EMAILS=demo@medicare.ai`. Remove it (or use a dedicated admin account) before production.
- `0003_intelligence_modules.sql` is not applied to the current Supabase project; the JSON store is the active backend. Applying it does not automatically switch the API to SQL yet; the schema is ready for that migration.

## Demo accounts (dev only)
`demo@medicare.ai` / `Medicare@123` (local admin via `ADMIN_EMAILS`), `demo2@medicare.ai` / `Medicare@123` (email-confirmed). Remove before production.

## Verification
`SMOKE_TOKEN="<token>" bash scripts/smoke-test.sh` plus `cd apps/ai-service && .venv/bin/python -m pytest -q` (39 tests), `npm --workspace apps/web run typecheck`, `npm --workspace apps/api run build`, and `npm --workspace apps/web run build`. Manual E2E covers auth, profile, hospitals, vault, iCare, emergency SOS/helper/invalid link, medicine search/detail/compare/prices/scanner/my medicines, doctor search/AI suggestion/profile, admin queue/ambulance/audit, and cross-user 404 isolation. See `docs/completion-report.md`; API routes are in `docs/api.md`.
