# Medicare AI — repository notes

Persistent context for future agent sessions. Keep it short and factual.

## What this is
Patient healthcare web app: Login/Sign Up → Dashboard → Hospital Intelligence, Medical Vault, iCare AI, Profile. **No public landing page.**

## Layout
- `apps/web` — Next.js 15 App Router, React 19, Tailwind v4, Leaflet.
- `apps/api` — NestJS 11 gateway: Supabase JWT auth, profile, hospitals, vault, iCare proxy.
- `apps/ai-service` — FastAPI + Gemini, internal-only (`x-internal-token`).
- `supabase/migrations/0001_init.sql` — schema, RLS, private bucket policies.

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

## Architecture decisions
- The browser calls same-origin `/backend/*`; `next.config.ts` rewrites it to `http://localhost:12001/api/v1/*`.
- The API verifies the Supabase access token on every protected route. Identity comes from the token, never from request bodies.
- FastAPI is not public; the API calls it with `INTERNAL_SERVICE_TOKEN`.
- Supabase SQL tables are **not created** on the current project. Profile data falls back to `user_metadata`; vault listing falls back to Storage objects. Applying the migration enables `profiles` + `medical_documents`.
- Vault objects live at `{userId}/...` in the private `medical-records-private` bucket; signed URLs expire in 60s.
- Hospital provider order: Google Places (New) → Nominatim → Overpass. The supplied Google server key returns 403, so OSM is normally used.
- Browser map uses OSM tiles; `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is empty.
- iCare chat history is in-memory only (cleared on refresh).
- Supabase email confirmation is ON; new signups must confirm before login.

## Gotchas
- `next start` spawns a separate `next-server` process; `scripts/start-all.sh` records that PID and `stop-all.sh` also stops it. Killing only the launcher leaves port 12000 bound.
- Middleware matcher excludes `backend`; do not remove that exclusion or every proxied API call pays for a Supabase `getUser`.
- Tailwind v4 design tokens are declared in `apps/web/src/app/globals.css` under `@theme` (`bg-teal`, `text-navy`, `bg-page`, etc.). Use those, not raw hex.
- Next 15: `cookies()` is async; Supabase server client awaits it.
- The API uses the service-role key, so it enforces ownership explicitly; RLS is defense-in-depth.
- Never put `SUPABASE_SERVICE_ROLE_KEY` or the Gemini key in `apps/web` env or client code.

## Demo accounts (dev only)
`demo@medicare.ai` / `Medicare@123`, `demo2@medicare.ai` / `Medicare@123` (email-confirmed). Remove before production.

## Verification
`SMOKE_TOKEN="<token>" bash scripts/smoke-test.sh`. Manual E2E already covers auth, profile, hospitals (map), vault upload/download/delete, cross-user 404s, and Gemini chat.
