"""Thin async client for the Gemini generateContent REST API.

Uses httpx directly so the service has no SDK-version coupling. Implements a
model fallback chain plus bounded retries for transient provider errors
(HTTP 429 / 503 / timeouts), which the public Gemini endpoint emits under load.
"""
from __future__ import annotations

import asyncio
import base64
import logging

import httpx

from .config import Settings

logger = logging.getLogger("icare.gemini")

_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
_RETRYABLE_STATUS = {429, 500, 502, 503, 504}


class GeminiError(Exception):
    """Raised when Gemini cannot produce a usable answer."""

    def __init__(self, message: str, *, status_code: int = 502, code: str = "provider_error"):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


class GeminiClient:
    def __init__(self, settings: Settings, api_key: str | None = None):
        self._settings = settings
        self._api_key = api_key or settings.api_key

    async def generate(
        self,
        *,
        system_prompt: str,
        history: list[dict[str, str]],
        message: str,
    ) -> tuple[str, str]:
        if not self._api_key:
            raise GeminiError(
                "The AI service is not configured with a Gemini API key.",
                status_code=503,
                code="not_configured",
            )

        contents = self._build_contents(history, message)
        body = {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": contents,
            "generationConfig": {
                "temperature": 0.4,
                "topP": 0.9,
                "maxOutputTokens": 1024,
            },
            "safetySettings": [
                {"category": "HARM_CATEGORY_HARASSMENT", "threshold": "BLOCK_MEDIUM_AND_ABOVE"},
                {"category": "HARM_CATEGORY_HATE_SPEECH", "threshold": "BLOCK_MEDIUM_AND_ABOVE"},
                {"category": "HARM_CATEGORY_SEXUALLY_EXPLICIT", "threshold": "BLOCK_MEDIUM_AND_ABOVE"},
                {"category": "HARM_CATEGORY_DANGEROUS_CONTENT", "threshold": "BLOCK_MEDIUM_AND_ABOVE"},
            ],
        }

        return await self._generate(body)

    async def analyze_image(
        self,
        *,
        system_prompt: str,
        prompt: str,
        image_bytes: bytes,
        mime_type: str,
    ) -> tuple[str, str]:
        if not self._api_key:
            raise GeminiError(
                "The AI service is not configured with a Gemini API key.",
                status_code=503,
                code="not_configured",
            )
        if not image_bytes:
            raise GeminiError("The image was empty.", status_code=422, code="invalid_request")

        body = {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [
                {
                    "role": "user",
                    "parts": [
                        {"text": prompt},
                        {
                            "inline_data": {
                                "mime_type": mime_type or "image/png",
                                "data": base64.b64encode(image_bytes).decode("ascii"),
                            }
                        },
                    ],
                }
            ],
            "generationConfig": {
                "temperature": 0.1,
                "topP": 0.9,
                "maxOutputTokens": 1400,
                "responseMimeType": "application/json",
            },
            "safetySettings": [
                {"category": "HARM_CATEGORY_HARASSMENT", "threshold": "BLOCK_MEDIUM_AND_ABOVE"},
                {"category": "HARM_CATEGORY_HATE_SPEECH", "threshold": "BLOCK_MEDIUM_AND_ABOVE"},
                {"category": "HARM_CATEGORY_SEXUALLY_EXPLICIT", "threshold": "BLOCK_MEDIUM_AND_ABOVE"},
                {"category": "HARM_CATEGORY_DANGEROUS_CONTENT", "threshold": "BLOCK_MEDIUM_AND_ABOVE"},
            ],
        }
        return await self._generate(body, attempts=1)

    async def _generate(self, body: dict, *, attempts: int = 2) -> tuple[str, str]:
        if not self._api_key:
            raise GeminiError(
                "The AI service is not configured with a Gemini API key.",
                status_code=503,
                code="not_configured",
            )

        last_error: GeminiError | None = None
        async with httpx.AsyncClient(timeout=self._settings.request_timeout_seconds) as client:
            for model in self._settings.model_candidates:
                for attempt in range(attempts):
                    try:
                        text = await self._call(client, model, body)
                        if text:
                            return text, model
                        last_error = GeminiError("The AI provider returned an empty response.")
                    except _Retryable as exc:
                        last_error = GeminiError(
                            "The AI provider is temporarily busy. Please try again.",
                            status_code=503,
                            code="provider_busy",
                        )
                        logger.warning("gemini %s attempt %s failed: %s", model, attempt + 1, exc)
                        await asyncio.sleep(0.6 * (attempt + 1))
                    except GeminiError as exc:
                        last_error = exc
                        if exc.code in {"safety_block", "not_configured", "invalid_request"}:
                            raise
                        break
        raise last_error or GeminiError("The AI provider is unavailable. Please try again later.")

    async def _call(self, client: httpx.AsyncClient, model: str, body: dict) -> str:
        url = _ENDPOINT.format(model=model)
        try:
            resp = await client.post(
                url,
                params={"key": self._api_key},
                json=body,
                headers={"Content-Type": "application/json"},
            )
        except httpx.TimeoutException as exc:
            raise _Retryable("timeout") from exc
        except httpx.HTTPError as exc:
            raise _Retryable(f"transport error: {exc}") from exc

        if resp.status_code in _RETRYABLE_STATUS:
            raise _Retryable(f"status {resp.status_code}")

        if resp.status_code == 400:
            raise GeminiError("The AI request was rejected as invalid.", status_code=400, code="invalid_request")
        if resp.status_code in (401, 403):
            raise GeminiError(
                "The AI service credentials were rejected by the provider.",
                status_code=502,
                code="provider_auth",
            )
        if resp.status_code >= 400:
            raise GeminiError(
                f"The AI provider returned an error (status {resp.status_code}).",
                status_code=502,
                code="provider_error",
            )

        try:
            data = resp.json()
        except ValueError as exc:
            raise GeminiError(
                "The AI provider returned an unreadable response.",
                status_code=502,
                code="provider_error",
            ) from exc
        if not isinstance(data, dict):
            raise GeminiError(
                "The AI provider returned an unexpected response.",
                status_code=502,
                code="provider_error",
            )
        return self._extract_text(data)

    @staticmethod
    def _extract_text(data: dict) -> str:
        feedback = data.get("promptFeedback") or {}
        if feedback.get("blockReason"):
            raise GeminiError(
                "The request was blocked by the AI safety filters. Please rephrase your question.",
                status_code=422,
                code="safety_block",
            )

        candidates = data.get("candidates") or []
        if not candidates:
            return ""

        candidate = candidates[0]
        finish = candidate.get("finishReason")
        if finish in {"SAFETY", "BLOCKLIST", "PROHIBITED_CONTENT"}:
            raise GeminiError(
                "The response was blocked by the AI safety filters. Please rephrase your question.",
                status_code=422,
                code="safety_block",
            )

        parts = (candidate.get("content") or {}).get("parts") or []
        return "".join(part.get("text", "") for part in parts).strip()

    @staticmethod
    def _build_contents(history: list[dict[str, str]], message: str) -> list[dict]:
        contents: list[dict] = []
        for turn in history[-12:]:
            role = "model" if turn.get("role") == "assistant" else "user"
            text = (turn.get("content") or "").strip()
            if text:
                contents.append({"role": role, "parts": [{"text": text}]})
        contents.append({"role": "user", "parts": [{"text": message}]})
        return contents


class _Retryable(Exception):
    pass
