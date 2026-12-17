import asyncio

import httpx
import pytest

from app.config import Settings
from app.gemini_client import GeminiClient, GeminiError, _Retryable


def _settings() -> Settings:
    return Settings(gemini_api_key="test-key")


def _mock_client(handler) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def test_extract_text_joins_parts():
    data = {"candidates": [{"content": {"parts": [{"text": "Hello "}, {"text": "world"}]}}]}

    assert GeminiClient._extract_text(data) == "Hello world"


def test_extract_text_safety_block_raises():
    data = {"promptFeedback": {"blockReason": "SAFETY"}}

    with pytest.raises(GeminiError) as exc:
        GeminiClient._extract_text(data)

    assert exc.value.code == "safety_block"


def test_build_contents_bounds_history_and_maps_roles():
    history = [{"role": "user", "content": f"m{i}"} for i in range(20)]

    contents = GeminiClient._build_contents(history, "now")

    assert len(contents) == 13
    assert contents[0]["parts"][0]["text"] == "m8"
    assert contents[-1] == {"role": "user", "parts": [{"text": "now"}]}


def test_model_candidates_only_use_configured_models():
    settings = Settings(
        gemini_chat_model="gemini-flash-lite-latest",
        gemini_light_model="gemini-flash-latest",
    )

    assert settings.model_candidates == ["gemini-flash-lite-latest", "gemini-flash-latest"]
    assert settings.vision_model_candidates == ["gemini-flash-lite-latest", "gemini-flash-latest"]


def test_generate_without_key_is_not_configured():
    client = GeminiClient(Settings(gemini_api_key="", ai_api_key=""))

    with pytest.raises(GeminiError) as exc:
        asyncio.run(client.generate(system_prompt="s", history=[], message="hi"))

    assert exc.value.code == "not_configured"


def test_call_retries_on_rate_limit():
    def handler(request):
        return httpx.Response(429, json={"error": "rate limited"})

    client = GeminiClient(_settings())

    async def run():
        async with _mock_client(handler) as http:
            with pytest.raises(_Retryable):
                await client._call(http, "gemini-flash-lite-latest", {})

    asyncio.run(run())


def test_call_rejects_malformed_json():
    def handler(request):
        return httpx.Response(200, content=b"not-json", headers={"content-type": "application/json"})

    client = GeminiClient(_settings())

    async def run():
        async with _mock_client(handler) as http:
            with pytest.raises(GeminiError) as exc:
                await client._call(http, "gemini-flash-lite-latest", {})
            assert exc.value.code == "provider_error"

    asyncio.run(run())


def test_call_timeout_is_retryable():
    def handler(request):
        raise httpx.TimeoutException("timeout")

    client = GeminiClient(_settings())

    async def run():
        async with _mock_client(handler) as http:
            with pytest.raises(_Retryable):
                await client._call(http, "gemini-flash-lite-latest", {})

    asyncio.run(run())
