# iCare AI service (FastAPI + Gemini)

Internal service that the NestJS API calls to generate iCare AI responses.
It is guarded by the shared `INTERNAL_SERVICE_TOKEN` and keeps the Gemini key
server-side.

## Run

```bash
cd apps/ai-service
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

## Endpoints

- `GET /health` - liveness + whether a Gemini key is configured.
- `POST /chat` - requires header `x-internal-token`. Body:
  ```json
  { "message": "How can I prevent dehydration?", "language": "en", "history": [] }
  ```

The service tries `GEMINI_CHAT_MODEL`, then `GEMINI_LIGHT_MODEL`, then other
Gemini flash models, retrying transient `429/503` responses.
