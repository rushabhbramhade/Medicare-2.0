"""Medicare AI - iCare AI service (FastAPI + Gemini).

This service is internal: it is called by the NestJS API over the private
network and guarded by a shared internal token. The Gemini key never leaves
the server.
"""
from __future__ import annotations

import logging
import secrets
import time
import uuid

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse

from .config import get_settings
from .gemini_client import GeminiClient, GeminiError
from .models import ChatRequest, ChatResponse, HealthResponse
from .prompts import SAFETY_NOTICE, build_system_prompt

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("icare")

settings = get_settings()
client = GeminiClient(settings)
app = FastAPI(title="Medicare AI - iCare AI service", version="1.0.0")


def require_internal_token(x_internal_token: str | None = Header(default=None)) -> None:
    expected = settings.internal_service_token
    if not expected:
        raise HTTPException(status_code=503, detail="AI service is not configured with an internal token.")
    if not x_internal_token or not secrets.compare_digest(x_internal_token, expected):
        raise HTTPException(status_code=401, detail="Invalid internal service token.")


@app.exception_handler(GeminiError)
async def gemini_error_handler(_: Request, exc: GeminiError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": {"code": exc.code, "message": exc.message}},
    )


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    return HealthResponse(
        status="ok",
        service="icare-ai",
        provider=settings.ai_provider,
        configured=bool(settings.api_key),
        models=settings.model_candidates,
    )


@app.post("/chat", response_model=ChatResponse, dependencies=[Depends(require_internal_token)])
async def chat(payload: ChatRequest) -> ChatResponse:
    message = payload.message.strip()
    if not message:
        raise HTTPException(status_code=422, detail="Message must not be empty.")
    if len(message) > settings.max_message_length:
        raise HTTPException(
            status_code=422,
            detail=f"Message is too long (max {settings.max_message_length} characters).",
        )

    request_id = uuid.uuid4().hex
    started = time.perf_counter()

    history = [{"role": turn.role, "content": turn.content} for turn in payload.history]
    system_prompt = build_system_prompt(payload.language)

    try:
        reply, model = await client.generate(
            system_prompt=system_prompt,
            history=history,
            message=message,
        )
    except GeminiError:
        raise
    except Exception as exc:  # pragma: no cover - defensive
        logger.exception("unexpected AI error request_id=%s", request_id)
        raise GeminiError("The AI service hit an unexpected error. Please try again.") from exc

    latency_ms = int((time.perf_counter() - started) * 1000)
    logger.info("icare request_id=%s model=%s lang=%s latency_ms=%s", request_id, model, payload.language, latency_ms)

    return ChatResponse(
        reply=reply,
        model=model,
        provider=settings.ai_provider,
        language=payload.language,
        request_id=request_id,
        latency_ms=latency_ms,
        safety_notice=SAFETY_NOTICE,
    )
