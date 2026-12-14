"""Prescription OCR candidate extraction.

This module only proposes candidates from extracted text. It never creates a
confirmed medication or a dosage. The user must review and confirm every field.
"""
from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, Field

from .extraction import ExtractionError, ExtractionResult, extract_document

Confidence = Literal["high", "medium", "low"]

FORM_WORDS = {
    "tab": "tablet",
    "tablet": "tablet",
    "tabs": "tablet",
    "cap": "capsule",
    "capsule": "capsule",
    "caps": "capsule",
    "syp": "syrup",
    "syrup": "syrup",
    "inj": "injection",
    "injection": "injection",
    "inh": "inhaler",
    "inhaler": "inhaler",
    "drops": "drops",
    "cream": "cream",
    "ointment": "ointment",
    "sachet": "sachet",
}

FREQUENCY = re.compile(r"\b(OD|BD|BID|TDS|TID|QID|QDS|SOS|PRN|HS|1-0-1|1-1-1|0-0-1|1-0-0|0-1-0)\b", re.IGNORECASE)
STRENGTH = re.compile(r"\b\d+(?:\.\d+)?\s?(?:mg|mcg|g|ml|iu|%)\b", re.IGNORECASE)
DURATION = re.compile(r"(?:x|for)\s*(\d+)\s*(day|days|week|weeks|month|months)\b", re.IGNORECASE)
WORD_FREQUENCY = re.compile(
    r"\b(once|twice|thrice|three times|four times)\s*(?:a|per)?\s*(?:day|daily)\b|\bat night\b|\bas needed\b",
    re.IGNORECASE,
)
LIST_PREFIX = re.compile(r"^\s*(?:\(?\d+[.)]|[-•*])\s*")
LINE = re.compile(r"^\s*(?:[-•*]\s*)?(tab|tablet|tabs|cap|capsule|caps|syp|syrup|inj|injection|inh|inhaler|drops|cream|ointment|sachet)\b[.:\s-]+(.+)$", re.IGNORECASE)
FORM_WORD = re.compile(
    r"\b(" + "|".join(sorted(FORM_WORDS, key=len, reverse=True)) + r")\b",
    re.IGNORECASE,
)
INSTRUCTION_PREFIXES = (
    "take", "use", "apply", "avoid", "follow", "review", "stop", "continue",
    "patient", "doctor", "diagnosis", "advice", "date", "signature", "address",
    "hospital", "clinic", "prescription", "rx", "note", "instructions",
)



class PrescriptionMedicineCandidate(BaseModel):
    name: str
    strength: str = ""
    form: str = ""
    frequency: str = ""
    duration: str = ""
    confidence: Confidence = "low"
    rawText: str


class PrescriptionExtractionResponse(BaseModel):
    text: str
    medicines: list[PrescriptionMedicineCandidate] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)
    method: str = "none"
    provider: str = "regex"
    model: str | None = None


def _word_frequency(text: str) -> str:
    match = WORD_FREQUENCY.search(text)
    if not match:
        return ""
    value = match.group(0).lower()
    if "night" in value:
        return "HS"
    if "needed" in value:
        return "SOS"
    if value.startswith("once"):
        return "OD"
    if value.startswith("twice"):
        return "BD"
    if value.startswith("thrice") or value.startswith("three"):
        return "TDS"
    return "QID"


def _name_first_candidate(line: str, raw_text: str | None = None) -> PrescriptionMedicineCandidate | None:
    """Parse common name-first lines such as ``Paracetamol 500 mg tablet``."""
    lowered = line.lower().strip()
    if not lowered or lowered[0].isdigit():
        return None
    if any(lowered.startswith(prefix) for prefix in INSTRUCTION_PREFIXES):
        return None

    strength_match = STRENGTH.search(line)
    form_match = FORM_WORD.search(line)
    frequency = FREQUENCY.search(line)
    duration = DURATION.search(line)
    if not form_match and not (strength_match and (frequency or duration)):
        return None

    cut = min(
        [match.start() for match in (strength_match, form_match) if match],
        default=0,
    )
    name = re.sub(r"^[-•*.\s]+", "", line[:cut]).strip(" .,;:-")
    if not name or len(name) > 120 or not re.match(r"^[A-Za-z]", name):
        return None
    if len(name.split()) > 5:
        return None
    if name.lower() in {"rx", "tab", "tablet", "capsule", "syrup"}:
        return None

    strength = strength_match.group(0).strip() if strength_match else ""
    form = FORM_WORDS.get(form_match.group(1).lower(), form_match.group(1).lower()) if form_match else ""
    confidence: Confidence = "high" if strength and frequency else "medium" if strength else "low"
    return PrescriptionMedicineCandidate(
        name=name,
        strength=strength,
        form=form,
        frequency=frequency.group(1).upper() if frequency else "",
        duration=duration.group(0) if duration else "",
        confidence=confidence,
        rawText=(raw_text or line)[:300],
    )


def parse_candidates(text: str) -> list[PrescriptionMedicineCandidate]:
    candidates: list[PrescriptionMedicineCandidate] = []
    seen: set[tuple[str, str]] = set()
    for raw_line in (text or "").splitlines():
        original = raw_line.strip()
        line = LIST_PREFIX.sub("", original).strip()
        if not line:
            continue

        if candidates and (
            line.lower().startswith(("take", "use", "apply", "continue"))
            or (WORD_FREQUENCY.search(line) and not FORM_WORD.search(line))
        ):
            previous = candidates[-1]
            if not previous.frequency:
                previous.frequency = _word_frequency(line)
            if not previous.duration:
                duration = DURATION.search(line)
                if duration:
                    previous.duration = duration.group(0)
            if not previous.frequency and not previous.duration:
                continue
            previous.rawText = f"{previous.rawText} | {original}"[:300]
            continue

        match = LINE.match(line)
        if match:
            form = FORM_WORDS.get(match.group(1).lower(), match.group(1).lower())
            rest = match.group(2).strip()
            strength_match = STRENGTH.search(rest)
            strength = strength_match.group(0).strip() if strength_match else ""
            name_part = rest[: strength_match.start()] if strength_match else rest
            name_part = re.split(
                r"\b(?:OD|BD|BID|TDS|TID|QID|QDS|SOS|PRN|HS|1-0-1|1-1-1|0-0-1|1-0-0|0-1-0|x\s*\d+|for\s*\d+)\b",
                name_part,
                maxsplit=1,
                flags=re.IGNORECASE,
            )[0]
            name = re.sub(r"[\s.,;:-]+$", "", name_part).strip()
            if not name or len(name) > 120:
                continue
            frequency = FREQUENCY.search(rest)
            duration = DURATION.search(rest)
            confidence: Confidence = "high" if strength and frequency else "medium" if strength else "low"
            candidate = PrescriptionMedicineCandidate(
                name=name,
                strength=strength,
                form=form,
                frequency=frequency.group(1).upper() if frequency else "",
                duration=duration.group(0) if duration else "",
                confidence=confidence,
                rawText=original[:300],
            )
        else:
            candidate = _name_first_candidate(line, original)
            if not candidate:
                continue

        key = (candidate.name.lower(), candidate.strength.lower())
        if key in seen:
            continue
        seen.add(key)
        candidates.append(candidate)
    return candidates[:30]


def extract_prescription(
    data: bytes,
    mime_type: str,
    filename: str,
    language: str,
) -> PrescriptionExtractionResponse:
    extraction: ExtractionResult = extract_document(
        data,
        mime_type,
        filename,
        max_pages=5,
        max_chars=24000,
        ocr_language={"en": "eng", "hi": "hin+eng", "mr": "mar+eng"}.get(language, "eng"),
    )
    notes = [
        "Candidates only. Review every field before saving. This is not a prescription or dosing instruction.",
        *extraction.warnings,
    ]
    if not extraction.text.strip():
        notes.append("No readable text was found. Upload a clearer copy or enter the medicine details manually.")
        return PrescriptionExtractionResponse(
            text="",
            medicines=[],
            notes=notes,
            method=extraction.method,
            provider="regex",
        )
    candidates = parse_candidates(extraction.text)
    if not candidates:
        notes.append(
            "No medicine-like lines were detected. Enter the medicine details manually after checking the original prescription."
        )
    return PrescriptionExtractionResponse(
        text=extraction.text,
        medicines=candidates,
        notes=notes,
        method=extraction.method,
        provider="regex",
    )
