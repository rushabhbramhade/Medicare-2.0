"""Vault AI Analyzer orchestration.

The requested OpenRouter model is a *decisions* model. It answers typed
questions about a state; it does not generate free-form narrative. This module
therefore keeps the two responsibilities separate:

* deterministic extraction copies exact values, units and printed ranges;
* the decisions model classifies the document type, extraction quality and each
  value against the range printed in the document.

If the decisions call is unavailable, values are still classified by a direct
comparison with the printed range. Nothing is invented.
"""
from __future__ import annotations

import json
import logging
import re

from .config import Settings
from .extraction import ExtractionResult
from .gemini_client import GeminiClient, GeminiError
from .lab_parser import LabValue, compare_to_reference, parse_lab_values
from .openrouter_client import OpenRouterClient, OpenRouterError
from .vault_models import ExtractionNotes, VaultAnalysisResult, VaultFinding

logger = logging.getLogger("vault.analysis")

DISCLAIMER = (
    "This AI-generated explanation is for general understanding only. It is not a diagnosis, "
    "a radiology report, or a treatment plan. Discuss the document and any decisions with a "
    "qualified healthcare professional."
)

XRAY_LIMITATION = (
    "This analyzer cannot reliably interpret an X-ray image. It can only read text found in the "
    "image. Upload the radiologist's written report or consult a qualified radiologist."
)

_VISION_SYSTEM = (
    "You are a cautious medical-image reading assistant. You do not diagnose disease. Never state "
    "that a fracture, pneumonia, mass, effusion, infection, cancer or any other abnormality is present "
    "or absent. Never give treatment advice. Only report the image type, labelled body part and view, "
    "visible text, image quality, and whether a written radiologist report is visible. If a detail is "
    "not clearly visible, say 'Not visible'. Never invent patient details."
)

_VISION_PROMPT = (
    "Inspect this image and return one JSON object with these keys: image_type, body_part, view, "
    "visible_text (array of strings), technical_observations (array of strings), "
    "radiologist_report_visible (boolean), limitations (array of strings), next_step (string). "
    "Describe only what is visible. Do not interpret disease. For technical_observations, mention "
    "image quality, framing, markers, and whether the image looks like a photograph of a screen or paper. "
    "If this is not a medical image, set image_type to 'Non-medical image'. Keep every string short."
)

_IMAGING_TOKENS = (
    "x-ray",
    "xray",
    "radiograph",
    "radiology",
    "ct scan",
    "mri",
    "ultrasound",
    "sonography",
    "mammogram",
    "mammography",
    "scan",
)

_DOCUMENT_LABELS = {
    "blood_test": "blood test or laboratory report",
    "imaging_report": "imaging or radiology report",
    "discharge_summary": "hospital discharge summary or clinical note",
    "prescription": "prescription or medication list",
    "pathology_report": "pathology or biopsy report",
    "other": "medical document",
    "unclear": "medical document",
}

_METHOD_LABELS = {
    "pdf_text": "embedded PDF text",
    "pdf_ocr": "OCR of scanned PDF pages",
    "image_ocr": "OCR of an image",
    "text": "plain text",
    "none": "no extraction",
}


def _notes(extraction: ExtractionResult) -> ExtractionNotes:
    return ExtractionNotes(
        method=extraction.method,
        pagesProcessed=extraction.pages_processed,
        warnings=list(extraction.warnings),
        ocrConfidence=extraction.ocr_confidence,
        charactersExtracted=extraction.characters,
    )


def _choice(answers: dict, key: str, default: str) -> str:
    answer = answers.get(key)
    if isinstance(answer, dict):
        value = answer.get("choice")
        if isinstance(value, str) and value:
            return value
    return default


def _heuristic_document_type(text: str) -> str:
    lowered = (text or "").lower()
    if any(
        token in lowered
        for token in (
            "x-ray",
            "xray",
            "ct scan",
            "mri",
            "ultrasound",
            "radiology",
            "radiograph",
            "mammogram",
        )
    ):
        return "imaging_report"
    if any(token in lowered for token in ("discharge summary", "hospital course", "admitted on")):
        return "discharge_summary"
    if any(token in lowered for token in ("prescription", " rx ", "sig:", "tablet", "capsule")):
        return "prescription"
    if any(token in lowered for token in ("biopsy", "histopathology", "pathology report")):
        return "pathology_report"
    if any(
        token in lowered
        for token in (
            "hemoglobin",
            "haemoglobin",
            "creatinine",
            "platelet",
            "wbc",
            "cholesterol",
            "glucose",
            "reference range",
        )
    ):
        return "blood_test"
    return "unclear"


def _build_questions(labs: list[LabValue]) -> dict:
    questions: dict = {
        "documentType": {
            "type": "choice",
            "instructions": "Choose the best description of this medical document.",
            "criteria": {
                "blood_test": "A blood test, laboratory report or pathology result with measured values",
                "imaging_report": "A radiology or imaging report such as X-ray, CT, MRI or ultrasound",
                "discharge_summary": "A hospital discharge summary or clinical note",
                "prescription": "A prescription or medication list",
                "pathology_report": "A biopsy or pathology report",
                "other": "Another type of medical document",
                "unclear": "The document type is unclear",
            },
        },
        "extractionQuality": {
            "type": "choice",
            "instructions": "Judge how readable the extracted text is.",
            "criteria": {
                "clear": "The text is clear and complete",
                "partial": "Some text is missing or unclear",
                "poor": "Most of the text is unclear",
                "unclear": "Cannot judge",
            },
        },
        "containsLabValues": {
            "type": "choice",
            "instructions": "Does the document contain numerical laboratory or test values?",
            "criteria": {"yes": "Yes", "no": "No", "unclear": "Unclear"},
        },
    }

    for index, lab in enumerate(labs):
        value = f"{lab.value} {lab.unit}".strip()
        reference = f" and reference range '{lab.reference}'" if lab.reference else ""
        questions[f"value_{index}"] = {
            "type": "choice",
            "instructions": (
                f"For the finding '{lab.name}' with document value '{value}'{reference}, choose "
                "the best description. Use only the document text and the printed range."
            ),
            "criteria": {
                "below": "The value is below the reference range printed in the document",
                "within": "The value is within the reference range printed in the document",
                "above": "The value is above the reference range printed in the document",
                "not_stated": "The document does not state a reference range for this value",
                "unclear": "The value or reference range is unclear",
            },
        }
    return questions


def _explain(classification: str, reference: str) -> str:
    if classification == "below":
        text = "The report's printed reference range appears to be higher than this value."
    elif classification == "above":
        text = "The report's printed reference range appears to be lower than this value."
    elif classification == "within":
        text = "The report's printed reference range appears to include this value."
    elif classification == "not_stated":
        text = "The document does not state a reference range for this value."
    else:
        text = "The value or its reference range is unclear in the extracted text."
    if reference:
        text += f" Reference range printed in the document: {reference}."
    return (
        text
        + " This is not a diagnosis. Ask a qualified healthcare professional what it means in your context."
    )


def _unavailable(
    extraction: ExtractionResult,
    settings: Settings,
    message: str,
    *,
    status: str = "partial",
    provider: str = "openrouter",
    model: str | None = None,
) -> VaultAnalysisResult:
    return VaultAnalysisResult(
        status=status,  # type: ignore[arg-type]
        contextSummary=message,
        findingsNote="",
        extractionNotes=_notes(extraction),
        disclaimer=DISCLAIMER,
        provider=provider,
        model=model or settings.openrouter_model,
        message=message,
    )


def _looks_like_imaging(filename: str, text: str) -> bool:
    haystack = f"{filename or ''}\n{text or ''}".lower()
    return any(token in haystack for token in _IMAGING_TOKENS)


def _parse_json_object(raw: str) -> dict | None:
    cleaned = (raw or "").strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start == -1 or end <= start:
        return None
    try:
        parsed = json.loads(cleaned[start : end + 1])
    except (TypeError, ValueError):
        return None
    return parsed if isinstance(parsed, dict) else None


def _string_list(value: object, limit: int = 12) -> list[str]:
    if not isinstance(value, list):
        return []
    items = [str(item).strip() for item in value if isinstance(item, (str, int, float)) and str(item).strip()]
    return items[:limit]


def _text_field(value: object, default: str) -> str:
    if isinstance(value, str) and value.strip():
        return value.strip()[:240]
    return default


def _build_image_result(
    extraction: ExtractionResult,
    vision: dict,
    model: str,
    settings: Settings,
) -> VaultAnalysisResult:
    image_type = _text_field(vision.get("image_type"), "Medical image")
    body_part = _text_field(vision.get("body_part"), "Not labelled")
    view = _text_field(vision.get("view"), "Not labelled")
    visible_text = _string_list(vision.get("visible_text"))
    observations = _string_list(vision.get("technical_observations"))
    limitations = _string_list(vision.get("limitations"))
    report_visible = vision.get("radiologist_report_visible") is True
    next_step = _text_field(
        vision.get("next_step"),
        "Ask the radiology department for the written report and have a qualified radiologist review the original image.",
    )

    findings = [
        VaultFinding(
            finding="Image type",
            documentValue=image_type,
            plainLanguageExplanation="This is what the image appears to show. It is not a diagnosis.",
            confidence="medium",
        ),
        VaultFinding(
            finding="Body area and view",
            documentValue=f"{body_part} · {view}",
            plainLanguageExplanation="Only labels visible in the image or clearly apparent framing are reported.",
            confidence="low",
        ),
        VaultFinding(
            finding="Visible text",
            documentValue="; ".join(visible_text) if visible_text else "No readable text found",
            plainLanguageExplanation="Text copied from the image. Verify names, dates and numbers against the original.",
            confidence="medium" if visible_text else "low",
        ),
        VaultFinding(
            finding="Radiologist report",
            documentValue="Visible in the image" if report_visible else "Not visible in the image",
            plainLanguageExplanation=(
                "A written report was visible and should be read in full."
                if report_visible
                else "This image does not contain a written radiology interpretation."
            ),
            confidence="medium",
        ),
        VaultFinding(
            finding="What this analysis cannot do",
            documentValue="No diagnosis or radiology interpretation",
            plainLanguageExplanation=(
                "This reading cannot confirm or rule out a fracture, pneumonia, mass, effusion, infection "
                "or any other condition. Only a qualified radiologist can interpret the original image."
            ),
            confidence="high",
        ),
    ]

    overview = [
        f"Image type: {image_type}",
        f"Body area: {body_part}",
        f"View: {view}",
        f"Visible text items: {len(visible_text)}",
        f"Radiologist report visible: {'yes' if report_visible else 'no'}",
        "Reading method: Gemini vision (non-diagnostic)",
        f"Next step: {next_step}",
    ]
    if observations:
        overview.append("Technical observations: " + "; ".join(observations))
    if limitations:
        overview.append("Limitations: " + "; ".join(limitations))

    safety = [
        "This is not a diagnosis or a radiology report. It is an AI-generated description of an image.",
        "It does not confirm or rule out fracture, pneumonia, mass, effusion, infection or any other condition.",
        "Only a qualified radiologist reviewing the original image can interpret it.",
        "If you have severe symptoms, contact local emergency services or seek immediate in-person care.",
    ]

    notes = _notes(extraction)
    notes.method = "Gemini vision (non-diagnostic)"
    notes.pagesProcessed = 1

    return VaultAnalysisResult(
        status="completed",
        documentType=image_type,
        contextSummary=(
            f"This image appears to be: {image_type}. The analyzer identified the image type and any visible "
            "text, but it cannot provide a radiology interpretation. Ask for the radiologist's written report."
        ),
        overview=overview,
        findingsNote="These are non-diagnostic observations copied from the image. They are not a radiology report.",
        findings=findings,
        safetyContext=safety,
        extractionNotes=notes,
        disclaimer=DISCLAIMER,
        provider="gemini",
        model=model,
        message=None,
    )


def _image_unavailable(
    extraction: ExtractionResult,
    settings: Settings,
    error: str,
) -> VaultAnalysisResult:
    message = (
        "The image was received, but the AI image reader could not read it right now. "
        "You can still upload the radiologist's written report or consult a qualified radiologist."
    )
    return VaultAnalysisResult(
        status="partial",
        documentType="medical image",
        contextSummary=message,
        overview=[
            "Image received: yes",
            "AI image reading: unavailable",
            "Radiologist report: not read",
            "Next step: upload the written report or consult a radiologist",
        ],
        findingsNote="No image interpretation was produced.",
        findings=[
            VaultFinding(
                finding="Next step",
                documentValue="Upload the radiologist's written report",
                plainLanguageExplanation=error,
                confidence="high",
            )
        ],
        safetyContext=[
            "This is not a diagnosis or a radiology report.",
            "Only a qualified radiologist reviewing the original image can interpret it.",
            "If you have severe symptoms, contact local emergency services or seek immediate in-person care.",
        ],
        extractionNotes=_notes(extraction),
        disclaimer=DISCLAIMER,
        provider="gemini",
        model=settings.vision_model or settings.gemini_chat_model,
        message=message,
    )


async def _analyze_image(
    extraction: ExtractionResult,
    image_bytes: bytes,
    mime_type: str,
    settings: Settings,
) -> VaultAnalysisResult:
    if not settings.vision_key:
        return _image_unavailable(extraction, settings, "AI image reading is not configured on this server.")
    client = GeminiClient(settings, api_key=settings.vision_key)
    try:
        raw, model = await client.analyze_image(
            system_prompt=_VISION_SYSTEM,
            prompt=_VISION_PROMPT,
            image_bytes=image_bytes,
            mime_type=mime_type,
        )
    except GeminiError as exc:
        logger.warning("vision analysis failed: %s", exc.message)
        return _image_unavailable(extraction, settings, exc.message)

    vision = _parse_json_object(raw)
    if vision is None:
        return _image_unavailable(extraction, settings, "The AI image reader returned an unreadable response.")
    return _build_image_result(extraction, vision, model, settings)


def _build_result(
    extraction: ExtractionResult,
    is_image: bool,
    labs: list[LabValue],
    answers: dict,
    settings: Settings,
    provider_error: str | None,
) -> VaultAnalysisResult:
    document_key = _choice(answers, "documentType", _heuristic_document_type(extraction.text))
    quality = _choice(
        answers,
        "extractionQuality",
        "partial" if extraction.warnings else "clear",
    )
    document_label = _DOCUMENT_LABELS.get(document_key, "medical document")
    method_label = _METHOD_LABELS.get(extraction.method, extraction.method or "unknown")
    pages = extraction.pages_processed

    findings: list[VaultFinding] = []
    for index, lab in enumerate(labs):
        classification = _choice(
            answers,
            f"value_{index}",
            compare_to_reference(lab.value, lab.reference),
        )
        value = f"{lab.value} {lab.unit}".strip()
        if lab.reference:
            value += f" (reference: {lab.reference})"
        findings.append(
            VaultFinding(
                finding=lab.name,
                documentValue=value,
                plainLanguageExplanation=_explain(classification, lab.reference),
                confidence="low",
            )
        )

    pages_label = (
        str(pages)
        if pages is not None
        else ("not applicable" if extraction.method == "text" else "unknown")
    )
    overview = [
        f"Document type: {document_label}",
        f"Extraction method: {method_label}",
        f"Pages processed: {pages_label}",
        f"OCR confidence: {extraction.ocr_confidence if extraction.ocr_confidence is not None else 'not available'}",
        f"Characters extracted: {extraction.characters}",
        f"Numerical values found: {len(labs)}",
        f"Extraction quality: {quality}",
    ]
    contains_values = _choice(answers, "containsLabValues", "yes" if labs else "no")
    overview.append(f"Model reading of numerical content: {contains_values}")

    if labs:
        findings_note = (
            "Values are copied from the extracted text. The classification is a reading of the "
            "reference range printed in the document; it is not a diagnosis."
        )
    else:
        findings_note = (
            "No numerical results were found. This may be a narrative report, prescription or "
            "imaging report. Review the original document with a qualified healthcare professional."
        )

    safety = [
        "This explanation is generated from extracted text and a decisions model. It is not a "
        "diagnosis, a radiology report, or a treatment plan.",
        "Reference ranges can vary by laboratory, age, sex and clinical context. Ask your clinician "
        "to interpret the result for you.",
        "OCR can misread values. Verify important values against the original document.",
    ]
    if provider_error:
        safety.append(
            "AI decision support was unavailable: "
            + provider_error
            + " Classifications use the reference ranges printed in the document."
        )
    safety.extend(extraction.warnings)
    if is_image:
        safety.append(XRAY_LIMITATION)
    safety.append(
        "If you have urgent symptoms, contact local emergency services or seek immediate in-person care."
    )

    pages_text = f"{pages} page(s)" if pages is not None else "the document"
    summary = (
        f"This appears to be a {document_label}. The analyzer read {extraction.characters} "
        f"characters from {pages_text} using {method_label}. It can list values and "
        "explain the document's wording, but it cannot diagnose or replace a qualified clinician."
    )

    status = "completed"
    if provider_error or extraction.warnings or extraction.truncated:
        status = "partial"

    message = provider_error
    if not message and extraction.warnings:
        message = "; ".join(extraction.warnings)

    return VaultAnalysisResult(
        status=status,  # type: ignore[arg-type]
        documentType=document_label,
        contextSummary=summary,
        overview=overview,
        findingsNote=findings_note,
        findings=findings,
        safetyContext=safety,
        extractionNotes=_notes(extraction),
        disclaimer=DISCLAIMER,
        provider="openrouter",
        model=settings.openrouter_model,
        message=message,
    )


async def _analyze_text(
    extraction: ExtractionResult,
    is_image: bool,
    settings: Settings,
) -> VaultAnalysisResult:
    if not extraction.text.strip():
        message = XRAY_LIMITATION if is_image else "No readable text was found in this document."
        return _unavailable(extraction, settings, message, status="unavailable")

    labs = parse_lab_values(extraction.text)
    answers: dict = {}
    provider_error: str | None = None

    client = OpenRouterClient(settings)
    if client.configured:
        try:
            answers = await client.decide(
                state=extraction.text,
                questions=_build_questions(labs),
            )
        except OpenRouterError as exc:
            provider_error = exc.message
    else:
        provider_error = "The Vault AI Analyzer is not configured with an OpenRouter API key."

    return _build_result(
        extraction,
        is_image,
        labs,
        answers,
        settings,
        provider_error,
    )


async def analyze_document(
    extraction: ExtractionResult,
    filename: str,
    mime_type: str,
    language: str,
    settings: Settings,
    data: bytes | None = None,
) -> VaultAnalysisResult:
    is_image = (mime_type or "").lower().startswith("image/")

    if is_image and data:
        if _looks_like_imaging(filename, extraction.text) or not extraction.text.strip():
            result = await _analyze_image(extraction, data, mime_type, settings)
            if result.status == "completed" or not extraction.text.strip():
                return result
            logger.info("vision analysis unavailable; falling back to extracted text")
            return await _analyze_text(extraction, True, settings)

    return await _analyze_text(extraction, is_image, settings)
