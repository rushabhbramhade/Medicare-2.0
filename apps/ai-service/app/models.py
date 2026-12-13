"""Request/response schemas for the iCare AI service."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

Language = Literal["en", "hi", "mr"]
Role = Literal["user", "assistant"]


class ChatTurn(BaseModel):
    role: Role
    content: str = Field(min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    language: Language = "en"
    history: list[ChatTurn] = Field(default_factory=list, max_length=24)


class AttachmentInfo(BaseModel):
    filename: str
    mimeType: str
    extractionStatus: Literal["readable", "partial", "unreadable"]
    method: str
    pagesProcessed: int | None = None
    ocrConfidence: float | None = None
    warnings: list[str] = Field(default_factory=list)
    charactersExtracted: int = 0


class ChatResponse(BaseModel):
    reply: str
    model: str
    provider: str = "gemini"
    language: Language = "en"
    request_id: str
    latency_ms: int
    safety_notice: str
    attachment: AttachmentInfo | None = None


class HealthResponse(BaseModel):
    status: str
    service: str
    provider: str
    configured: bool
    models: list[str]
