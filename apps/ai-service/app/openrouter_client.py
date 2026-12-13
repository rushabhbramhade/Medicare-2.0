"""Server-side OpenRouter chat-completions client for the Vault analyzer.

Only this service holds the OpenRouter key. The requested text model is used
exactly as configured; there is no silent model substitution.
"""
from __future__ import annotations

import logging
import time

import httpx

from .config import Settings

logger = logging.getLogger("vault.openrouter")

_MODEL_CACHE: tuple[float, bool | None] | None = None
_MODEL_CACHE_TTL_SECONDS = 600


class OpenRouterError(Exception):
    def __init__(self, message: str, *, code: str = "provider_error", status_code: int = 502):
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code


class OpenRouterClient:
    def __init__(self, settings: Settings):
        self._settings = settings

    @property
    def configured(self) -> bool:
        return bool(self._settings.openrouter_api_key)

    async def decide(self, *, state: str, questions: dict) -> dict:
        """Call OpenRouter's decisions endpoint.

        The requested `perplexity/pplx-decider-v1.3:free` model is a decisions
        model: it answers typed questions (choice/score/noul/box) about a state
        and does not generate free-form chat text.
        """
        if not self.configured:
            raise OpenRouterError(
                "The Vault AI Analyzer is not configured with an OpenRouter API key.",
                code="not_configured",
                status_code=503,
            )

        body = {
            "model": self._settings.openrouter_model,
            "state": state,
            "questions": questions,
        }
        headers = {
            "Authorization": f"Bearer {self._settings.openrouter_api_key}",
            "Content-Type": "application/json",
            "HTTP-Referer": "https://medicare.ai",
            "X-Title": "Medicare AI",
        }

        try:
            async with httpx.AsyncClient(timeout=self._settings.openrouter_timeout_seconds) as client:
                response = await client.post(
                    self._settings.openrouter_decisions_url,
                    json=body,
                    headers=headers,
                )
        except httpx.TimeoutException as exc:
            raise OpenRouterError(
                "The AI provider timed out. Please try again.",
                code="timeout",
                status_code=504,
            ) from exc
        except httpx.HTTPError as exc:
            raise OpenRouterError(
                "The AI provider could not be reached. Please try again.",
                code="transport_error",
                status_code=502,
            ) from exc

        if response.status_code in (401, 403):
            raise OpenRouterError(
                "The AI provider rejected the configured credentials.",
                code="auth_error",
                status_code=502,
            )
        if response.status_code == 404:
            raise OpenRouterError(
                "The configured AI decisions endpoint was not found.",
                code="endpoint_unavailable",
                status_code=502,
            )
        if response.status_code == 429:
            raise OpenRouterError(
                "The AI provider is rate-limited right now. Please try again later.",
                code="rate_limited",
                status_code=429,
            )
        if response.status_code >= 400:
            detail = ""
            try:
                payload = response.json()
                error = payload.get("error") if isinstance(payload, dict) else None
                detail = str(error.get("message") if isinstance(error, dict) else error or "")
            except Exception:
                detail = ""
            lowered = detail.lower()
            code = "provider_error"
            if "model" in lowered and ("not found" in lowered or "not available" in lowered):
                code = "model_unavailable"
            elif "invalid" in lowered:
                code = "invalid_request"
            raise OpenRouterError(
                "The AI provider could not complete the decision request.",
                code=code,
                status_code=502,
            )

        try:
            data = response.json()
        except Exception as exc:
            raise OpenRouterError(
                "The AI provider returned an unreadable decisions response.",
                code="invalid_response",
                status_code=502,
            ) from exc

        answers = data.get("answers") if isinstance(data, dict) else None
        if not isinstance(answers, dict):
            raise OpenRouterError(
                "The AI provider returned no decisions.",
                code="empty_response",
                status_code=502,
            )
        return answers

    async def complete(self, *, system_prompt: str, user_prompt: str) -> str:
        if not self.configured:
            raise OpenRouterError(
                "The Vault AI Analyzer is not configured with an OpenRouter API key.",
                code="not_configured",
                status_code=503,
            )

        base = self._settings.openrouter_base_url.rstrip("/")
        body = {
            "model": self._settings.openrouter_model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": 0.2,
            "max_tokens": self._settings.openrouter_max_output_tokens,
        }
        headers = {
            "Authorization": f"Bearer {self._settings.openrouter_api_key}",
            "Content-Type": "application/json",
            "HTTP-Referer": "https://medicare.ai",
            "X-Title": "Medicare AI",
        }

        try:
            async with httpx.AsyncClient(timeout=self._settings.openrouter_timeout_seconds) as client:
                response = await client.post(f"{base}/chat/completions", json=body, headers=headers)
        except httpx.TimeoutException as exc:
            raise OpenRouterError(
                "The AI provider timed out. Please try again.",
                code="timeout",
                status_code=504,
            ) from exc
        except httpx.HTTPError as exc:
            raise OpenRouterError(
                "The AI provider could not be reached. Please try again.",
                code="transport_error",
                status_code=502,
            ) from exc

        if response.status_code in (401, 403):
            raise OpenRouterError(
                "The AI provider rejected the configured credentials.",
                code="auth_error",
                status_code=502,
            )
        if response.status_code == 404:
            raise OpenRouterError(
                "The configured AI model is not available from the provider.",
                code="model_unavailable",
                status_code=502,
            )
        if response.status_code == 429:
            raise OpenRouterError(
                "The AI provider is rate-limited right now. Please try again later.",
                code="rate_limited",
                status_code=429,
            )
        if response.status_code >= 400:
            detail = ""
            try:
                detail = str((response.json().get("error") or {}).get("message") or "")
            except Exception:
                detail = ""
            lowered = detail.lower()
            code = "provider_error"
            if "model" in lowered and ("not found" in lowered or "not available" in lowered or "no endpoints" in lowered):
                code = "model_unavailable"
            raise OpenRouterError(
                "The AI provider returned an error. Please try again later.",
                code=code,
                status_code=502,
            )

        try:
            data = response.json()
        except Exception as exc:
            raise OpenRouterError(
                "The AI provider returned an unreadable response.",
                code="invalid_response",
                status_code=502,
            ) from exc

        choices = data.get("choices") or []
        if not choices:
            raise OpenRouterError(
                "The AI provider returned no content.",
                code="empty_response",
                status_code=502,
            )
        content = (choices[0].get("message") or {}).get("content")
        if isinstance(content, list):
            content = "".join(
                part.get("text", "") for part in content if isinstance(part, dict)
            )
        if not isinstance(content, str) or not content.strip():
            raise OpenRouterError(
                "The AI provider returned an empty response.",
                code="empty_response",
                status_code=502,
            )
        return content.strip()


async def model_listed(settings: Settings) -> bool | None:
    """Check the public OpenRouter catalog. Returns None when unknown."""
    global _MODEL_CACHE
    now = time.monotonic()
    if _MODEL_CACHE and now - _MODEL_CACHE[0] < _MODEL_CACHE_TTL_SECONDS:
        return _MODEL_CACHE[1]

    result: bool | None = None
    try:
        base = settings.openrouter_base_url.rstrip("/")
        async with httpx.AsyncClient(timeout=8.0) as client:
            response = await client.get(f"{base}/models")
        if response.status_code == 200:
            ids = {
                item.get("id")
                for item in (response.json().get("data") or [])
                if isinstance(item, dict)
            }
            result = settings.openrouter_model in ids
    except Exception:
        result = None

    _MODEL_CACHE = (now, result)
    return result
