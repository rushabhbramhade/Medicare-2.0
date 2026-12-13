from app.symptom_intake import parse_next_steps, run_symptom_intake


def test_normal_complete_report():
    result = run_symptom_intake(
        "I have had a mild headache for two days, severity 3/10, and it is getting better.",
        "en",
        [],
    )
    assert result.emergency is False
    assert any("headache" in symptom.wording.lower() for symptom in result.reportedSymptoms)
    ids = {question.id for question in result.followUpQuestions}
    assert "onset" not in ids
    assert "severity" not in ids
    assert "progression" not in ids
    assert result.disclaimer
    assert result.nextSteps


def test_incomplete_report_asks_bounded_questions():
    result = run_symptom_intake("I have a cough.", "en", [])
    assert result.emergency is False
    assert 1 <= len(result.followUpQuestions) <= 3
    ids = {question.id for question in result.followUpQuestions}
    assert "onset" in ids
    assert "severity" in ids


def test_duplicate_question_prevention():
    result = run_symptom_intake("I have a cough.", "en", ["onset", "severity"])
    ids = {question.id for question in result.followUpQuestions}
    assert "onset" not in ids
    assert "severity" not in ids


def test_urgent_chest_pain():
    result = run_symptom_intake("I have chest pain and shortness of breath.", "en", [])
    assert result.emergency is True
    assert {flag.id for flag in result.redFlags} >= {"chest_pain", "breathing_difficulty"}
    assert result.followUpQuestions == []
    assert result.emergencyGuidance is not None
    assert "emergency" in result.emergencyGuidance.lower()
    assert any("Call" in step for step in result.nextSteps)


def test_negated_red_flag_is_not_emergency():
    result = run_symptom_intake("I have no chest pain, just a mild cough.", "en", [])
    assert result.emergency is False
    assert all(flag.id != "chest_pain" for flag in result.redFlags)
    assert any("cough" in symptom.wording.lower() for symptom in result.reportedSymptoms)


def test_ambiguous_message_preserves_wording():
    result = run_symptom_intake("I don't feel well.", "en", [])
    assert result.reportedSymptoms[0].wording == "I don't feel well."
    assert result.summary.startswith("What you reported")


def test_hindi_copy():
    result = run_symptom_intake("मुझे बुखार है।", "hi", [])
    assert result.language == "hi"
    assert result.disclaimer
    assert any("बुखार" in symptom.wording for symptom in result.reportedSymptoms)
    assert any("?" in question.question for question in result.followUpQuestions)


def test_summary_includes_guided_answers():
    result = run_symptom_intake(
        "Symptoms: Fever, Cough. When it started: 2 days ago. "
        "How severe it is: Mild. Whether it is getting better or worse: Getting better.",
        "en",
        ["onset", "severity", "progression"],
    )
    assert "Details you added:" in result.summary
    assert "2 days ago" in result.summary
    assert "Mild" in result.summary
    assert "Getting better" in result.summary
    assert result.followUpQuestions == []


def test_marathi_symptom_label_is_detected():
    result = run_symptom_intake("ताप आणि खोकला", "mr", [])
    assert any("ताप" in symptom.wording for symptom in result.reportedSymptoms)


def test_parse_ai_next_steps_accepts_bullets():
    steps = parse_next_steps(
        "- Rest and drink fluids.\n- Monitor your temperature twice a day.\n"
        "- Contact a clinician if the fever lasts more than three days."
    )
    assert len(steps) == 3
    assert steps[0] == "Rest and drink fluids"
    assert "Monitor your temperature" in steps[1]


def test_parse_ai_next_steps_accepts_numbered_list():
    steps = parse_next_steps("1. Rest.\n2. Drink fluids.\n3. Seek urgent care for red-flag symptoms.")
    assert len(steps) == 3
    assert steps[2] == "Seek urgent care for red-flag symptoms"


def test_parse_ai_next_steps_rejects_prose():
    assert parse_next_steps("You should probably rest and see how you feel tomorrow.") == []


def test_rules_next_steps_are_marked_as_rules():
    result = run_symptom_intake("I have a mild cough.", "en", [])
    assert result.nextStepsSource == "rules"
