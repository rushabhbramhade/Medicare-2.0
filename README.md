# Medicare AI 2.0

Patient healthcare web app with Emergency SOS, Hospital Intelligence, Medicine Intelligence, Doctor Intelligence, Medical Vault, iCare AI, and Profile. Admins also get an Admin workspace. There is no public landing page.

**Full documentation:** [`docs/PROJECT.md`](docs/PROJECT.md) — architecture, modules, data sources, emergency SMS, API reference, environment variables, migrations, run/test commands, security, verification status, and known limitations.

## Stack

- Web: Next.js 15 on `http://localhost:12000`
- API: NestJS 11 on `http://localhost:12001/api/v1`
- AI: FastAPI + Gemini/OpenRouter on `http://localhost:8000` (internal only)
- Data: Supabase Auth/Storage plus the durable JSON store at `apps/api/.data`

## Quick start

```bash
npm install
bash scripts/install-ocr.sh
cd apps/ai-service && uv venv .venv && uv pip install -r requirements.txt && cd ../..
npm run build
bash scripts/start-all.sh
bash scripts/check-health.sh
```

Copy the `.env.example` files into `apps/api/.env`, `apps/ai-service/.env`, and `apps/web/.env.local` and fill the values. Never commit real secrets.

Apply `supabase/migrations/*.sql` in order in the Supabase SQL editor. The intelligence modules also run without DDL by using `apps/api/.data`.

## Tests

```bash
cd apps/ai-service && .venv/bin/python -m pytest -q
SMOKE_TOKEN="<supabase-access-token>" bash scripts/smoke-test.sh
SMOKE_TOKEN="<supabase-access-token>" bash scripts/test-intelligence.sh
npm --workspace apps/web run typecheck
npm --workspace apps/api run build
npm --workspace apps/web run build
npm run test:sms
```

## Demo accounts (dev only)

- `demo@medicare.ai` / `Medicare@123` — local admin via `ADMIN_EMAILS`
- `demo2@medicare.ai` / `Medicare@123` — email-confirmed patient

Remove both before production.
