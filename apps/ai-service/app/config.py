"""Runtime configuration for the Medicare AI service."""
from __future__ import annotations

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", case_sensitive=False)

    gemini_api_key: str = ""
    ai_api_key: str = ""
    ai_provider: str = "gemini"
    gemini_chat_model: str = "gemini-flash-lite-latest"
    gemini_light_model: str = "gemini-flash-latest"
    ai_service_port: int = 8000
    internal_service_token: str = ""
    request_timeout_seconds: float = 45.0
    max_message_length: int = 4000
    max_history_messages: int = 12

    # Vault AI Analyzer (OpenRouter, server-side only)
    openrouter_api_key: str = ""
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    openrouter_decisions_url: str = "https://openrouter.ai/api/alpha/decisions"
    openrouter_model: str = "perplexity/pplx-decider-v1.3:free"
    openrouter_timeout_seconds: float = 45.0
    openrouter_max_output_tokens: int = 1600
    vault_max_pages: int = 10
    vault_max_chars: int = 24000
    vault_max_file_bytes: int = 26214400
    tesseract_lang: str = "eng"
    tesseract_timeout_seconds: int = 60

    # Optional capabilities. Leave empty unless a verified provider is selected.
    vision_provider: str = ""
    vision_model: str = ""
    vision_api_key: str = ""

    @property
    def api_key(self) -> str:
        return self.gemini_api_key or self.ai_api_key

    @property
    def vision_key(self) -> str:
        return self.vision_api_key or self.api_key

    @property
    def vision_model_candidates(self) -> list[str]:
        seen: dict[str, None] = {}
        for model in (
            self.vision_model,
            self.gemini_chat_model,
            self.gemini_light_model,
            "gemini-2.5-flash",
            "gemini-2.0-flash",
        ):
            if model and model not in seen:
                seen[model] = None
        return list(seen)

    @property
    def model_candidates(self) -> list[str]:
        """Ordered fallback chain. Duplicates removed while preserving order."""
        seen: dict[str, None] = {}
        for model in (
            self.gemini_chat_model,
            self.gemini_light_model,
            "gemini-2.5-flash",
            "gemini-2.0-flash",
        ):
            if model and model not in seen:
                seen[model] = None
        return list(seen)


@lru_cache
def get_settings() -> Settings:
    return Settings()
