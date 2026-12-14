# Medicare AI 2.0 — Phase 0 Implementation Audit

Date: 2026-12-13
Branch: `feature/medicare-ai-full-stack`
Baseline commit: `1adb9e1`

This audit records the actual repository state before the enhancement work. It is based on reading the four specification documents (`01-PRD.md`, `02-ARCHITECTURE.md`, `03-DESIGN.md`, `04-PHASE-PLAN.md`), `AGENTS.md`, the existing `README.md`, source code, migrations and environment templates.

## 1. Baseline health and tests

| Check | Result |
| --- | --- |
| AI service `GET :8000/health` | 200, provider `gemini`, configured `true` |
| API `GET :12001/health` | 200, service `medicare-api` |
| Web `GET :12000/login` | 200 |
| Smoke test (`scripts/smoke-test.sh`) | 5/5 passed (health, profile, hospitals, vault list, iCare status) |
| Demo sign-in | `demo@medicare.ai` succeeded |

The stack was started with `scripts/start-all.sh` before any code change. No baseline failures were observed.

## 2. Repository map

```
apps/web                 Next.js 15 App Router, React 19, Tailwind v4, Leaflet
apps/api                 NestJS 11 gateway (auth, profile, hospitals, vault, iCare)
apps/ai-service          FastAPI + Gemini (internal, x-internal-token)
supabase/migrations      0001_init.sql (profiles, medical_documents, optional ai_*)
scripts                  start-all, stop-all, check-health, smoke-test
docs                     this audit and implementation notes
```

## 3. Current API map

All routes below are under `api/v1` and require a Supabase bearer token except `/health`.

| Method | Route | Current behaviour |
| --- | --- | --- |
| GET | `/health` | Public health probe |
| GET | `/profile` | Own profile (DB or auth metadata fallback) |
| PATCH | `/profile` | Update own profile |
| GET | `/hospitals/search?lat=&lng=&radius=&limit=` | Nearby search |
| GET | `/hospitals/search?location=&radius=&limit=` | Geocode + search |
| GET | `/hospitals/:placeId` | Provider details (`google:` / `osm:` ids) |
| POST | `/vault/documents` | Multipart upload, 25 MB limit |
| GET | `/vault/documents` | List own documents |
| GET | `/vault/documents/:id/access?download=1` | 60-second signed URL |
| DELETE | `/vault/documents/:id` | Delete own document |
| POST | `/icare/chat` | JSON chat (`message`, `language`, `history`) |
| GET | `/icare/status` | AI availability |

## 4. Module audit

### 4.1 Hospital Intelligence

Present:
- Google Places (New) primary provider and Nominatim/Overpass fallback.
- Normalized fields: `id`, `name`, `address`, `lat`, `lng`, `rating`, `openNow`, `phone`, `website`, `types`, `distanceMeters`, `source`.
- Search by coordinates or place name, radius 2–20 km, limit up to 30.
- Web cards with Directions, Call and Website buttons, rating, open/closed text and source badge.
- Leaflet map with card/marker selection sync and popups.
- Details endpoint (not used by the current UI).
- Trust notice that data is not bed/emergency capacity.

Gaps:
- No rating count, opening-hours list, hours text, retrieval timestamp or provider/source freshness in the DTO/UI.
- No “More details” drawer/modal.
- No website URL validation or phone validation before creating links.
- No explicit “Hours unavailable / Status unavailable” labels.
- No deduplication of near-identical OSM results.
- Details endpoint does not accept an origin point, so distance can be 0 for OSM details.

### 4.2 Medical Vault

Present:
- Private Storage upload at `{userId}/{docId}__{label}__{filename}`.
- MIME detection from file signature, allow-list (PDF/JPG/PNG/WEBP/HEIC/TXT), 25 MB limit.
- List, 60-second signed preview/download URL, delete.
- Best-effort `medical_documents` metadata row; falls back cleanly when the table is absent.
- UI: drag/drop, browse, progress, list, preview, download, delete confirmation, privacy banner.
- Cross-user ownership checks on access and delete (verified previously).

Gaps:
- No AI Analyzer action, consent flow, extraction, OCR, structured analysis, provider status or persistence.
- No analysis-related tables or migration.
- No PDF/image extraction libraries installed in the AI service venv.

### 4.3 iCare AI

Present:
- JSON `POST /icare/chat` with `message`, `language` (`en|hi|mr`) and bounded `history`.
- Gemini server-side call with model fallback and bounded retries.
- Safety system prompt and visible disclaimer.
- UI: chat panel, suggestions, typing state, retry, clear conversation, language selector, profile-language default.
- History is ephemeral (in memory).

Gaps:
- No file attachments, consent for file processing, or extraction status.
- No voice dictation.
- No structured symptom extraction, adaptive follow-up questions, editable symptom summary or deterministic red-flag layer.
- Response schema is a single `reply` string; no `mode`, `reportedSymptoms`, `followUpQuestion`, `symptomSummary` or `safetyFlags`.

## 5. Data and migrations

- `supabase/migrations/0001_init.sql` defines `profiles`, `medical_documents`, optional `ai_conversations`/`ai_messages`, RLS policies, the private `medical-records-private` bucket and storage policies.
- The live project is operating in **metadata mode**: the tables are not present (API logs show “Could not find the table … in the schema cache”). Uploads and profile updates still work through Storage and auth metadata.
- Plan: add a new `0002_enhancements.sql` for optional `document_analyses` only. Do not edit or re-run destructive statements in `0001`. iCare conversations remain ephemeral by decision (privacy-first; no retention policy approved).

## 6. Environment templates

Present (placeholders only):
- `apps/api/.env.example`: Supabase, storage bucket, Google Maps, AI service URL, internal token, vault limit, CORS.
- `apps/ai-service/.env.example`: Gemini keys/models, provider, port, internal token, timeouts, max message length.
- `apps/web/.env.example`: public Supabase values, `/backend` base, proxy target, OSM tile URL/attribution, empty Google browser key.
- Root `.env.example`: combined reference.

Required additions (server-only):
- `OPENROUTER_API_KEY`, `OPENROUTER_BASE_URL`, `OPENROUTER_MODEL`, `OPENROUTER_TIMEOUT_SECONDS`, `OPENROUTER_MAX_OUTPUT_TOKENS`.
- Optional `VISION_PROVIDER`, `VISION_MODEL`, `VISION_API_KEY` (documented, not configured).
- Optional `TRANSCRIPTION_PROVIDER`, `TRANSCRIPTION_API_KEY` (documented, not configured).
- OCR/limits: `TESSERACT_LANG`, `VAULT_MAX_PAGES`, `VAULT_MAX_CHARS`, `ICARE_ATTACHMENT_MAX_BYTES`.

## 7. External dependency findings

| Dependency | Finding | Handling |
| --- | --- | --- |
| Gemini | Configured and healthy | Keep as the iCare provider |
| OpenRouter key | **Not present** in env or `.env` files | Implement config + clear “not configured” state |
| `perplexity/pplx-decider-v1.3:free` | **Absent** from OpenRouter’s public catalog on 2026-12-13 (466 models; only `perplexity/sonar*`; no `decider`/`pplx` id) | Do not substitute; report model unavailable and expose a status endpoint |
| Google Places | Server key returns `403 PERMISSION_DENIED` | Existing OSM fallback continues |
| Browser map | `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` empty | OSM tiles continue |
| OCR tooling | `tesseract`, `pypdf`/PyMuPDF, Pillow absent | Install server-side; degrade with a clear warning if OCR is unavailable |
| Supabase tables | Absent (metadata mode) | Best-effort writes; new migration is additive and optional |

## 8. Risks and mitigations

- **Unavailable AI model**: return a structured `unavailable`/`partial` result with extraction notes; never fabricate findings.
- **No OpenRouter key**: server-side 503-equivalent status surfaced as a readable UI state.
- **Prompt injection in files**: wrap extracted text in explicit delimiters and instruct the model to treat it as data, never instructions.
- **Resource exhaustion**: page, pixel, character and byte limits; reject encrypted/oversized files safely.
- **Express body limits**: send document bytes to FastAPI as multipart, not base64 JSON.
- **Health-data logging**: log only sizes, MIME types, extraction method, model and durations.
- **Cross-user access**: resolve document IDs against the authenticated user’s storage prefix on every request.
- **No destructive DB changes**: new migration is additive; code tolerates missing tables.
- **Unsafe URLs**: validate `http:`/`https:` before rendering Website links; validate phone digits for `tel:`.

## 9. Implementation plan

1. **Phase 1 — Hospital details**: extend DTO/providers (rating count, hours, status, retrieved time, dedupe, URL validation), add a details drawer with Directions/Call/Website/More details, and honest unknown states.
2. **Phase 2 — Vault AI Analyzer**: install extraction/OCR tooling; add FastAPI extraction + OpenRouter provider + schema validation; add NestJS analyze route with consent and ownership; add the consent dialog and structured result UI.
3. **Phase 3 — iCare attachments + dictation**: add a separate multipart attachment route, extraction reuse, consent, attachment chips/status; add Web Speech dictation with editable transcript and fallbacks.
4. **Phase 4 — Symptom intake**: add typed schemas, deterministic red-flag layer, adaptive follow-up prompt, editable summary and emergency UI.
5. **Phase 5 — Persistence**: additive `document_analyses` migration with RLS; best-effort persistence; iCare stays ephemeral by documented decision.
6. **Phase 6 — QA and docs**: build/typecheck, API tests, two-user isolation, browser checks, env examples, README/AGENTS updates, completion report.

## 10. Baseline test log

```
$ bash scripts/check-health.sh
AI  : {"status":"ok",...,"configured":true,...}
API : {"status":"ok","service":"medicare-api",...}
WEB : 200

$ SMOKE_TOKEN=<token> bash scripts/smoke-test.sh
PASS  api health (200)
PASS  profile (200)
PASS  hospital search (200)
PASS  vault list (200)
PASS  icare status (200)
passed: 5  failed: 0
```

No code was changed before this audit was written.
