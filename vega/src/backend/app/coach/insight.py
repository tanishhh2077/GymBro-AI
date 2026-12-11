"""Post-activity insight: code computes, the model interprets, code checks.

1. ``build_insight_facts`` turns one activity, the athlete's earlier activities,
   the week's load and the training flags into a flat dict of display strings.
   Code computes every comparison and writes its direction in words. With fewer
   than 3 earlier same-sport sessions in 28 days the data is thin, and the
   baseline and comparison keys are left out.
2. ``generate_insight`` sends the facts to the model (escaped JSON in
   ``<athlete_data>``) and asks for structured JSON.
3. ``check_insight`` checks every cited key, every number and every comparison
   word against the facts. A failing observation is dropped; a failing headline,
   cause or suggestion costs one repair retry, then the result is ``unavailable``.

The design and its reasons: docs/plans/activity-insight.md.
"""

import datetime as dt
import re
import time
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.coach import prompts
from app.coach.client import CoachClient, CoachReply, CoachRequest
from app.coach.errors import CoachBadOutput

# Re-exported from here too: tests and the router import them from app.coach.insight.
from app.coach.structured import (  # noqa: F401
    INSIGHT_FIELDS as OUTPUT_FIELDS,
)
from app.coach.structured import (
    api_schema,
    round_half_up,
    schema_reasons,
)

BASELINE_DAYS = 28
THIN_DATA_MIN_SESSIONS = 3
TOTAL_TIMEOUT_S = 30.0
MIN_RETRY_S = 5.0
SAME_THRESHOLD_PCT = 0.05
DUPLICATE_GAP_MIN = 10

# --------------------------------------------------------------------------- inputs


@dataclass(frozen=True, slots=True)
class ActivityInput:
    """One activity, without the ORM. ``None`` means unknown: its facts are left out."""

    id: int
    sport: str  # run ride swim strength other
    started_at: dt.datetime  # aware
    name: str = ""  # cleaned, untrusted
    distance_m: float | None = None
    moving_s: float | None = None
    avg_hr: float | None = None
    max_hr: float | None = None
    training_load: float | None = None
    zone_pct: dict[str, float] | None = None  # z1..z5 -> percent of zoned time
    hr_drift_pct: float | None = None
    hr_drift_flagged: bool | None = None
    third_paces_s_per_km: tuple[float, float, float] | None = None
    fast_start_flagged: bool | None = None


@dataclass(frozen=True, slots=True)
class WeekInput:
    load: float | None = None
    cap: float | None = None
    load_spike: bool | None = None


@dataclass(frozen=True, slots=True)
class TrendInput:
    plateau_flagged: bool | None = None
    missed_recovery_flagged: bool | None = None


@dataclass(frozen=True, slots=True)
class InsightFacts:
    facts: dict[str, str]
    thin: bool
    baseline_sessions: int
    activity_name: str
    sport: str


# ----------------------------------------------------------------------- formatting


def _int(x: float) -> str:
    return str(int(round_half_up(x)))


def _one(x: float) -> str:
    return str(round_half_up(x, 1))


def format_time(seconds: float) -> str:
    """Whole seconds first, then m:ss (or h:mm:ss), so never "5:60"."""
    total = int(round_half_up(seconds))
    hours, rest = divmod(total, 3600)
    minutes, secs = divmod(rest, 60)
    return f"{hours}:{minutes:02d}:{secs:02d}" if hours else f"{minutes}:{secs:02d}"


def _usable(value: float | None) -> bool:
    return value is not None and value > 0


# ---------------------------------------------------------------------------- facts

_PACE_KEY = {"run": "pace", "ride": "speed", "swim": "pace_100m"}


def _speed_value(sport: str, distance_m: float, moving_s: float) -> float:
    """Pace in s/km (run), s/100 m (swim) or speed in km/h (ride)."""
    if sport == "ride":
        return (distance_m / 1000) / (moving_s / 3600)
    if sport == "swim":
        return moving_s / (distance_m / 100)
    return moving_s / (distance_m / 1000)


def _speed_text(sport: str, value: float) -> str:
    if sport == "ride":
        return f"{_one(value)} km/h"
    if sport == "swim":
        return f"{format_time(value)} /100 m"
    return f"{format_time(value)} /km"


def _usable_count(entry: ActivityInput) -> int:
    fields = (entry.distance_m, entry.moving_s, entry.avg_hr, entry.training_load)
    return sum(1 for value in fields if _usable(value))


def select_baseline(
    activity: ActivityInput, history: Sequence[ActivityInput]
) -> list[ActivityInput]:
    """Same sport, in [start - 28 days, start - 10 min), duplicates collapsed."""
    first = activity.started_at - dt.timedelta(days=BASELINE_DAYS)
    last = activity.started_at - dt.timedelta(minutes=DUPLICATE_GAP_MIN)
    entries = sorted(
        (
            h
            for h in history
            if h.sport == activity.sport and h.id != activity.id and first <= h.started_at < last
        ),
        key=lambda h: (h.started_at, h.id),
    )
    groups: list[list[ActivityInput]] = []
    for entry in entries:
        gap = dt.timedelta(minutes=DUPLICATE_GAP_MIN)
        if groups and entry.started_at - groups[-1][-1].started_at < gap:
            groups[-1].append(entry)
        else:
            groups.append([entry])
    return [min(group, key=lambda h: (-_usable_count(h), h.started_at, h.id)) for group in groups]


def _delta(activity_value: float, baseline_value: float, up: str, down: str) -> str:
    pct = (activity_value - baseline_value) / baseline_value * 100
    if abs(pct) < SAME_THRESHOLD_PCT:
        return "same as baseline"
    return f"{_one(abs(pct))}% {up if pct > 0 else down} than baseline"


def build_insight_facts(
    activity: ActivityInput,
    history: Sequence[ActivityInput],
    week: WeekInput | None = None,
    trend: TrendInput | None = None,
) -> InsightFacts:
    week = week or WeekInput()
    trend = trend or TrendInput()
    baseline = select_baseline(activity, history)
    thin = len(baseline) < THIN_DATA_MIN_SESSIONS
    sport = activity.sport
    facts: dict[str, str] = {}

    # The activity itself.
    speed: float | None = None
    if _usable(activity.distance_m):
        assert activity.distance_m is not None
        if sport in ("run", "ride"):
            facts["activity.distance_km"] = f"{_one(activity.distance_m / 1000)} km"
        elif sport == "swim":
            facts["activity.distance_m"] = f"{_int(activity.distance_m)} m"
    if _usable(activity.moving_s):
        assert activity.moving_s is not None
        facts["activity.moving_min"] = f"{_int(activity.moving_s / 60)} min"
    if sport in _PACE_KEY and _usable(activity.distance_m) and _usable(activity.moving_s):
        assert activity.distance_m is not None and activity.moving_s is not None
        speed = _speed_value(sport, activity.distance_m, activity.moving_s)
        facts[f"activity.{_PACE_KEY[sport]}"] = _speed_text(sport, speed)
    if _usable(activity.avg_hr):
        facts["activity.avg_hr"] = f"{_int(activity.avg_hr)} bpm"  # type: ignore[arg-type]
    if _usable(activity.max_hr):
        facts["activity.max_hr"] = f"{_int(activity.max_hr)} bpm"  # type: ignore[arg-type]
    if activity.training_load is not None:
        facts["activity.load"] = _int(activity.training_load)
    if activity.zone_pct is not None:
        for zone in range(1, 6):
            value = activity.zone_pct.get(f"z{zone}")
            if value is not None:
                facts[f"activity.zone{zone}_pct"] = f"{_int(value)}%"
    if activity.hr_drift_pct is not None:
        facts["activity.hr_drift_pct"] = f"{_one(activity.hr_drift_pct)}%"
    if activity.hr_drift_flagged is not None:
        facts["activity.hr_drift"] = "flagged" if activity.hr_drift_flagged else "normal"
    if activity.third_paces_s_per_km is not None:
        first_third, _, last_third = activity.third_paces_s_per_km
        facts["activity.first_third_pace"] = f"{format_time(first_third)} /km"
        facts["activity.last_third_pace"] = f"{format_time(last_third)} /km"
    if activity.fast_start_flagged:
        facts["activity.fast_start"] = "flagged"

    # The baseline and the comparisons.
    facts["baseline.sessions"] = str(len(baseline))
    if not thin:
        if sport in _PACE_KEY:
            both = [b for b in baseline if _usable(b.distance_m) and _usable(b.moving_s)]
            if len(both) >= THIN_DATA_MIN_SESSIONS:
                total_d = sum(b.distance_m for b in both)  # type: ignore[misc]
                total_t = sum(b.moving_s for b in both)  # type: ignore[misc]
                base_speed = _speed_value(sport, total_d, total_t)
                key = _PACE_KEY[sport]
                facts[f"baseline.{key}"] = _speed_text(sport, base_speed)
                if speed is not None:
                    # Pace: more seconds is slower. Speed: more km/h is faster.
                    up, down = ("faster", "slower") if sport == "ride" else ("slower", "faster")
                    facts[f"delta.{key}"] = _delta(speed, base_speed, up, down)
        for key, attr, fmt, up, down in (
            ("avg_hr", "avg_hr", lambda v: f"{_int(v)} bpm", "higher", "lower"),
            ("moving_min", "moving_s", lambda v: f"{_int(v / 60)} min", "longer", "shorter"),
            ("load", "training_load", _int, "higher", "lower"),
        ):
            values = [getattr(b, attr) for b in baseline if _usable(getattr(b, attr))]
            if len(values) < THIN_DATA_MIN_SESSIONS:
                continue
            mean = sum(values) / len(values)
            facts[f"baseline.{key}"] = fmt(mean)
            own = getattr(activity, attr)
            if _usable(own):
                facts[f"delta.{key}"] = _delta(own, mean, up, down)

    # The week and the trend flags.
    if week.load is not None:
        facts["week.load"] = _int(week.load)
    if not thin:
        if week.cap is not None:
            facts["week.cap"] = _int(week.cap)
        if week.load_spike is not None:
            facts["week.load_spike"] = "yes" if week.load_spike else "no"
        if trend.plateau_flagged:
            facts["flag.plateau"] = "flagged"
        if trend.missed_recovery_flagged:
            facts["flag.missed_recovery"] = "flagged"

    return InsightFacts(
        facts=facts,
        thin=thin,
        baseline_sessions=len(baseline),
        activity_name=activity.name,
        sport=sport,
    )


# --------------------------------------------------------------------------- output


class Observation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str = Field(max_length=300)
    metric_refs: list[str] = Field(min_length=1, max_length=4)


class InsightOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    headline: str = Field(max_length=120)
    observations: list[Observation] = Field(min_length=1, max_length=3)
    likely_cause: str | None = Field(max_length=200)  # required, may be null
    suggestion: str = Field(max_length=200)
    confidence: Literal["low", "medium", "high"]
    thin_data: bool


# ------------------------------------------------------------------------ numbers


@dataclass(frozen=True, slots=True)
class Num:
    value: float
    decimals: int
    is_time: bool
    unit: str | None


_UNITS: list[tuple[str, str]] = sorted(
    [
        (spelling, canonical)
        for canonical, spellings in {
            "/100 m": [
                "min/100 m",
                "min/100m",
                "min per 100 m",
                "per 100 m",
                "per 100m",
                "/100 m",
                "/100m",
            ],
            "/km": ["min/km", "mins/km", "min per km", "per km", "/km"],
            "km/h": ["km/h", "km/hr", "kph"],
            "%": ["%", "percent", "per cent"],
            "bpm": ["beats per minute", "beats", "bpm"],
            "km": ["kilometres", "kilometers", "kilometre", "kilometer", "km"],
            "m": ["metres", "meters", "metre", "meter", "m"],
            "min": ["minutes", "minute", "mins", "min"],
            "h": ["hours", "hour", "hrs", "h"],
            "s": ["seconds", "second", "secs", "sec", "s"],
        }.items()
        for spelling in spellings
    ],
    key=lambda pair: -len(pair[0]),
)

_ZONE_LABEL = re.compile(r"(?<![A-Za-z0-9_])[Zz][1-5](?![0-9])")
_TIME = re.compile(r"(\d{1,2}):(\d{2})(?::(\d{2}))?(?!\d)")
_NUMBER = re.compile(r"\d{1,3}(?:,\d{3})+(?:\.\d+)?(?!\d)|\d+(?:\.\d+)?")


def _unit_at(text: str, i: int) -> tuple[str | None, int]:
    """The unit right after a number (spaces skipped), longest spelling first."""
    j = i
    while j < len(text) and text[j] == " ":
        j += 1
    lowered = text.lower()
    for spelling, canonical in _UNITS:
        end = j + len(spelling)
        if lowered.startswith(spelling, j):
            if spelling == "%" or end >= len(text) or not text[end].isalnum():
                return canonical, end
    return None, i


def extract_numbers(text: str) -> list[Num]:
    """Every number in ``text``, left to right; a matched unit is consumed."""
    text = _ZONE_LABEL.sub(lambda m: " " * len(m.group()), text)
    numbers: list[Num] = []
    i = 0
    while i < len(text):
        char = text[i]
        if not char.isdigit() or (i > 0 and (text[i - 1].isalnum() or text[i - 1] == "_")):
            i += 1
            continue
        time_match = _TIME.match(text, i)
        if time_match:
            first, second, third = time_match.groups()
            if third is not None:
                seconds = int(first) * 3600 + int(second) * 60 + int(third)
            else:
                seconds = int(first) * 60 + int(second)
            end = time_match.end()
            unit, end = _unit_at(text, end)
            numbers.append(Num(float(seconds), 0, True, unit))
            i = end
            continue
        match = _NUMBER.match(text, i)
        assert match is not None
        raw = match.group().replace(",", "")
        decimals = len(raw.split(".")[1]) if "." in raw else 0
        unit, end = _unit_at(text, match.end())
        numbers.append(Num(float(raw), decimals, False, unit))
        i = max(end, match.end())
    return numbers


def number_matches(n: Num, fact: Num) -> bool:
    if n.is_time != fact.is_time:
        return False
    if n.unit is not None and fact.unit is not None and n.unit != fact.unit:
        return False
    if n.is_time:
        return n.value == fact.value
    return round_half_up(fact.value, n.decimals) == round_half_up(n.value, n.decimals)


def is_small_count(n: Num) -> bool:
    return not n.is_time and n.unit is None and n.decimals == 0 and 0 <= n.value <= 10


# ---------------------------------------------------------------------- direction

_PAIRS = {
    "faster": "slower",
    "slower": "faster",
    "higher": "lower",
    "lower": "higher",
    "longer": "shorter",
    "shorter": "longer",
}
_SYNONYMS = {
    "faster": ["faster", "quicker", "sped up", "speeded up"],
    "slower": ["slower", "slowed", "slowed down"],
    "higher": ["higher", "up", "rose", "increased", "climbed"],
    "lower": ["lower", "down", "dropped", "fell", "decreased"],
    "longer": ["longer", "more time"],
    "shorter": ["shorter", "less time"],
}
_WORD_OF = {phrase: word for word, phrases in _SYNONYMS.items() for phrase in phrases}
_DIRECTION = re.compile(
    r"\b(" + "|".join(sorted(map(re.escape, _WORD_OF), key=len, reverse=True)) + r")\b",
    re.IGNORECASE,
)
_HEART = re.compile(r"\b(heart rate|hr|bpm)\b", re.IGNORECASE)
_LOAD = re.compile(r"\bload\b", re.IGNORECASE)

BASELINE_MARKERS = [
    "than usual",
    "than your usual",
    "than normal",
    "than average",
    "than your average",
    "than typical",
    "than baseline",
    "than before",
    "than last",
    "than recent",
    "than other",
    "than earlier",
    "on usual",
    "compared to",
    "compared with",
]
_MARKER = re.compile(r"\b(" + "|".join(map(re.escape, BASELINE_MARKERS)) + r")\b", re.IGNORECASE)
_THIN_WORDS = re.compile(
    r"\b(?:"
    + "|".join(
        map(
            re.escape,
            BASELINE_MARKERS
            + ["usual", "typical", "average", "last week", "last time", "trend", "lately"]
            + ["getting faster", "getting slower", "fitter"],
        )
    )
    + r")\b|\b(?:previous|recent|declin)\w*",
    re.IGNORECASE,
)
_SENTENCE_SPLIT = re.compile(r"(?<=[.!?;])(?:\s+|$)")
_CLAUSE_SPLIT = re.compile(r"(?<=,)\s+|\s+(?=(?:and|but|while|whereas)\b)", re.IGNORECASE)


@dataclass(frozen=True, slots=True)
class Delta:
    key: str
    own: str | None  # None for "same as baseline"
    number: Num | None
    kind: Literal["speed", "time", "heart", "load"]


def _deltas(facts: dict[str, str]) -> list[Delta]:
    kinds = {
        "delta.pace": "speed",
        "delta.pace_100m": "speed",
        "delta.speed": "speed",
        "delta.moving_min": "time",
        "delta.avg_hr": "heart",
        "delta.load": "load",
    }
    deltas = []
    for key, kind in kinds.items():
        value = facts.get(key)
        if value is None:
            continue
        own = next((word for word in _PAIRS if re.search(rf"\b{word}\b", value)), None)
        numbers = extract_numbers(value)
        deltas.append(Delta(key, own, numbers[0] if numbers else None, kind))  # type: ignore[arg-type]
    return deltas


def _words(text: str) -> list[tuple[int, str]]:
    return [(m.start(), _WORD_OF[m.group(1).lower()]) for m in _DIRECTION.finditer(text)]


def split_sentences(text: str) -> list[str]:
    return [s for s in _SENTENCE_SPLIT.split(text) if s.strip()]


def split_clauses(sentence: str) -> list[str]:
    return [c for c in _CLAUSE_SPLIT.split(sentence) if c.strip()]


def _anchor(clause: str, deltas: list[Delta], cited_numbers: list[Num]) -> Delta | None:
    """The delta whose number the clause writes exactly, unless a cited non-delta fact
    explains that number."""
    for n in extract_numbers(clause):
        if n.is_time or (n.unit is not None and n.unit != "%"):
            continue
        if any(number_matches(n, c) for c in cited_numbers):
            continue
        for delta in deltas:
            d = delta.number
            if d is not None and d.decimals == n.decimals and d.value == n.value:
                return delta
    return None


def _subject(clause: str, position: int) -> str | None:
    """heart or load: whichever subject word comes nearest before ``position``,
    else the first one after it."""
    found = [(m.start(), "heart") for m in _HEART.finditer(clause)]
    found += [(m.start(), "load") for m in _LOAD.finditer(clause)]
    if not found:
        return None
    before = [f for f in found if f[0] < position]
    return max(before)[1] if before else min(found)[1]


def direction_failures(
    text: str, field_name: str, deltas: list[Delta], cited_numbers: list[Num]
) -> list[str]:
    """Reasons a text's baseline comparisons contradict code's direction words."""
    by_kind = {d.kind: d for d in deltas}
    reasons: list[str] = []

    def fail(delta: Delta) -> None:
        if delta.own is None:
            reason = f"{field_name}: a comparison contradicts {delta.key} (same as baseline)"
        else:
            reason = f'{field_name}: a comparison contradicts {delta.key} ("{delta.own}")'
        if reason not in reasons:
            reasons.append(reason)

    for sentence in split_sentences(text):
        sentence_marked = bool(_MARKER.search(sentence))
        previous_subject: str | None = None
        for clause in split_clauses(sentence):
            anchor = _anchor(clause, deltas, cited_numbers)
            words = _words(clause)
            subject_here: str | None = None
            if anchor is not None and anchor.kind in ("heart", "load"):
                subject_here = anchor.kind
            elif _HEART.search(clause) or _LOAD.search(clause):
                subject_here = _subject(clause, len(clause))
            checked = anchor is not None or sentence_marked or bool(_MARKER.search(clause))
            if checked:
                for position, word in words:
                    if word in ("faster", "slower"):
                        delta = by_kind.get("speed")
                    elif word in ("longer", "shorter"):
                        delta = by_kind.get("time")
                    else:
                        if anchor is not None and anchor.kind in ("heart", "load"):
                            subject = anchor.kind
                        else:
                            subject = _subject(clause, position) or previous_subject
                        delta = by_kind.get(subject) if subject else None
                    if delta is not None and word != delta.own:
                        fail(delta)
                if anchor is not None and anchor.own not in {w for _, w in words}:
                    fail(anchor)
            if subject_here is not None:
                previous_subject = subject_here
    return reasons


def thin_hit(text: str) -> bool:
    return bool(_THIN_WORDS.search(text))


# -------------------------------------------------------------------------- checks


@dataclass
class CheckResult:
    output: InsightOutput
    kept: list[Observation]
    dropped: list[str]
    fatal: list[str]


def check_insight(output: InsightOutput, insight_facts: InsightFacts) -> CheckResult:
    facts = insight_facts.facts
    fact_numbers = {key: extract_numbers(value) for key, value in facts.items()}
    all_numbers = [n for numbers in fact_numbers.values() for n in numbers]
    deltas = _deltas(facts)
    kept: list[Observation] = []
    dropped: list[str] = []
    fatal: list[str] = []

    for index, observation in enumerate(output.observations, start=1):
        name = f"observation {index}"
        reason = _observation_failure(observation, name, insight_facts, fact_numbers, deltas)
        if reason is None:
            kept.append(observation)
        else:
            dropped.append(reason)

    for name in ("headline", "likely_cause", "suggestion"):
        text = getattr(output, name)
        if not text:
            continue
        for n in extract_numbers(text):
            if not is_small_count(n) and not any(number_matches(n, f) for f in all_numbers):
                fatal.append(f"{name}: a number does not match any fact")
                break
        fatal.extend(direction_failures(text, name, deltas, []))
        if insight_facts.thin and thin_hit(text):
            fatal.append(f"{name}: compares with past sessions, but there is not enough history")

    if not kept:
        fatal.append("no observation passed the checks")

    checked = output.model_copy(
        update={
            "observations": kept,
            "thin_data": insight_facts.thin,
            "confidence": "low" if insight_facts.thin else output.confidence,
        }
    )
    return CheckResult(output=checked, kept=kept, dropped=dropped, fatal=fatal)


def _observation_failure(
    observation: Observation,
    name: str,
    insight_facts: InsightFacts,
    fact_numbers: dict[str, list[Num]],
    deltas: list[Delta],
) -> str | None:
    facts = insight_facts.facts
    refs = observation.metric_refs
    if any(ref not in facts for ref in refs):
        return f"{name}: cites a key that was not sent"
    cited = [n for ref in refs for n in fact_numbers[ref]]
    for n in extract_numbers(observation.text):
        if not is_small_count(n) and not any(number_matches(n, f) for f in cited):
            return f"{name}: a number does not match its cited facts [{', '.join(refs)}]"
    words = {w for _, w in _words(observation.text)}
    for delta in deltas:
        if delta.key in refs and delta.own is not None and delta.own not in words:
            return f'{name}: cites {delta.key} but does not say "{delta.own}"'
    non_delta_cited = [n for ref in refs if not ref.startswith("delta.") for n in fact_numbers[ref]]
    failures = direction_failures(observation.text, name, deltas, non_delta_cited)
    if failures:
        return failures[0]
    if insight_facts.thin and thin_hit(observation.text):
        return f"{name}: compares with past sessions, but there is not enough history"
    return None


# ---------------------------------------------------------------------- generation


@dataclass
class InsightResult:
    status: Literal["ok", "unavailable"]
    insight: InsightOutput | None
    data_used: list[dict[str, Any]]
    dropped: list[str] = field(default_factory=list)
    attempts: int = 0
    model: str | None = None
    latency_ms: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    prompt_version: str = prompts.PROMPT_VERSION
    reasons: list[str] = field(default_factory=list)  # why the last attempt failed


@dataclass
class _Attempt:
    reply: CoachReply | None
    check: CheckResult | None
    reasons: list[str]

    @property
    def ok(self) -> bool:
        return self.check is not None and not self.check.fatal


def _attempt(
    coach: CoachClient, insight_facts: InsightFacts, timeout_s: float, repair: list[str] | None
) -> _Attempt:
    system, messages = prompts.insight_messages(
        sport=insight_facts.sport,
        activity_name=insight_facts.activity_name,
        thin_data=insight_facts.thin,
        facts=insight_facts.facts,
        repair_reasons=repair,
    )
    request = CoachRequest(
        feature="insight",
        system=system,
        messages=messages,
        output_schema=api_schema(InsightOutput),
        timeout_s=timeout_s,
        max_retries=0,
    )
    try:
        reply = coach.complete(request)
    except CoachBadOutput as exc:
        cut_off = "max_tokens" in exc.detail
        reason = "reply was cut off; keep it shorter" if cut_off else "reply is not JSON"
        return _Attempt(None, None, [reason])
    try:
        raw = reply.json()
    except CoachBadOutput:
        return _Attempt(reply, None, ["reply is not JSON"])
    try:
        output = InsightOutput.model_validate(raw)
    except ValidationError as exc:
        return _Attempt(reply, None, schema_reasons(exc))
    check = check_insight(output, insight_facts)
    return _Attempt(reply, check, check.fatal + check.dropped)


def generate_insight(
    coach: CoachClient,
    insight_facts: InsightFacts,
    *,
    clock: Callable[[], float] = time.monotonic,
) -> InsightResult:
    """At most two calls sharing 30 s. CoachUnavailable and CoachRefused propagate."""
    started = clock()
    deadline = started + TOTAL_TIMEOUT_S
    attempts = [_attempt(coach, insight_facts, deadline - clock(), None)]
    if not attempts[0].ok and deadline - clock() >= MIN_RETRY_S:
        attempts.append(_attempt(coach, insight_facts, deadline - clock(), attempts[0].reasons))
    last = attempts[-1]
    replies = [a.reply for a in attempts if a.reply is not None]
    # The kept attempt's model; on unavailable, the last attempt that got a reply.
    model = replies[-1].model if replies else None
    dropped = last.check.dropped if last.check is not None else []
    status: Literal["ok", "unavailable"] = "ok" if last.ok else "unavailable"
    data_used = [
        {
            "source": "insight_facts",
            "facts": dict(insight_facts.facts),
            "thin_data": insight_facts.thin,
            "baseline_sessions": insight_facts.baseline_sessions,
            "prompt_version": prompts.PROMPT_VERSION,
            "model": model,
            "attempts": len(attempts),
            "dropped": list(dropped),
        }
    ]
    return InsightResult(
        status=status,
        insight=last.check.output if last.ok and last.check is not None else None,
        data_used=data_used,
        dropped=list(dropped),
        attempts=len(attempts),
        model=model,
        latency_ms=round((clock() - started) * 1000),
        input_tokens=sum(r.input_tokens for r in replies),
        output_tokens=sum(r.output_tokens for r in replies),
        reasons=[] if last.ok else list(last.reasons),
    )
