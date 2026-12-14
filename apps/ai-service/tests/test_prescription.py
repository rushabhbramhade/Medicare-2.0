import pytest

from app.extraction import ExtractionError
from app.prescription import extract_prescription, parse_candidates


def test_parses_strength_frequency_and_duration():
    candidates = parse_candidates("Tab. Paracetamol 500 mg 1-0-1 x 5 days")

    assert len(candidates) == 1
    item = candidates[0]
    assert item.name == "Paracetamol"
    assert item.strength == "500 mg"
    assert item.form == "tablet"
    assert item.frequency == "1-0-1"
    assert item.duration == "x 5 days"
    assert item.confidence == "high"


def test_parses_capsule_line():
    candidates = parse_candidates("Cap Amoxicillin 500mg BD for 7 days")

    assert len(candidates) == 1
    assert candidates[0].name == "Amoxicillin"
    assert candidates[0].form == "capsule"
    assert candidates[0].frequency == "BD"


def test_does_not_treat_lab_lines_as_medicines():
    candidates = parse_candidates("Complete Blood Count\nHemoglobin 13.5 g/dL\nCreatinine 1.4 mg/dL")

    assert candidates == []


def test_parses_name_first_line():
    candidates = parse_candidates(
        "Paracetamol 500 mg tablet\nTake 1 tablet twice daily after food for 3 days"
    )

    assert len(candidates) == 1
    item = candidates[0]
    assert item.name == "Paracetamol"
    assert item.strength == "500 mg"
    assert item.form == "tablet"
    assert item.confidence == "medium"


def test_parses_name_first_line_with_frequency():
    candidates = parse_candidates("Metformin 500 mg BD for 30 days")

    assert len(candidates) == 1
    assert candidates[0].name == "Metformin"
    assert candidates[0].frequency == "BD"
    assert candidates[0].duration == "for 30 days"


def test_does_not_treat_instruction_lines_as_medicines():
    candidates = parse_candidates("Take 1 tablet twice daily after food for 3 days")

    assert candidates == []


def test_extract_prescription_from_text():
    result = extract_prescription(
        b"Tab Paracetamol 500 mg 1-0-1 x 5 days\n",
        "text/plain",
        "rx.txt",
        "en",
    )

    assert result.method == "text"
    assert len(result.medicines) == 1
    assert result.medicines[0].name == "Paracetamol"
    assert any("Candidates only" in note for note in result.notes)


def test_empty_document_is_rejected():
    with pytest.raises(ExtractionError):
        extract_prescription(b"", "text/plain", "rx.txt", "en")


def test_parses_numbered_list_and_word_frequency():
    candidates = parse_candidates(
        "1. Paracetamol 500 mg tablet\nTake 1 tablet twice daily for 3 days\n"
        "2. Cetirizine 10 mg tablet\nTake 1 tablet at night for 5 days"
    )

    assert [item.name for item in candidates] == ["Paracetamol", "Cetirizine"]
    assert candidates[0].frequency == "BD"
    assert candidates[0].duration == "for 3 days"
    assert candidates[1].frequency == "HS"
    assert candidates[1].duration == "for 5 days"
