"""Typed schemas for the iCare symptom-intake workflow."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

Language = Literal["en", "hi", "mr"]


class SymptomTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class SymptomIntakeRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    language: Language = "en"
    history: list[SymptomTurn] = Field(default_factory=list, max_length=24)
    askedQuestions: list[str] = Field(default_factory=list, max_length=20)


class ReportedSymptom(BaseModel):
    wording: str
    start: int
    end: int


class RedFlag(BaseModel):
    id: str
    label: str
    matchedText: str
    guidance: str


class FollowUpQuestion(BaseModel):
    id: str
    question: str


class SymptomIntakeResponse(BaseModel):
    reportedSymptoms: list[ReportedSymptom]
    redFlags: list[RedFlag]
    emergency: bool
    emergencyGuidance: str | None = None
    followUpQuestions: list[FollowUpQuestion]
    summary: str
    nextSteps: list[str]
    nextStepsSource: Literal["ai", "rules"] = "rules"
    disclaimer: str
    language: Language
    requestId: str
