"""Deterministic symptom intake with verbatim provenance and conservative red flags.

No generative model is used here. Every reported symptom is a verbatim span from
the user's message, and every red flag is a rule match that survives a simple
negation check. The rule set is intentionally conservative, but it is NOT a
substitute for clinical review; a qualified clinician must review the rules and
wording before production use.
"""
from __future__ import annotations

import re
import uuid

from .symptom_models import (
    FollowUpQuestion,
    RedFlag,
    ReportedSymptom,
    SymptomIntakeResponse,
)

_COPY = {
    "en": {
        "disclaimer": (
            "This is a symptom summary, not a diagnosis or prescription. A qualified "
            "healthcare professional must assess your symptoms."
        ),
        "emergency_prefix": "Call your local emergency number now.",
        "emergency_steps": [
            "Call your local emergency number now.",
            "Do not drive yourself if you feel faint, breathless, or confused.",
            "Stay with someone until help arrives.",
        ],
        "routine_steps": [
            "Rest and drink fluids if you can.",
            "Monitor your symptoms and note any changes.",
            "Contact a qualified healthcare professional if symptoms persist, worsen, or worry you.",
            "Seek urgent care if you develop chest pain, difficulty breathing, severe bleeding, fainting, or other red-flag symptoms.",
        ],
        "questions": {
            "onset": "When did you first notice this symptom?",
            "duration": "How long has it been happening?",
            "severity": "How bad is it right now? Choose mild, moderate, or severe.",
            "progression": "Is it getting better, getting worse, or staying the same?",
            "associated": "Do you also have fever, vomiting, a rash, or any other symptom?",
        },
        "reported": "What you reported, in your own words:",
        "details": "Details you added:",
        "missing": "Details still missing:",
        "missing_labels": {
            "onset": "when it started",
            "duration": "how long it has lasted",
            "severity": "how severe it is",
            "progression": "whether it is getting better or worse",
        },
        "follow_up": "Add these details to your description and check again.",
        "no_symptom": "No specific symptom was described.",
    },
    "hi": {
        "disclaimer": (
            "यह लक्षणों का सारांश है, कोई निदान या नुस्खा नहीं। आपके लक्षणों का आकलन "
            "एक योग्य स्वास्थ्य पेशेवर को करना चाहिए।"
        ),
        "emergency_prefix": "तुरंत स्थानीय आपातकालीन नंबर पर कॉल करें।",
        "emergency_steps": [
            "तुरंत स्थानीय आपातकालीन नंबर पर कॉल करें।",
            "यदि आपको चक्कर, सांस लेने में कठिनाई या भ्रम है तो स्वयं गाड़ी न चलाएं।",
            "मदद आने तक किसी के साथ रहें।",
        ],
        "routine_steps": [
            "यदि संभव हो तो आराम करें और तरल पदार्थ पिएं।",
            "अपने लक्षणों पर नज़र रखें और बदलाव नोट करें।",
            "यदि लक्षण बने रहें, बिगड़ें या चिंता हो तो योग्य स्वास्थ्य पेशेवर से संपर्क करें।",
            "सीने में दर्द, सांस लेने में कठिनाई, गंभीर रक्तस्राव, बेहोशी या अन्य चेतावनी संकेत होने पर तुरंत चिकित्सा सहायता लें।",
        ],
        "questions": {
            "onset": "यह कब शुरू हुआ?",
            "duration": "यह कितने समय से चल रहा है?",
            "severity": "यह कितना गंभीर है? जैसे हल्का, मध्यम या गंभीर।",
            "progression": "क्या यह बेहतर हो रहा है, बिगड़ रहा है, या वैसा ही है?",
            "associated": "क्या आपको बुखार, उल्टी या दाने जैसे अन्य लक्षण हैं?",
        },
        "reported": "आपने अपने शब्दों में जो बताया:",
        "details": "आपने जोड़ी गई जानकारी:",
        "missing": "अभी भी अनुपलब्ध जानकारी:",
        "missing_labels": {
            "onset": "यह कब शुरू हुआ",
            "duration": "यह कितने समय से है",
            "severity": "यह कितना गंभीर है",
            "progression": "यह बेहतर हो रहा है या बिगड़ रहा है",
        },
        "follow_up": "आप इन जानकारियों को अपने विवरण में जोड़कर फिर से जाँच सकते हैं।",
        "no_symptom": "कोई विशिष्ट लक्षण नहीं बताया गया।",
    },
    "mr": {
        "disclaimer": (
            "हे लक्षणांचे सारांश आहे, निदान किंवा औषधोपचार नाही. तुमच्या लक्षणांचे मूल्यांकन "
            "पात्र आरोग्य व्यावसायिकाने करावे."
        ),
        "emergency_prefix": "ताबडतोब स्थानिक आपत्कालीन क्रमांकावर कॉल करा.",
        "emergency_steps": [
            "ताबडतोब स्थानिक आपत्कालीन क्रमांकावर कॉल करा.",
            "तुम्हाला चक्कर, दम लागत असेल किंवा गोंधळ होत असेल तर स्वतः गाडी चालवू नका.",
            "मदत येईपर्यंत कोणासोबत तरी राहा.",
        ],
        "routine_steps": [
            "शक्य असल्यास विश्रांती घ्या आणि द्रव प्या.",
            "तुमच्या लक्षणांवर लक्ष ठेवा आणि बदल नोंदवा.",
            "लक्षणे टिकली, वाईट झाली किंवा चिंता वाटली तर पात्र आरोग्य व्यावसायिकाशी संपर्क साधा.",
            "छातीत दुखणे, दम लागणे, गंभीर रक्तस्राव, बेशुद्धी किंवा इतर धोक्याची लक्षणे दिसल्यास तातडीने वैद्यकीय मदत घ्या.",
        ],
        "questions": {
            "onset": "हे कधी सुरू झाले?",
            "duration": "हे किती काळापासून सुरू आहे?",
            "severity": "हे किती गंभीर आहे? उदा. सौम्य, मध्यम किंवा गंभीर.",
            "progression": "ते बरे होत आहे, वाईट होत आहे की तसेच आहे?",
            "associated": "तुम्हाला ताप, उलटी किंवा पुरळ यांसारखी इतर लक्षणे आहेत का?",
        },
        "reported": "तुम्ही तुमच्या शब्दांत जे सांगितले:",
        "details": "तुम्ही जोडलेली माहिती:",
        "missing": "अजूनही अनुपलब्ध माहिती:",
        "missing_labels": {
            "onset": "हे कधी सुरू झाले",
            "duration": "हे किती काळापासून आहे",
            "severity": "हे किती गंभीर आहे",
            "progression": "ते बरे होत आहे की वाईट",
        },
        "follow_up": "तुम्ही ही माहिती तुमच्या वर्णनात जोडून पुन्हा तपासू शकता.",
        "no_symptom": "कोणतेही विशिष्ट लक्षण सांगितले गेले नाही.",
    },
}

_RED_FLAGS = [
    {
        "id": "chest_pain",
        "label": "Chest pain or pressure",
        "patterns": [
            r"\bchest pain\b",
            r"\bchest pressure\b",
            r"\bcrushing chest\b",
            r"\bpain in (the )?chest\b",
            r"सीने में दर्द",
            r"छातीत दुखणे",
        ],
        "guidance": {
            "en": "Chest pain or pressure can be an emergency.",
            "hi": "सीने में दर्द या दबाव आपातकाल हो सकता है।",
            "mr": "छातीत दुखणे किंवा दाब आपत्कालीन स्थिती असू शकते.",
        },
    },
    {
        "id": "breathing_difficulty",
        "label": "Difficulty breathing",
        "patterns": [
            r"\b(can't|cannot|can not|unable to) breathe\b",
            r"\bdifficulty breathing\b",
            r"\bsevere shortness of breath\b",
            r"\bshortness of breath\b",
            r"\bstruggling to breathe\b",
            r"सांस लेने में",
            r"श्वास घेण्यास",
        ],
        "guidance": {
            "en": "Severe difficulty breathing can be an emergency.",
            "hi": "गंभीर सांस लेने में कठिनाई आपातकाल हो सकती है।",
            "mr": "गंभीर दम लागणे ही आपत्कालीन स्थिती असू शकते.",
        },
    },
    {
        "id": "severe_bleeding",
        "label": "Severe or uncontrolled bleeding",
        "patterns": [
            r"\b(severe|heavy|uncontrolled) bleeding\b",
            r"\bbleeding (that )?won't stop\b",
            r"गंभीर रक्तस्राव",
        ],
        "guidance": {
            "en": "Severe or uncontrolled bleeding can be an emergency.",
            "hi": "गंभीर या बेकाबू रक्तस्राव आपातकाल हो सकता है।",
            "mr": "गंभीर किंवा अनियंत्रित रक्तस्राव आपत्कालीन स्थिती असू शकते.",
        },
    },
    {
        "id": "stroke_signs",
        "label": "Possible stroke signs",
        "patterns": [
            r"\bface drooping\b",
            r"\barm weakness\b",
            r"\bslurred speech\b",
            r"\bsudden weakness\b",
            r"\bsudden numbness\b",
            r"चेहरा लटक",
            r"बोलने में परेशानी",
        ],
        "guidance": {
            "en": "Sudden face drooping, arm weakness, or slurred speech can be signs of a stroke.",
            "hi": "अचानक चेहरा लटकना, हाथ में कमजोरी या बोलने में परेशानी स्ट्रोक के संकेत हो सकते हैं।",
            "mr": "अचानक चेहरा लटकणे, हातात अशक्तपणा किंवा बोलण्यात अडचण ही स्ट्रोकची लक्षणे असू शकतात.",
        },
    },
    {
        "id": "self_harm",
        "label": "Thoughts of self-harm",
        "patterns": [
            r"\bsuicidal\b",
            r"\bkill myself\b",
            r"\bend my life\b",
            r"\bself[- ]harm\b",
            r"आत्महत्या",
            r"स्वतःला इजा",
        ],
        "guidance": {
            "en": "Thoughts of self-harm need immediate support. If you are in immediate danger, call your local emergency number or a local crisis line now.",
            "hi": "आत्म-नुकसान के विचारों के लिए तत्काल सहायता आवश्यक है। यदि आप तत्काल खतरे में हैं, तो अभी स्थानीय आपातकालीन नंबर या स्थानीय संकट हेल्पलाइन पर कॉल करें।",
            "mr": "स्वतःला इजा करण्याच्या विचारांसाठी तातडीने मदत आवश्यक आहे. तुम्ही तात्काळ धोक्यात असल्यास आत्ताच स्थानिक आपत्कालीन क्रमांकावर किंवा स्थानिक संकट हेल्पलाइनवर कॉल करा.",
        },
    },
    {
        "id": "anaphylaxis",
        "label": "Possible severe allergic reaction",
        "patterns": [
            r"\banaphylaxis\b",
            r"\bthroat (is )?swelling\b",
            r"\bswollen tongue\b",
            r"\bsevere allergic reaction\b",
            r"गले में सूजन",
            r"घसा सुजला",
        ],
        "guidance": {
            "en": "A severe allergic reaction with throat or tongue swelling can be an emergency.",
            "hi": "गले या जीभ में सूजन के साथ गंभीर एलर्जी प्रतिक्रिया आपातकाल हो सकती है।",
            "mr": "घसा किंवा जीभ सुजण्यासह गंभीर अॅलर्जी प्रतिक्रिया आपत्कालीन स्थिती असू शकते.",
        },
    },
    {
        "id": "loss_of_consciousness",
        "label": "Fainting or loss of consciousness",
        "patterns": [
            r"\bunconscious\b",
            r"\bpassed out\b",
            r"\bfainted\b",
            r"बेहोश",
            r"बेशुद्ध",
        ],
        "guidance": {
            "en": "Fainting or loss of consciousness needs urgent assessment.",
            "hi": "बेहोशी या चेतना खोने का तत्काल आकलन आवश्यक है।",
            "mr": "बेशुद्धी किंवा शुद्ध हरवण्याचे तातडीने मूल्यांकन आवश्यक आहे.",
        },
    },
    {
        "id": "seizure",
        "label": "Seizure",
        "patterns": [r"\bseizure\b", r"\bconvulsion\b", r"दौरा", r"झटके"],
        "guidance": {
            "en": "A seizure needs urgent medical assessment.",
            "hi": "दौरे का तत्काल चिकित्सकीय आकलन आवश्यक है।",
            "mr": "झटक्यांचे तातडीने वैद्यकीय मूल्यांकन आवश्यक आहे.",
        },
    },
]

_NEGATION_BEFORE = re.compile(
    r"\b(no|without|denies|deny|never|not)\s+(?:\w+\s+){0,2}$",
    re.IGNORECASE,
)
_NEGATION_AFTER = re.compile(r"^(?:\s+\w+){0,2}\s+(नहीं|नाही)\b", re.IGNORECASE)

_EN_SYMPTOM_KEYWORDS = [
    "fever",
    "cough",
    "headache",
    "sore throat",
    "runny nose",
    "congestion",
    "shortness of breath",
    "wheezing",
    "chest pain",
    "palpitations",
    "nausea",
    "vomiting",
    "diarrhea",
    "constipation",
    "abdominal pain",
    "stomach pain",
    "rash",
    "itching",
    "swelling",
    "dizziness",
    "fainting",
    "fatigue",
    "tiredness",
    "joint pain",
    "back pain",
    "muscle pain",
    "burning urination",
    "frequent urination",
    "blurred vision",
    "ear pain",
    "toothache",
    "bleeding",
    "bruising",
    "chills",
    "sweating",
    "body ache",
    "heart racing",
    "burning when urinating",
]
_LOCAL_SYMPTOM_KEYWORDS = [
    "बुखार",
    "खांसी",
    "सिरदर्द",
    "दर्द",
    "उल्टी",
    "दस्त",
    "चक्कर",
    "थकान",
    "खुजली",
    "सूजन",
    "ठंड",
    "पसीना",
    "जुकाम",
    "गले में दर्द",
    "ताप",
    "खोकला",
    "डोकेदुखी",
    "वेदना",
    "उलटी",
    "जुलाब",
    "चक्कर",
    "थकवा",
    "खाज",
    "सूज",
    "थंडी",
    "घाम",
    "सर्दी",
    "घसा दुखणे",
    "नाक बहना",
    "शरीर में दर्द",
    "सांस लेने में कठिनाई",
    "सीने में दर्द",
    "घरघराहट",
    "दिल की धड़कन तेज",
    "मतली",
    "कब्ज",
    "पेट दर्द",
    "दाने",
    "कमर दर्द",
    "जोड़ों में दर्द",
    "पेशाब में जलन",
    "धुंधला दिखना",
    "कान दर्द",
    "दांत दर्द",
    "ताप",
    "खोकला",
    "डोकेदुखी",
    "घसा दुखणे",
    "नाक वाहणे",
    "अंगदुखी",
    "थकवा",
    "दम लागणे",
    "छातीत दुखणे",
    "श्वास घेताना घरघर",
    "हृदयाचे ठोके वेगाने",
    "मळमळ",
    "उलटी",
    "जुलाब",
    "बद्धकोष्ठता",
    "पोटदुखी",
    "पुरळ",
    "खाज",
    "सूज",
    "पाठदुखी",
    "सांधेदुखी",
    "लघवीत जळजळ",
    "अस्पष्ट दिसणे",
    "कानदुखी",
    "दातदुखी",
]
_EN_SYMPTOM_RE = re.compile(
    r"\b(" + "|".join(re.escape(keyword) for keyword in _EN_SYMPTOM_KEYWORDS) + r")\b",
    re.IGNORECASE,
)
_SENTENCE = re.compile(r"[^.!?;\n]+")

_NUMBER_WORDS = "one|two|three|four|five|six|seven|eight|nine|ten"
_DURATION = re.compile(
    rf"\b(?:{_NUMBER_WORDS}|\d+)\s*(?:hour|day|week|month|year)s?\b"
    r"|\d+\s*(?:दिन|हफ्ते|महीने|वर्ष|दिवस|आठवडे|महिने)",
    re.IGNORECASE,
)
_TIME_ANCHOR = re.compile(
    rf"\b(?:since|started|began|yesterday|today|last night|this morning|this week|last week)\b"
    rf"|\b(?:{_NUMBER_WORDS}|\d+)\s*(?:hour|day|week|month|year)s?\s*ago\b"
    r"|कब से|कधीपासून",
    re.IGNORECASE,
)
_CLEAR_ANCHOR = re.compile(
    rf"\b(?:yesterday|today|last night|this morning)\b"
    rf"|\b(?:{_NUMBER_WORDS}|\d+)\s*(?:hour|day|week|month|year)s?\s*ago\b"
    r"|कल|आज|काल",
    re.IGNORECASE,
)
_SEVERITY = re.compile(
    r"\b(?:mild|moderate|severe|unbearable|worst|slight|bad|\d+\s*(?:/|out of)\s*10)\b"
    r"|हल्का|मध्यम|गंभीर|सौम्य",
    re.IGNORECASE,
)
_PROGRESSION = re.compile(
    r"\b(?:better|worse|same|improving|improved|getting worse|getting better|unchanged|stable)\b"
    r"|बेहतर|बिगड़|वैसा ही|बरे|वाईट|तसेच",
    re.IGNORECASE,
)
_ASSOCIATED = re.compile(
    r"\b(?:also|another|other symptoms?|any other|fever|vomiting|nausea|rash|chills|sweating)\b"
    r"|भी|अन्य|बुखार|उल्टी|दाने|ताप|उलटी|पुरळ",
    re.IGNORECASE,
)


def _is_negated(text: str, start: int, end: int) -> bool:
    before = text[max(0, start - 24):start]
    after = text[end:end + 24]
    return bool(_NEGATION_BEFORE.search(before) or _NEGATION_AFTER.search(after))


def detect_red_flags(text: str, language: str) -> list[RedFlag]:
    found: list[RedFlag] = []
    seen: set[str] = set()
    for rule in _RED_FLAGS:
        if rule["id"] in seen:
            continue
        for pattern in rule["patterns"]:
            match = re.search(pattern, text, re.IGNORECASE)
            if not match or _is_negated(text, match.start(), match.end()):
                continue
            seen.add(rule["id"])
            found.append(
                RedFlag(
                    id=rule["id"],
                    label=rule["label"],
                    matchedText=match.group(0),
                    guidance=rule["guidance"].get(language, rule["guidance"]["en"]),
                )
            )
            break
    return found


def _has_symptom_keyword(text: str) -> bool:
    return bool(_EN_SYMPTOM_RE.search(text)) or any(
        keyword in text for keyword in _LOCAL_SYMPTOM_KEYWORDS
    )


def extract_symptoms(text: str) -> list[ReportedSymptom]:
    results: list[ReportedSymptom] = []
    seen: set[str] = set()
    for match in _SENTENCE.finditer(text):
        segment = match.group(0)
        stripped = segment.strip()
        if not stripped or not _has_symptom_keyword(stripped):
            continue
        start = match.start() + (len(segment) - len(segment.lstrip()))
        key = re.sub(r"\s+", " ", stripped.lower())
        if key in seen:
            continue
        seen.add(key)
        results.append(
            ReportedSymptom(wording=stripped, start=start, end=start + len(stripped))
        )
        if len(results) >= 8:
            break

    if not results:
        stripped = text.strip()
        if stripped:
            start = text.index(stripped)
            results.append(
                ReportedSymptom(wording=stripped, start=start, end=start + len(stripped))
            )
    return results


def _follow_up_questions(
    text: str, language: str, asked_questions: list[str]
) -> list[FollowUpQuestion]:
    copy = _COPY[language]
    asked = {question for question in asked_questions if isinstance(question, str)}

    has_duration = bool(_DURATION.search(text))
    has_anchor = bool(_TIME_ANCHOR.search(text))
    has_onset = has_duration or has_anchor

    candidates: list[str] = []
    if not has_onset:
        candidates.append("onset")
    elif not has_duration and not _CLEAR_ANCHOR.search(text):
        candidates.append("duration")
    if not _SEVERITY.search(text):
        candidates.append("severity")
    if not _PROGRESSION.search(text):
        candidates.append("progression")
    if not _ASSOCIATED.search(text):
        candidates.append("associated")

    questions: list[FollowUpQuestion] = []
    for question_id in candidates:
        if question_id in asked:
            continue
        questions.append(
            FollowUpQuestion(id=question_id, question=copy["questions"][question_id])
        )
        if len(questions) >= 3:
            break
    return questions


def parse_next_steps(text: str) -> list[str]:
    """Parse AI bullet points, with a plain-line fallback for providers that omit bullets."""
    bullet_steps: list[str] = []
    plain_lines: list[str] = []
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        match = re.match(r"^\s*(?:[-*•]|\d+[.)])\s+(.*)$", line)
        if match:
            bullet_steps.append(match.group(1).strip())
        else:
            plain_lines.append(stripped)

    steps = bullet_steps if bullet_steps else plain_lines
    cleaned: list[str] = []
    for step in steps:
        value = step.strip().rstrip(".")
        if len(value) < 3 or len(value) > 400:
            continue
        cleaned.append(value)
        if len(cleaned) >= 5:
            break
    return cleaned if len(cleaned) >= 2 else []


_DETAIL_LABELS = (
    "When it started",
    "How long it has lasted",
    "How severe it is",
    "Whether it is getting better or worse",
    "Other symptoms",
)


def _extract_details(text: str) -> list[str]:
    details: list[str] = []
    for label in _DETAIL_LABELS:
        match = re.search(rf"{re.escape(label)}:\s*([^.]*)", text, re.IGNORECASE)
        value = match.group(1).strip() if match else ""
        if value:
            details.append(value)
    return details


def _build_summary(
    symptoms: list[ReportedSymptom],
    text: str,
    language: str,
    red_flags: list[RedFlag],
) -> str:
    copy = _COPY[language]
    if symptoms:
        body = " ".join(symptom.wording for symptom in symptoms)
    else:
        body = text.strip() or copy["no_symptom"]

    lines = [f'{copy["reported"]} "{body}"']
    details = _extract_details(text)
    if details:
        lines.append(f'{copy["details"]} {"; ".join(details)}.')
    missing: list[str] = []
    if not _TIME_ANCHOR.search(text) and not _DURATION.search(text):
        missing.append(copy["missing_labels"]["onset"])
    if not _SEVERITY.search(text):
        missing.append(copy["missing_labels"]["severity"])
    if not _PROGRESSION.search(text):
        missing.append(copy["missing_labels"]["progression"])
    if missing:
        lines.append(f'{copy["missing"]} {", ".join(missing)}.')
    if red_flags:
        lines.append(copy["emergency_prefix"])
    return "\n\n".join(lines)


def run_symptom_intake(
    message: str, language: str, asked_questions: list[str]
) -> SymptomIntakeResponse:
    lang = language if language in _COPY else "en"
    text = message.strip()
    red_flags = detect_red_flags(text, lang)
    emergency = bool(red_flags)
    symptoms = extract_symptoms(text)

    emergency_guidance = None
    if emergency:
        guidance = " ".join(dict.fromkeys(flag.guidance for flag in red_flags))
        emergency_guidance = f"{_COPY[lang]['emergency_prefix']} {guidance}"

    return SymptomIntakeResponse(
        reportedSymptoms=symptoms,
        redFlags=red_flags,
        emergency=emergency,
        emergencyGuidance=emergency_guidance,
        followUpQuestions=(
            [] if emergency else _follow_up_questions(text, lang, asked_questions)
        ),
        summary=_build_summary(symptoms, text, lang, red_flags),
        nextSteps=(
            list(_COPY[lang]["emergency_steps"])
            if emergency
            else list(_COPY[lang]["routine_steps"])
        ),
        disclaimer=_COPY[lang]["disclaimer"],
        language=lang,
        requestId=uuid.uuid4().hex,
    )
