# Medicare AI

Medicare AI is a patient healthcare web application with four modules — **Hospital Intelligence**, **Medical Vault**, **iCare AI** and **User Profile** — behind Supabase authentication.

There is **no public landing page**. Unauthenticated visitors start at **Login / Sign Up**; a successful sign-in opens the **Dashboard**.

## Stack

| Layer | Technology |
| --- | --- |
| Web | Next.js 15 (App Router), React 19, Tailwind CSS v4, Leaflet / react-leaflet |
| API gateway | NestJS 11, class-validator, `@supabase/supabase-js` |
| AI service | FastAPI, httpx, Gemini (`gemini-flash-lite-latest` with model fallback) |
| Identity / storage | Supabase Auth + private Supabase Storage |
| Hospital data | Google Places (New) when available, OpenStreetMap fallback (Nominatim + Overpass) |

## Monorepo layout

```
apps/web            Next.js frontend (auth pages, app shell, all module screens)
apps/api            NestJS API: auth guard, profile, hospitals, vault, iCare proxy
apps/ai-service     FastAPI + Gemini service (internal, token-protected)
supabase/migrations SQL schema, RLS policies and private storage policies
scripts/            start-all, stop-all, check-health, smoke-test helpers
```

## Features

### Authentication
- Email/password sign-up and sign-in through Supabase Auth.
- Session restore via SSR cookies and middleware; protected routes redirect to `/login`.
- Logout clears the session and returns to Login.
- Password-reset request plus a set-new-password screen (recovery callback).
- Root route redirects to Login or Dashboard — no marketing page.

### Hospital Intelligence
- “Use my location” (browser permission requested only after a user action) or manual location search.
- Radius selector, result list with distance, rating/open status when returned, phone/website.
- Interactive Leaflet map; selecting a card highlights its marker and vice versa.
- Directions action opens Google Maps directions for the selected coordinates.
- Trust notice: place data is not verified bed/clinical availability.
- Google Places primary → OpenStreetMap fallback when Google is unavailable.

### Medical Vault
- Drag/drop or browse upload with progress, success and error states.
- Allow-list (PDF, JPG, PNG, WEBP, HEIC, TXT) and 25 MB limit, validated on both client and server.
- User-scoped private Storage paths (`{userId}/...`), short-lived signed URLs for preview/download.
- Document list with preview, download and delete (confirmation dialog).
- Cross-user access is denied; verified with two accounts.

### iCare AI
- Chat UI with speaker labels, typing state, retry, clear conversation and English/Hindi/Marathi selector.
- Gemini called server-side only; the API key never reaches the browser.
- Safety system prompt plus a visible disclaimer; no diagnosis or prescription claims.
- Model fallback and safe error messages on timeout/quota failures.
- Default language follows the profile preference.

### Profile
- Email read-only; editable full name, optional phone/city, preferred language and avatar URL.
- Save with success/validation feedback and Cancel to restore last saved values.
- Persists to auth metadata today; persists to the `profiles` table once the migration is applied.

## Quick start

Prerequisites: Node.js 20+, npm, Python 3.11+ and `uv` (or plain `venv`/`pip`).

```bash
# 1. Install Node dependencies (workspaces)
npm install

# 2. AI service virtualenv
cd apps/ai-service
uv venv .venv
uv pip install -r requirements.txt
cd ../..

# 3. Build both Node apps
npm run build

# 4. Start the full stack (AI 8000, API 12001, web 12000)
bash scripts/start-all.sh

# 5. Check health
bash scripts/check-health.sh
```

Open **http://localhost:12000**. The root redirects to `/login`.

To stop everything: `bash scripts/stop-all.sh`.

### Development mode

```bash
npm run dev          # NestJS (watch) + Next.js dev server
# in another terminal:
cd apps/ai-service && . .venv/bin/activate && uvicorn app.main:app --reload --port 8000
```

### Ports

| Service | Port | Notes |
| --- | --- | --- |
| Web | 12000 | Browser entry point |
| API | 12001 | Reached by the browser through the Next rewrite `/backend/*` |
| AI service | 8000 | Internal only, protected by `INTERNAL_SERVICE_TOKEN` |

## Demo accounts (development only)

| Email | Password |
| --- | --- |
| `demo@medicare.ai` | `Medicare@123` |
| `demo2@medicare.ai` | `Medicare@123` |

Both were created and email-confirmed for end-to-end verification. **Remove them before any real deployment.**

New sign-ups go through Supabase email confirmation (confirmation is enabled on the project), so the UI shows a “Check your email” step. To confirm a test user quickly, confirm it in the Supabase dashboard or via the Admin API.

## Environment variables

Real values live in git-ignored `.env` files. Templates are committed as `.env.example`.

| File | Key variables |
| --- | --- |
| `apps/web/.env.local` | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_API_BASE=/backend`, `API_PROXY_TARGET=http://localhost:12001`, `NEXT_PUBLIC_MAP_TILE_URL`, `NEXT_PUBLIC_MAP_ATTRIBUTION`, `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` |
| `apps/api/.env` | `PORT=12001`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_STORAGE_BUCKET`, `GOOGLE_MAPS_SERVER_API_KEY`, `GOOGLE_MAPS_REGION`, `GOOGLE_MAPS_LANGUAGE`, `AI_SERVICE_URL`, `INTERNAL_SERVICE_TOKEN`, `VAULT_MAX_BYTES`, `CORS_ORIGINS` |
| `apps/ai-service/.env` | `GEMINI_API_KEY`, `AI_API_KEY`, `GEMINI_CHAT_MODEL`, `GEMINI_LIGHT_MODEL`, `AI_PROVIDER`, `AI_SERVICE_PORT`, `INTERNAL_SERVICE_TOKEN`, `REQUEST_TIMEOUT_SECONDS`, `MAX_MESSAGE_LENGTH` |

`SUPABASE_SERVICE_ROLE_KEY` and the Gemini key are **server-only**. The browser only receives the publishable Supabase key and the OSM tile URL.

## API reference

All protected routes require `Authorization: Bearer <supabase-access-token>`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Public health probe |
| GET | `/api/v1/profile` | Read own profile |
| PATCH | `/api/v1/profile` | Update own profile |
| GET | `/api/v1/hospitals/search?lat=&lng=&radius=&limit=` | Search near coordinates |
| GET | `/api/v1/hospitals/search?location=&radius=&limit=` | Geocode and search |
| POST | `/api/v1/vault/documents` | Multipart upload (`file`, optional `label`) |
| GET | `/api/v1/vault/documents` | List own documents |
| GET | `/api/v1/vault/documents/:id/access?download=1` | Short-lived signed URL |
| DELETE | `/api/v1/vault/documents/:id` | Delete own document |
| POST | `/api/v1/icare/chat` | `{ message, language, history }` |
| GET | `/api/v1/icare/status` | AI availability |

The AI service exposes `GET /health` and `POST /chat`; both require the `x-internal-token` header and are not publicly exposed.

## Supabase

The app works in two modes:

1. **Metadata mode (current).** No SQL tables are required. Profile fields are stored in Supabase Auth `user_metadata`; the vault lists objects from private Storage. This is why the app is fully usable on the current project, where the tables have not been created.
2. **Database mode.** Apply `supabase/migrations/0001_init.sql` in the Supabase SQL editor (or `supabase db push`). It creates:
   - `profiles` (one row per auth user, RLS owner-only, auto-created by trigger)
   - `medical_documents` (metadata only; binaries stay in Storage)
   - optional `ai_conversations` / `ai_messages` tables (unused by the MVP)
   - the private `medical-records-private` bucket (25 MB, MIME allow-list) and owner-scoped storage policies

Because the API uses the service-role key, it enforces ownership explicitly by user id; RLS is defense-in-depth for any direct client access.

## Google Maps and OpenStreetMap

- The provided server key is referer-restricted and Google Places API (New) currently returns `403 PERMISSION_DENIED`, so hospital search automatically falls back to OpenStreetMap. This is expected and handled gracefully.
- The browser map uses OpenStreetMap tiles because `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is empty.
- To enable Google: create a **browser-restricted** key with Maps JavaScript API + Places API (New), set `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`; use a **server** key with Places API (New) for `GOOGLE_MAPS_SERVER_API_KEY`. No code change is needed — the provider already prefers Google and falls back to OSM.
- OSM data can be incomplete. The UI never claims live bed availability or clinical capacity.

## Security notes

- Supabase JWT is verified on every protected API route; identity is derived from the verified token, never from request body ids.
- Vault objects use `{userId}/...` paths and short-lived signed URLs (60 seconds).
- The FastAPI service requires a shared internal token and is not exposed to the browser.
- The Gemini key and Supabase service-role key never enter the client bundle.
- CORS is restricted by `CORS_ORIGINS`; the browser normally uses the same-origin `/backend` rewrite.
- No automatic Vault → AI flow: documents are not sent to iCare AI.

## Verification performed

The running stack was exercised end to end:

- Login page, sign-up page and protected-route redirect (307 → `/login?next=/dashboard`).
- Demo sign-in in a real browser; Dashboard rendered with the user’s name and module cards.
- Profile GET/PATCH (metadata persistence), invalid/missing token rejection (401).
- Hospital search by coordinates and by place name; 20 real Mumbai results from OSM; interactive map markers and directions links.
- Vault upload (201), list, signed access URL, byte-identical download, delete, and empty list afterwards.
- Cross-user isolation: a second account could not list, read or delete the first account’s document (404).
- Unsupported file type rejected (400).
- iCare AI chat returned a Gemini response in the UI (model `gemini-flash-lite-latest`) and via the API.
- Next.js `/backend/*` proxy POST/GET verified.

Use `scripts/smoke-test.sh` for a quick non-destructive check (see below).

## Scripts

| Script | Purpose |
| --- | --- |
| `scripts/start-all.sh` | Start AI, API and web in the background; logs in `.run/` |
| `scripts/stop-all.sh` | Stop the three services |
| `scripts/check-health.sh` | Print AI/API/web health |
| `scripts/smoke-test.sh` | Non-destructive API smoke test; needs `SMOKE_TOKEN` |

```bash
SMOKE_TOKEN="<supabase-access-token>" bash scripts/smoke-test.sh
```

## Known limitations

- No public landing page — intentional product rule.
- Chat history is ephemeral (in memory); refreshing clears the conversation.
- OCR and AI report explanation (Phase 4B) are not implemented.
- Google Places is currently unavailable with the supplied key; OSM fallback is used.
- New sign-ups require email confirmation on the current Supabase project.
- SQL tables are not applied yet; the app runs in metadata mode until the migration is run.
- Profile avatar is a URL field, not a file upload.
- There is no automated test suite; verification is scripted/manual (see above).

## Phase plan mapping

| Phase | Scope | Status |
| --- | --- | --- |
| 0 | Scope, repository, env templates, architecture | Done |
| 1 | Authentication, route protection, JWT-protected API | Done |
| 2 | App shell, Dashboard, Profile | Done |
| 3 | Hospital Intelligence (location, list, map, directions) | Done (OSM fallback active) |
| 4 | Medical Vault (private upload, metadata, signed access, delete) | Done |
| 5 | iCare AI (chat UI, Gemini, safety, errors) | Done |
| 6 | Integration, security, responsive QA, release docs | Done (manual/scripted QA) |

## Troubleshooting

- **`EADDRINUSE`** — a previous server is still bound. Use `bash scripts/stop-all.sh`; if needed, stop the `next-server` process shown by `ps -eo pid,cmd | grep next-server`.
- **Hospital search returns OSM results** — expected while Google Places returns 403. See the Maps section.
- **Gemini 503 / high demand** — the AI service retries and falls back across configured models; retry from the chat UI if needed.
- **Sign-up cannot sign in** — confirm the email first (confirmation is enabled), or confirm the user in Supabase.
- **Vault “table unavailable” debug logs** — expected in metadata mode; uploads still work through Storage.
