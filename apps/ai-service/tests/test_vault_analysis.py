import asyncio

from app.config import Settings
from app.extraction import ExtractionResult
from app.openrouter_client import OpenRouterError
from app.vault_analysis import analyze_document

LAB_TEXT = """Complete Blood Count
Hemoglobin 13.5 g/dL (reference 13.0 - 17.0)
Creatinine 1.4 mg/dL (reference 0.7 - 1.3)
Total Cholesterol 180 mg/dL (reference 125 - 200)
"""


def _settings() -> Settings:
    return Settings(openrouter_api_key="test-key", openrouter_model="test/model")


def test_lab_parser_keeps_reference_range_out_of_the_name():
    from app.lab_parser import compare_to_reference, parse_lab_values

    values = parse_lab_values(LAB_TEXT)

    assert [(item.name, item.value, item.unit, item.reference) for item in values] == [
        ("Hemoglobin", "13.5", "g/dL", "13.0–17.0"),
        ("Creatinine", "1.4", "mg/dL", "0.7–1.3"),
        ("Total Cholesterol", "180", "mg/dL", "125–200"),
    ]
    assert compare_to_reference(values[0].value, values[0].reference) == "within"
    assert compare_to_reference(values[1].value, values[1].reference) == "above"


def test_lab_parser_supports_colon_and_dash_separators():
    from app.lab_parser import parse_lab_values

    values = parse_lab_values(
        "Hemoglobin: 13.5 g/dL (13.0-17.0)\nCreatinine - 1.4 mg/dL (0.7-1.3)"
    )

    assert [(item.name, item.value) for item in values] == [
        ("Hemoglobin", "13.5"),
        ("Creatinine", "1.4"),
    ]


def test_provider_failure_falls_back_to_printed_ranges(monkeypatch):
    async def fail(*args, **kwargs):
        raise OpenRouterError("provider unavailable")

    monkeypatch.setattr("app.openrouter_client.OpenRouterClient.decide", fail)
    extraction = ExtractionResult(text=LAB_TEXT, method="text", characters=len(LAB_TEXT))

    result = asyncio.run(
        analyze_document(extraction, "lab.txt", "text/plain", "en", _settings())
    )

    assert result.status in {"partial", "unavailable"}
    assert result.findings
    assert any("unavailable" in note.lower() for note in result.safetyContext)
    assert result.extractionNotes.charactersExtracted == len(LAB_TEXT)


def test_empty_provider_answers_use_heuristics(monkeypatch):
    async def empty(*args, **kwargs):
        return {}

    monkeypatch.setattr("app.openrouter_client.OpenRouterClient.decide", empty)
    extraction = ExtractionResult(text=LAB_TEXT, method="text", characters=len(LAB_TEXT))

    result = asyncio.run(
        analyze_document(extraction, "lab.txt", "text/plain", "en", _settings())
    )

    assert result.findings
    assert result.status in {"completed", "partial"}
    assert result.contextSummary


def test_empty_text_is_unavailable():
    extraction = ExtractionResult(text="", method="none", characters=0)

    result = asyncio.run(
        analyze_document(extraction, "scan.png", "image/png", "en", _settings())
    )

    assert result.status == "unavailable"
    assert result.message


def test_imaging_detection_and_json_parsing():
    from app.vault_analysis import _looks_like_imaging, _parse_json_object

    assert _looks_like_imaging("chest_xray.png", "")
    assert _looks_like_imaging("scan.png", "RADIOLOGY REPORT")
    assert not _looks_like_imaging("blood-test.pdf", "Haemoglobin 13.5")
    assert _parse_json_object('```json\n{"image_type": "X-ray"}\n```') == {"image_type": "X-ray"}
    assert _parse_json_object("not json") is None


def test_image_analysis_uses_vision_and_reports_limits(monkeypatch):
    async def fake_image(*args, **kwargs):
        return (
            '{"image_type":"Chest X-ray","body_part":"Chest","view":"PA",'
            '"visible_text":["CHEST PA"],"technical_observations":["Centered"],'
            '"radiologist_report_visible":false,"limitations":["No written report"],'
            '"next_step":"Ask for the radiologist report."}',
            "gemini-flash-lite-latest",
        )

    monkeypatch.setattr("app.gemini_client.GeminiClient.analyze_image", fake_image)
    settings = Settings(
        openrouter_api_key="test-key",
        openrouter_model="test/model",
        gemini_api_key="test-gemini-key",
    )
    extraction = ExtractionResult(text="", method="none", characters=0)

    result = asyncio.run(
        analyze_document(extraction, "chest_xray.png", "image/png", "en", settings, b"fake-image")
    )

    assert result.status == "completed"
    assert result.provider == "gemini"
    assert result.documentType == "Chest X-ray"
    assert any(finding.finding == "What this analysis cannot do" for finding in result.findings)
    assert any("not a diagnosis" in item.lower() for item in result.safetyContext)


def test_image_analysis_uses_ocr_text_when_vision_is_unavailable(monkeypatch):
    from app.gemini_client import GeminiError

    async def fail_image(*args, **kwargs):
        raise GeminiError("vision provider unavailable")

    async def empty(*args, **kwargs):
        return {}

    monkeypatch.setattr("app.gemini_client.GeminiClient.analyze_image", fail_image)
    monkeypatch.setattr("app.openrouter_client.OpenRouterClient.decide", empty)
    settings = Settings(
        openrouter_api_key="test-key",
        openrouter_model="test/model",
        gemini_api_key="test-gemini-key",
    )
    extraction = ExtractionResult(text=LAB_TEXT, method="image_ocr", characters=len(LAB_TEXT))

    result = asyncio.run(
        analyze_document(extraction, "chest_xray.png", "image/png", "en", settings, b"fake-image")
    )

    assert result.provider == "openrouter"
    assert result.status in {"completed", "partial"}
    assert result.findings
    assert result.extractionNotes.charactersExtracted == len(LAB_TEXT)


def test_image_analysis_falls_back_to_partial_not_unavailable(monkeypatch):
    from app.gemini_client import GeminiError

    async def fail_image(*args, **kwargs):
        raise GeminiError("vision provider unavailable")

    monkeypatch.setattr("app.gemini_client.GeminiClient.analyze_image", fail_image)
    settings = Settings(
        openrouter_api_key="test-key",
        openrouter_model="test/model",
        gemini_api_key="test-gemini-key",
    )
    extraction = ExtractionResult(text="", method="none", characters=0)

    result = asyncio.run(
        analyze_document(extraction, "chest_xray.png", "image/png", "en", settings, b"fake-image")
    )

    assert result.status == "partial"
    assert result.message
    assert result.provider == "gemini"
