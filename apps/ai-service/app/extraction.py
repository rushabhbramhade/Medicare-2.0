"""Document text extraction and OCR.

Extraction is deliberately separate from model reasoning: the AI service first
produces plain text plus provenance (method, pages, OCR confidence, warnings),
then a model explains that text. The original bytes are never logged.
"""
from __future__ import annotations

import io
import logging
import shutil
from dataclasses import dataclass, field

import pymupdf
import pytesseract
from PIL import Image, ImageOps

try:  # Optional HEIC/HEIF support
    import pillow_heif

    pillow_heif.register_heif_opener()
except Exception:  # pragma: no cover - optional dependency
    pillow_heif = None

logger = logging.getLogger("extraction")

MAX_IMAGE_PIXELS = 25_000_000
OCR_DPI = 200


class ExtractionError(Exception):
    """Raised when a file cannot be read safely."""

    def __init__(self, message: str, *, code: str = "extraction_failed"):
        super().__init__(message)
        self.message = message
        self.code = code


@dataclass
class ExtractionResult:
    text: str = ""
    method: str = "none"
    pages_processed: int | None = None
    warnings: list[str] = field(default_factory=list)
    ocr_confidence: float | None = None
    truncated: bool = False
    characters: int = 0


def ocr_available() -> bool:
    return shutil.which("tesseract") is not None


def language_to_tesseract(language: str | None) -> str:
    return {"en": "eng", "hi": "hin+eng", "mr": "mar+eng"}.get((language or "en").lower(), "eng")


def extract_document(
    data: bytes,
    mime_type: str,
    filename: str,
    *,
    max_pages: int = 10,
    max_chars: int = 24000,
    ocr_language: str = "eng",
    ocr_timeout: int = 60,
) -> ExtractionResult:
    if not data:
        raise ExtractionError("The document is empty.")

    mime = (mime_type or "").lower().split(";")[0].strip()
    lower = (filename or "").lower()

    if mime == "application/pdf" or lower.endswith(".pdf"):
        return _extract_pdf(data, max_pages, max_chars, ocr_language, ocr_timeout)
    if mime.startswith("text/") or lower.endswith(".txt"):
        return _extract_text(data, max_chars)
    if mime.startswith("image/") or lower.endswith((".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif")):
        return _extract_image(data, max_chars, ocr_language, ocr_timeout)

    raise ExtractionError(
        "Unsupported file type. Upload a PDF, TXT, JPG, PNG, WEBP or HEIC file.",
        code="unsupported_type",
    )


def _finish(
    text: str,
    method: str,
    pages: int | None,
    warnings: list[str],
    confidence: float | None,
    max_chars: int,
) -> ExtractionResult:
    cleaned = (text or "").strip()
    truncated = False
    if len(cleaned) > max_chars:
        cleaned = cleaned[:max_chars]
        truncated = True
        warnings = [*warnings, f"Extracted text was truncated to {max_chars} characters."]
    return ExtractionResult(
        text=cleaned,
        method=method,
        pages_processed=pages,
        warnings=warnings,
        ocr_confidence=confidence,
        truncated=truncated,
        characters=len(cleaned),
    )


def _extract_text(data: bytes, max_chars: int) -> ExtractionResult:
    for encoding in ("utf-8", "utf-16", "latin-1"):
        try:
            text = data.decode(encoding)
        except UnicodeDecodeError:
            continue
        return _finish(text, "text", None, [], None, max_chars)
    raise ExtractionError("The text file could not be decoded.")


def _extract_pdf(
    data: bytes,
    max_pages: int,
    max_chars: int,
    ocr_language: str,
    ocr_timeout: int,
) -> ExtractionResult:
    warnings: list[str] = []
    try:
        document = pymupdf.open(stream=data, filetype="pdf")
    except Exception as exc:
        raise ExtractionError("The PDF could not be opened. It may be damaged or encrypted.") from exc

    if document.needs_pass:
        document.close()
        raise ExtractionError("This PDF is password-protected. Upload an unlocked copy.", code="encrypted")

    total = document.page_count
    pages = min(total, max_pages)
    if total > max_pages:
        warnings.append(f"Only the first {max_pages} of {total} pages were processed.")

    embedded: list[str] = []
    for index in range(pages):
        try:
            embedded.append(document.load_page(index).get_text("text") or "")
        except Exception:
            warnings.append(f"Page {index + 1} could not be read.")
    embedded_text = "\n\n".join(embedded).strip()

    if len(embedded_text) >= 40:
        document.close()
        return _finish(embedded_text, "pdf_text", pages, warnings, None, max_chars)

    if not ocr_available():
        document.close()
        warnings.append("This PDF appears to be scanned, and OCR is not installed on the server.")
        return _finish(embedded_text, "pdf_text", pages, warnings, None, max_chars)

    ocr_texts: list[str] = []
    confidences: list[float] = []
    scale = OCR_DPI / 72.0
    for index in range(pages):
        try:
            page = document.load_page(index)
            rect = page.rect
            if (rect.width * scale) * (rect.height * scale) > MAX_IMAGE_PIXELS:
                warnings.append(f"Page {index + 1} was skipped because it is too large to OCR safely.")
                continue
            pixmap = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale))
            image = Image.open(io.BytesIO(pixmap.tobytes("png")))
        except Exception:
            warnings.append(f"Page {index + 1} could not be rendered for OCR.")
            continue
        text, confidence, ocr_warnings = _ocr(image, ocr_language, ocr_timeout)
        warnings.extend(ocr_warnings)
        if text.strip():
            ocr_texts.append(text)
        if confidence is not None:
            confidences.append(confidence)

    document.close()
    combined = "\n\n".join(ocr_texts).strip()
    if not combined:
        warnings.append("No readable text was found in the scanned PDF.")
    average = round(sum(confidences) / len(confidences), 1) if confidences else None
    return _finish(combined or embedded_text, "pdf_ocr" if combined else "pdf_text", pages, warnings, average, max_chars)


def _extract_image(data: bytes, max_chars: int, ocr_language: str, ocr_timeout: int) -> ExtractionResult:
    warnings: list[str] = []
    try:
        image = Image.open(io.BytesIO(data))
        image = ImageOps.exif_transpose(image).convert("RGB")
    except Exception as exc:
        raise ExtractionError("The image could not be opened. Upload a JPG, PNG, WEBP or HEIC image.") from exc

    if image.width * image.height > MAX_IMAGE_PIXELS:
        ratio = (MAX_IMAGE_PIXELS / (image.width * image.height)) ** 0.5
        image = image.resize((max(1, int(image.width * ratio)), max(1, int(image.height * ratio))))
        warnings.append("The image was downscaled before OCR to stay within resource limits.")

    if not ocr_available():
        warnings.append("OCR is not installed on the server, so text could not be read from this image.")
        return ExtractionResult(text="", method="image_ocr", pages_processed=1, warnings=warnings, characters=0)

    text, confidence, ocr_warnings = _ocr(image, ocr_language, ocr_timeout)
    warnings.extend(ocr_warnings)
    if not text.strip():
        warnings.append("No readable text was found in this image.")
    return _finish(text, "image_ocr", 1, warnings, confidence, max_chars)


def _ocr(image: Image.Image, language: str, timeout: int) -> tuple[str, float | None, list[str]]:
    warnings: list[str] = []
    try:
        data = pytesseract.image_to_data(
            image,
            lang=language,
            output_type=pytesseract.Output.DICT,
            timeout=timeout,
        )
    except pytesseract.TesseractNotFoundError:
        return "", None, ["OCR engine is not installed on the server."]
    except RuntimeError:
        return "", None, ["OCR took too long and was stopped."]
    except Exception as exc:  # pragma: no cover - defensive
        logger.warning("OCR failed: %s", exc)
        return "", None, ["OCR could not read this file."]

    lines: dict[tuple[int, int, int], list[str]] = {}
    confidences: list[float] = []
    texts = data.get("text", [])
    for index, word in enumerate(texts):
        word = (word or "").strip()
        if not word:
            continue
        key = (
            int(data["block_num"][index]),
            int(data["par_num"][index]),
            int(data["line_num"][index]),
        )
        lines.setdefault(key, []).append(word)
        try:
            value = float(data["conf"][index])
        except (TypeError, ValueError):
            continue
        if value >= 0:
            confidences.append(value)

    text = "\n".join(" ".join(words) for _, words in sorted(lines.items()))
    average = round(sum(confidences) / len(confidences), 1) if confidences else None
    if average is not None and average < 60:
        warnings.append(f"OCR confidence is low ({average:.0f}%), so some text may be inaccurate.")
    return text, average, warnings
