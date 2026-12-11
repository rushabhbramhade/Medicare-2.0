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

    @property
    def api_key(self) -> str:
        return self.gemini_api_key or self.ai_api_key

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
