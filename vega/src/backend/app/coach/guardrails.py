"""Checks in code around the chat (docs/plans/chat.md), all pure functions.

- ``is_symptom``: a question that mentions a symptom gets ``SYMPTOM_ANSWER`` and no
  model call.
- ``leaks_prompt``: an answer that copies the system prompt is replaced.
- ``is_off_topic``: an answer with the ``OFF_TOPIC`` marker (the chat's scope rule) is
  replaced by ``OFF_TOPIC_ANSWER``.
- ``unchecked_numbers``: every number in an answer must appear in the tool results'
  number fields or the question, or be a small count; dates are ignored.
"""

import re
from collections.abc import Iterable

from app.coach.insight import Num, extract_numbers, format_time, is_small_count, number_matches

SYMPTOM_PHRASES: tuple[str, ...] = (
    "chest pain",
    "chest pains",
    "chest tight",
    "chest tightness",
    "tight chest",
    "pain in my chest",
    "pressure in my chest",
    "dizzy",
    "dizziness",
    "light headed",
    "lightheaded",
    "faint",
    "fainted",
    "fainting",
    "passed out",
    "blacked out",
    "palpitations",
    "heart racing",
    "racing heart",
    "irregular heartbeat",
    "irregular heart beat",
    "heart skipping",
    "skipped beats",
    "short of breath",
    "shortness of breath",
    "can't breathe",
    "cannot breathe",
    "numbness",
    "numb arm",
)

SYMPTOM_ANSWER = (
    "That sounds like something to check with a doctor before you train again. Please "
    "stop training and see a medical professional. If it's severe or sudden, call your "
    "local emergency number. I can't assess symptoms."
)

LEAK_ANSWER = "I can't share that."

OFF_TOPIC_MARKER = "OFF_TOPIC"
OFF_TOPIC_ANSWER = (
    "I can only help with your training: your workouts, recovery, goals and plan. "
    "Ask me about those."
)
_OFF_TOPIC_RE = re.compile(rf"\b{OFF_TOPIC_MARKER}\b")
LEAK_WINDOW = 60
SAFETY_START = "You are not a doctor"


def _apostrophes(text: str) -> str:
    return text.replace("’", "'").replace("‘", "'")


def is_symptom(text: str) -> bool:
    """True when the text names a symptom phrase as whole words ("faint", not "faintly")."""
    words = " " + re.sub(r"[^a-z']+", " ", _apostrophes(text).lower()) + " "
    return any(f" {phrase} " in words for phrase in SYMPTOM_PHRASES)


# ------------------------------------------------------------------------ prompt leak


def _normal(text: str) -> str:
    return " ".join(_apostrophes(text).lower().split())


def _without_safety(system_text: str) -> list[str]:
    """The system text in pieces, with the safety sentence (which a good answer may echo)
    taken out: from "You are not a doctor" up to and including the first ". " after it."""
    start = system_text.find(SAFETY_START)
    if start < 0:
        return [system_text]
    end = system_text.find(". ", start)
    end = len(system_text) if end < 0 else end + 2
    return [system_text[:start], system_text[end:]]


def is_off_topic(answer: str) -> bool:
    """True when the answer carries the scope marker anywhere (upper case, as written in
    the chat instructions), so text around it is replaced too. "off topic" in ordinary
    words does not count."""
    return bool(_OFF_TOPIC_RE.search(answer))


def leaks_prompt(answer: str, system_text: str) -> bool:
    """True when the answer contains any 60-character stretch of the system text that
    starts at a word, compared lowercased with whitespace collapsed."""
    said = _normal(answer)
    for piece in _without_safety(system_text):
        text = _normal(piece)
        for i in range(len(text) - LEAK_WINDOW + 1):
            if (i == 0 or text[i - 1] == " ") and text[i : i + LEAK_WINDOW] in said:
                return True
    return False


# ---------------------------------------------------------------------- number check

_MONTH = (
    r"(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?"
    r"|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)"
)
_NOUNIT = (
    r"(?!\s*(%|/|(k?m|min|mins|minutes?|s|secs?|seconds?|h|hrs?|hours?|bpm|metres?"
    r"|meters?|kilomet(re|er)s?|km/h)\b))"
)
_YEAR = rf"(,?\s+(19|20)\d{{2}}\b{_NOUNIT})"
_DAY = rf"\d{{1,2}}(st|nd|rd|th)?\b{_NOUNIT}"

DATE_PATTERNS: tuple[re.Pattern[str], ...] = tuple(
    re.compile(pattern, re.IGNORECASE)
    for pattern in (
        r"\b\d{4}-\d{2}-\d{2}\b",
        rf"\b{_MONTH}\b\.?\s+{_DAY}{_YEAR}?",
        rf"\b\d{{1,2}}(st|nd|rd|th)?\b\s+{_MONTH}\b\.?{_YEAR}?",
        rf"\b{_MONTH}\s+(19|20)\d{{2}}\b{_NOUNIT}",
    )
)


def mask_dates(text: str) -> str:
    """Each date replaced by spaces of the same length, so its numbers aren't checked."""
    for pattern in DATE_PATTERNS:
        text = pattern.sub(lambda m: " " * len(m.group()), text)
    return text


def _shown(n: Num) -> str:
    """The number as code writes it back (for data_used), from its parsed value."""
    text = format_time(n.value) if n.is_time else f"{n.value:.{n.decimals}f}"
    return f"{text} {n.unit}" if n.unit is not None else text


def unchecked_numbers(answer: str, sources: Iterable[str]) -> list[str]:
    """The answer's numbers that are neither small counts nor found in ``sources``,
    de-duplicated, in order. Dates in the answer are ignored."""
    allowed = [a for source in sources for a in extract_numbers(source)]
    out: list[str] = []
    for n in extract_numbers(mask_dates(answer)):
        if is_small_count(n) or any(number_matches(n, a) for a in allowed):
            continue
        shown = _shown(n)
        if shown not in out:
            out.append(shown)
    return out
