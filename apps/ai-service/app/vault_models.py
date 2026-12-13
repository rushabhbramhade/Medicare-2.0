"""Response schemas for the Vault AI Analyzer."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class VaultFinding(BaseModel):
    finding: str = ""
    documentValue: str = ""
    plainLanguageExplanation: str = ""
    sourcePage: int | None = None
    confidence: Literal["high", "medium", "low"] | None = None


class ExtractionNotes(BaseModel):
    method: str = "none"
    pagesProcessed: int | None = None
    warnings: list[str] = Field(default_factory=list)
    ocrConfidence: float | None = None
    charactersExtracted: int = 0


class VaultAnalysisResult(BaseModel):
    status: Literal["completed", "partial", "unavailable", "failed"]
    documentType: str = ""
    contextSummary: str = ""
    overview: list[str] = Field(default_factory=list)
    findingsNote: str = ""
    findings: list[VaultFinding] = Field(default_factory=list)
    safetyContext: list[str] = Field(default_factory=list)
    extractionNotes: ExtractionNotes = Field(default_factory=ExtractionNotes)
    disclaimer: str
    provider: str = "openrouter"
    model: str
    message: str | None = None
    analysisId: str | None = None


class AnalyzerStatus(BaseModel):
    configured: bool
    provider: str = "openrouter"
    model: str
    apiMode: str = "decisions"
    modelListed: bool | None = None
    visionConfigured: bool = False
    ocrAvailable: bool = False
    message: str = ""
