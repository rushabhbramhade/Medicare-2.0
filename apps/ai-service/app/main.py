"""Medicare AI - iCare AI service (FastAPI + Gemini).

This service is internal: it is called by the NestJS API over the private
network and guarded by a shared internal token. The Gemini key never leaves
the server.
"""
from __future__ import annotations

import json
import logging
import secrets
import time
import uuid

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse

from .config import get_settings
from .doctor_specialty import (
    SpecialtyRecommendationRequest,
    SpecialtyRecommendationResponse,
    recommend_specialty,
)
from .extraction import ExtractionError, extract_document, language_to_tesseract, ocr_available
from .gemini_client import GeminiClient, GeminiError
from .models import AttachmentInfo, ChatRequest, ChatResponse, HealthResponse
from .prescription import PrescriptionExtractionResponse, extract_prescription
from .prompts import (
    SAFETY_NOTICE,
    build_attachment_system_prompt,
    build_symptom_next_steps_prompt,
    build_system_prompt,
)
from .symptom_intake import parse_next_steps, run_symptom_intake
from .symptom_models import SymptomIntakeRequest, SymptomIntakeResponse
from .vault_analysis import DISCLAIMER, analyze_document
from .vault_models import AnalyzerStatus, ExtractionNotes, VaultAnalysisResult

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)
logger = logging.getLogger("icare")

settings = get_settings()
client = GeminiClient(settings)
app = FastAPI(title="Medicare AI - iCare AI service", version="1.0.0")

_UNREADABLE_REPLIES = {
    "en": (
        "I couldn't read any text from that file. It may be a scanned image without clear text, "
        "or the format may not be supported. Please upload a clearer photo, a text-based PDF, or "
        "type the key details."
    ),
    "hi": (
        "मैं उस फ़ाइल से कोई पठनीय टेक्स्ट नहीं पढ़ सका। हो सकता है यह स्पष्ट टेक्स्ट वाली स्कैन की गई छवि न हो "
        "या फ़ाइल का प्रारूप समर्थित न हो। कृपया साफ़ फ़ोटो, टेक्स्ट-आधारित PDF अपलोड करें, या मुख्य जानकारी टाइप करें।"
    ),
    "mr": (
        "मला त्या फाइलमधून वाचनीय मजकूर मिळाला नाही. ही स्पष्ट मजकुर असलेली स्कॅन केलेली प्रतिमा नसू शकते किंवा "
        "फाइलचा प्रकार समर्थित नसू शकतो. कृपया स्पष्ट फोटो, मजकूर-आधारित PDF अपलोड करा किंवा मुख्य माहिती टाइप करा."
    ),
}


def require_internal_token(x_internal_token: str | None = Header(default=None)) -> None:
    expected = settings.internal_service_token
    if not expected:
        raise HTTPException(status_code=503, detail="AI service is not configured with an internal token.")
    if not x_internal_token or not secrets.compare_digest(x_internal_token, expected):
        raise HTTPException(status_code=401, detail="Invalid internal service token.")


@app.exception_handler(GeminiError)
async def gemini_error_handler(_: Request, exc: GeminiError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": {"code": exc.code, "message": exc.message}},
    )


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    return HealthResponse(
        status="ok",
        service="icare-ai",
        provider=settings.ai_provider,
        configured=bool(settings.api_key),
        models=settings.model_candidates,
    )


@app.post("/chat", response_model=ChatResponse, dependencies=[Depends(require_internal_token)])
async def chat(payload: ChatRequest) -> ChatResponse:
    message = payload.message.strip()
    if not message:
        raise HTTPException(status_code=422, detail="Message must not be empty.")
    if len(message) > settings.max_message_length:
        raise HTTPException(
            status_code=422,
            detail=f"Message is too long (max {settings.max_message_length} characters).",
        )

    request_id = uuid.uuid4().hex
    started = time.perf_counter()

    history = [{"role": turn.role, "content": turn.content} for turn in payload.history]
    system_prompt = build_system_prompt(payload.language)

    try:
        reply, model = await client.generate(
            system_prompt=system_prompt,
            history=history,
            message=message,
        )
    except GeminiError:
        raise
    except Exception as exc:  # pragma: no cover - defensive
        logger.exception("unexpected AI error request_id=%s", request_id)
        raise GeminiError("The AI service hit an unexpected error. Please try again.") from exc

    latency_ms = int((time.perf_counter() - started) * 1000)
    logger.info("icare request_id=%s model=%s lang=%s latency_ms=%s", request_id, model, payload.language, latency_ms)

    return ChatResponse(
        reply=reply,
        model=model,
        provider=settings.ai_provider,
        language=payload.language,
        request_id=request_id,
        latency_ms=latency_ms,
        safety_notice=SAFETY_NOTICE,
    )


@app.post(
    "/doctor/recommend-specialty",
    response_model=SpecialtyRecommendationResponse,
    dependencies=[Depends(require_internal_token)],
)
async def doctor_recommend_specialty(
    payload: SpecialtyRecommendationRequest,
) -> SpecialtyRecommendationResponse:
    return await recommend_specialty(payload.concern, payload.language, client)


@app.post(
    "/medicine/prescription/extract",
    response_model=PrescriptionExtractionResponse,
    dependencies=[Depends(require_internal_token)],
)
async def medicine_prescription_extract(
    file: UploadFile = File(...),
    language: str = Form("en"),
    filename: str = Form(""),
    mime_type: str = Form(""),
) -> PrescriptionExtractionResponse:
    data = await file.read()
    if not data:
        raise HTTPException(status_code=422, detail="The prescription file is empty.")
    if len(data) > settings.vault_max_file_bytes:
        raise HTTPException(status_code=413, detail="The prescription file is too large.")
    try:
        return extract_prescription(
            data,
            mime_type or file.content_type or "",
            filename or file.filename or "prescription",
            language,
        )
    except ExtractionError as exc:
        raise HTTPException(status_code=422, detail=exc.message) from exc
    except Exception as exc:  # pragma: no cover - defensive
        logger.exception("prescription extraction failed")
        raise HTTPException(
            status_code=500,
            detail="The prescription could not be read. You can enter the medicines manually.",
        ) from exc


@app.post(
    "/icare/chat-with-attachments",
    response_model=ChatResponse,
    dependencies=[Depends(require_internal_token)],
)
async def chat_with_attachments(
    file: UploadFile = File(...),
    message: str = Form(...),
    language: str = Form("en"),
    history: str = Form("[]"),
    consent: bool = Form(False),
) -> ChatResponse:
    if not consent:
        raise HTTPException(
            status_code=422,
            detail="Explicit consent is required before an attachment is processed.",
        )

    text = (message or "").strip()
    if not text:
        raise HTTPException(status_code=422, detail="Message must not be empty.")
    if len(text) > settings.max_message_length:
        raise HTTPException(
            status_code=422,
            detail=f"Message is too long (max {settings.max_message_length} characters).",
        )
    if language not in {"en", "hi", "mr"}:
        language = "en"

    try:
        raw_history = json.loads(history or "[]")
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=422, detail="History must be valid JSON.") from exc
    if not isinstance(raw_history, list) or len(raw_history) > 24:
        raise HTTPException(status_code=422, detail="History is invalid.")

    turns: list[dict[str, str]] = []
    for item in raw_history:
        if (
            isinstance(item, dict)
            and item.get("role") in {"user", "assistant"}
            and isinstance(item.get("content"), str)
            and item["content"].strip()
        ):
            turns.append({"role": item["role"], "content": item["content"][:4000]})

    data = await file.read(settings.vault_max_file_bytes + 1)
    if len(data) > settings.vault_max_file_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"Attachment exceeds the {settings.vault_max_file_bytes // 1048576} MB limit.",
        )

    filename = (file.filename or "attachment")[:200]
    mime = (file.content_type or "").lower()
    request_id = uuid.uuid4().hex

    try:
        extraction = extract_document(
            data,
            mime,
            filename,
            max_pages=min(settings.vault_max_pages, 5),
            max_chars=min(settings.vault_max_chars, 12000),
            ocr_language=language_to_tesseract(language),
            ocr_timeout=settings.tesseract_timeout_seconds,
        )
    except ExtractionError as exc:
        logger.info("icare attachment request_id=%s extraction_failed code=%s", request_id, exc.code)
        return ChatResponse(
            reply=_UNREADABLE_REPLIES.get(language, _UNREADABLE_REPLIES["en"]),
            model="none",
            provider=settings.ai_provider,
            language=language,
            request_id=request_id,
            latency_ms=0,
            safety_notice=SAFETY_NOTICE,
            attachment=AttachmentInfo(
                filename=filename,
                mimeType=mime,
                extractionStatus="unreadable",
                method="none",
                warnings=[exc.message],
                charactersExtracted=0,
            ),
        )

    if not extraction.text.strip():
        logger.info("icare attachment request_id=%s unreadable method=%s", request_id, extraction.method)
        return ChatResponse(
            reply=_UNREADABLE_REPLIES.get(language, _UNREADABLE_REPLIES["en"]),
            model="none",
            provider=settings.ai_provider,
            language=language,
            request_id=request_id,
            latency_ms=0,
            safety_notice=SAFETY_NOTICE,
            attachment=AttachmentInfo(
                filename=filename,
                mimeType=mime,
                extractionStatus="unreadable",
                method=extraction.method,
                pagesProcessed=extraction.pages_processed,
                ocrConfidence=extraction.ocr_confidence,
                warnings=extraction.warnings,
                charactersExtracted=extraction.characters,
            ),
        )

    started = time.perf_counter()
    system_prompt = build_attachment_system_prompt(language)
    attachment_context = (
        f'<attachment name="{filename}" type="{mime}">\n{extraction.text}\n</attachment>'
    )
    user_message = f"{attachment_context}\n\nUser question: {text}"

    try:
        reply, model = await client.generate(
            system_prompt=system_prompt,
            history=turns,
            message=user_message,
        )
    except GeminiError:
        raise
    except Exception as exc:  # pragma: no cover - defensive
        logger.exception("unexpected attachment AI error request_id=%s", request_id)
        raise GeminiError("The AI service hit an unexpected error. Please try again.") from exc

    latency_ms = int((time.perf_counter() - started) * 1000)
    status = "partial" if extraction.warnings or extraction.truncated else "readable"
    logger.info(
        "icare attachment request_id=%s model=%s lang=%s method=%s chars=%s latency_ms=%s",
        request_id,
        model,
        language,
        extraction.method,
        extraction.characters,
        latency_ms,
    )

    return ChatResponse(
        reply=reply,
        model=model,
        provider=settings.ai_provider,
        language=language,
        request_id=request_id,
        latency_ms=latency_ms,
        safety_notice=SAFETY_NOTICE,
        attachment=AttachmentInfo(
            filename=filename,
            mimeType=mime,
            extractionStatus=status,
            method=extraction.method,
            pagesProcessed=extraction.pages_processed,
            ocrConfidence=extraction.ocr_confidence,
            warnings=extraction.warnings,
            charactersExtracted=extraction.characters,
        ),
    )


async def _generate_symptom_next_steps(
    result: SymptomIntakeResponse,
) -> tuple[list[str], str]:
    system_prompt = build_symptom_next_steps_prompt(result.language)
    symptoms = ", ".join(symptom.wording for symptom in result.reportedSymptoms)
    message = (
        "A patient completed this symptom check.\n\n"
        "<symptom_check>\n"
        f"{result.summary}\n\n"
        f"Reported symptoms: {symptoms or 'not specified'}\n"
        "</symptom_check>\n\n"
        "Write 3 to 5 practical next steps for this patient. "
        "Return only bullet points, each on its own line starting with \"- \"."
    )
    text, model = await client.generate(
        system_prompt=system_prompt,
        history=[],
        message=message,
    )
    steps = parse_next_steps(text)
    if len(steps) < 2:
        raise GeminiError("The AI provider did not return usable next steps.")
    return steps, model


@app.post(
    "/icare/symptom-intake",
    response_model=SymptomIntakeResponse,
    dependencies=[Depends(require_internal_token)],
)
async def symptom_intake(payload: SymptomIntakeRequest) -> SymptomIntakeResponse:
    try:
        result = run_symptom_intake(
            payload.message, payload.language, payload.askedQuestions
        )
        if not result.emergency and not result.followUpQuestions:
            try:
                steps, model = await _generate_symptom_next_steps(result)
                result.nextSteps = steps
                result.nextStepsSource = "ai"
                logger.info(
                    "symptom next steps generated model=%s lang=%s",
                    model,
                    result.language,
                )
            except Exception as exc:
                logger.warning("symptom next steps fell back to rules: %s", exc)
        return result
    except Exception as exc:  # pragma: no cover - defensive
        logger.exception("symptom intake failed")
        raise HTTPException(
            status_code=500,
            detail="The symptom intake could not be completed.",
        ) from exc


@app.get(
    "/vault/analyzer/status",
    response_model=AnalyzerStatus,
    dependencies=[Depends(require_internal_token)],
)
async def vault_analyzer_status() -> AnalyzerStatus:
    configured = bool(settings.openrouter_api_key)
    vision = bool(settings.vision_key and settings.vision_model_candidates)
    ocr = ocr_available()

    if not configured:
        message = "The Vault AI Analyzer is not configured with an OpenRouter API key."
    elif not ocr:
        message = "OCR is not installed; scanned images and scanned PDFs cannot be read."
    elif vision:
        message = "The Vault AI Analyzer is configured for text, OCR and non-diagnostic medical-image reading."
    else:
        message = "The Vault AI Analyzer is configured with the requested decisions model."

    return AnalyzerStatus(
        configured=configured,
        provider="openrouter+gemini" if vision else "openrouter",
        model=settings.openrouter_model,
        apiMode="decisions",
        modelListed=None,
        visionConfigured=vision,
        ocrAvailable=ocr,
        message=message,
    )


@app.post(
    "/vault/analyze",
    response_model=VaultAnalysisResult,
    dependencies=[Depends(require_internal_token)],
)
async def vault_analyze(
    file: UploadFile = File(...),
    filename: str = Form(""),
    mime_type: str = Form(""),
    language: str = Form("en"),
    analysis_mode: str = Form("text"),
) -> VaultAnalysisResult:
    data = await file.read(settings.vault_max_file_bytes + 1)
    if len(data) > settings.vault_max_file_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds the {settings.vault_max_file_bytes // 1048576} MB limit.",
        )
    if analysis_mode not in {"text", "auto"}:
        raise HTTPException(
            status_code=422,
            detail="Unsupported analysis mode. This analyzer uses text extraction only.",
        )

    safe_name = (filename or file.filename or "document")[:200]
    mime = (mime_type or file.content_type or "").lower()
    request_id = uuid.uuid4().hex
    ocr_language = (
        language_to_tesseract(language) if language in {"hi", "mr"} else settings.tesseract_lang
    )

    try:
        extraction = extract_document(
            data,
            mime,
            safe_name,
            max_pages=settings.vault_max_pages,
            max_chars=settings.vault_max_chars,
            ocr_language=ocr_language,
            ocr_timeout=settings.tesseract_timeout_seconds,
        )
    except ExtractionError as exc:
        logger.info("vault request_id=%s extraction_failed code=%s", request_id, exc.code)
        return VaultAnalysisResult(
            status="failed",
            contextSummary=exc.message,
            findingsNote="",
            extractionNotes=ExtractionNotes(
                method="none",
                warnings=[exc.message],
                charactersExtracted=0,
            ),
            disclaimer=DISCLAIMER,
            provider="openrouter",
            model=settings.openrouter_model,
            message=exc.message,
        )

    result = await analyze_document(extraction, safe_name, mime, language, settings, data)
    logger.info(
        "vault request_id=%s mime=%s bytes=%s method=%s chars=%s status=%s",
        request_id,
        mime,
        len(data),
        extraction.method,
        extraction.characters,
        result.status,
    )
    return result
