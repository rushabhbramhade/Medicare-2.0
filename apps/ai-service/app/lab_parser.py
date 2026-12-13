"""Conservative extraction of numeric findings from document text.

This parser only copies values that appear in the text. It never invents a
value, unit or reference range. The decisions model may later classify a value
against the printed range, but the value itself always comes from the document.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

_NUM = r"-?\d{1,3}(?:,\d{3})*(?:\.\d+)?|-?\d+(?:\.\d+)?"

_LINE_WITH_COLON = re.compile(
    rf"^(?P<name>[A-Za-z][A-Za-z0-9 /%()._\-]{{1,60}}?)\s*[:\-]\s*"
    rf"(?P<value>{_NUM})\s*"
    rf"(?P<unit>[A-Za-z/%µμ][A-Za-z0-9/%µμ^.\-]*)?\s*"
    rf"(?P<rest>.*)$"
)

_LINE_WITHOUT_COLON = re.compile(
    rf"^(?P<name>[A-Za-z][A-Za-z /%()._\-]{{2,60}}?)\s+"
    rf"(?P<value>{_NUM})\s*"
    rf"(?P<unit>[A-Za-z/%µμ][A-Za-z0-9/%µμ^.\-]*)?\s*"
    rf"(?P<rest>.*)$"
)

_RANGE = re.compile(
    rf"(?P<low>{_NUM})\s*(?:-|–|—|to)\s*(?P<high>{_NUM})",
    re.IGNORECASE,
)

_SKIP = re.compile(
    r"^(page|date|time|tel|phone|fax|mobile|address|invoice|receipt|id|ref(erence)?\s*(no|number))\b",
    re.IGNORECASE,
)


@dataclass
class LabValue:
    name: str
    value: str
    unit: str
    reference: str


def parse_lab_values(text: str, limit: int = 20) -> list[LabValue]:
    values: list[LabValue] = []
    seen: set[tuple[str, str]] = set()

    for raw in (text or "").splitlines():
        line = raw.strip()
        if not line or len(line) > 200:
            continue
        if _SKIP.match(line):
            continue

        match = _LINE_WITH_COLON.match(line) or _LINE_WITHOUT_COLON.match(line)
        if not match:
            continue

        name = (match.group("name") or "").strip(" :-")
        value = (match.group("value") or "").strip()
        unit = (match.group("unit") or "").strip()
        rest = (match.group("rest") or "").strip()
        if len(name) < 2:
            continue

        range_match = _RANGE.search(rest) or _RANGE.search(line)
        reference = (
            f"{range_match.group('low')}–{range_match.group('high')}" if range_match else ""
        )

        # Require a unit or a reference range; this filters dates and phone numbers.
        if not unit and not reference:
            continue

        key = (name.lower(), value)
        if key in seen:
            continue
        seen.add(key)
        values.append(
            LabValue(name=name[:80], value=value, unit=unit, reference=reference)
        )
        if len(values) >= limit:
            break

    return values


def compare_to_reference(value: str, reference: str) -> str:
    """Compare a parsed value with the printed range. Returns a decision key."""
    if not reference:
        return "not_stated"
    try:
        numeric = float(value.replace(",", ""))
        normalized = reference.replace("–", "-").replace("—", "-")
        low_text, high_text = normalized.split("-", 1)
        low = float(low_text.replace(",", ""))
        high = float(high_text.replace(",", ""))
    except (TypeError, ValueError):
        return "unclear"

    if numeric < low:
        return "below"
    if numeric > high:
        return "above"
    return "within"
