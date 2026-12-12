"""The weekly plan: code computes the limits, the model writes the week, code checks it.

1. ``plan_checks.plan_limits`` (called by the router) works out the plan week's dates,
   training days, load cap and longest session.
2. ``build_plan_facts`` puts those limits and the recent history in ``<athlete_data>``
   and the goal's own words in ``<athlete_notes>``.
3. ``generate_plan`` asks the model for structured JSON, computes every workout's
   load in code and runs ``check_plan``. One repair retry lists the failed checks in
   fixed templates. When that fails too, or the coach is off or refuses, the
   rule-based plan (``fallback_plan.build_fallback``) is used: the athlete always
   gets a plan that passed every check.

The design and its reasons: docs/plans/weekly-plan.md.
"""

import datetime as dt
import logging
import time
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass, field
from typing import Any, Literal, Protocol

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.coach import prompts
from app.coach.client import CoachClient, CoachRequest
from app.coach.errors import CoachBadOutput, CoachRefused, CoachUnavailable
from app.coach.fallback_plan import build_fallback
from app.coach.plan_checks import PlanCheck, PlanLimits, Workout, all_passed, check_plan, weekday
from app.coach.structured import api_schema, schema_reasons

log = logging.getLogger(__name__)

TOTAL_TIMEOUT_S = 60.0
MIN_RETRY_S = 10.0
RECENT_WEEKS = 4
GOAL_NAME_MAX = 120
GOAL_TARGET_MAX = 120
GOAL_NOTES_MAX = 1000

PLAN_FIELDS = frozenset(
    {
        "summary",
        "workouts",
        "date",
        "sport",
        "intensity",
        "title",
        "duration_min",
        "details",
        "reason",
    }
)


# ------------------------------------------------------------------- output models


class PlanWorkoutOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    date: str  # YYYY-MM-DD; parsed by code, see _parse_dates
    sport: Literal["run", "ride", "swim", "strength", "other"] | None
    intensity: Literal["rest", "easy", "moderate", "hard"]
    title: str = Field(max_length=120)
    duration_min: int = Field(ge=0, le=300)
    details: str = Field(max_length=300)
    reason: str = Field(max_length=200)


class PlanOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    summary: str = Field(max_length=600)
    workouts: list[PlanWorkoutOut] = Field(min_length=7, max_length=7)


# ------------------------------------------------------------------------- facts


class _WeekLike(Protocol):
    week_start: dt.date
    load: float


class _FlagLike(Protocol):
    kind: Any
    week_start: dt.date
    message: str


class _PlannedLike(Protocol):
    date: dt.date
    sport: str | None
    intensity: str
    duration_min: int
    status: str


@dataclass(frozen=True, slots=True)
class PlanFacts:
    data: dict[str, Any]  # for <athlete_data>: code values only
    notes: dict[str, Any]  # for <athlete_notes>: the goal's own words, untrusted


def _clip(text: str | None, limit: int) -> str | None:
    return text[:limit] if text is not None else None


def build_plan_facts(
    limits: PlanLimits,
    weeks: Sequence[_WeekLike],
    this_week_plan: Sequence[_PlannedLike],
    flags: Iterable[_FlagLike],
    goal_text: dict[str, str | None],
) -> PlanFacts:
    """The facts for the prompt. ``weeks`` are the training log's weeks (oldest first);
    the last 4 before the plan week are sent, the current unfinished week last."""
    recent = [w for w in weeks if w.week_start < limits.week_start][-RECENT_WEEKS:]
    mondays = {w.week_start for w in recent}
    data: dict[str, Any] = {
        "week": [f"{d:%a} {d.isoformat()}" for d in limits.dates],
        "allowed_days": [weekday(d) for d in limits.allowed_dates],
        "max_training_days": limits.max_training_days,
        "cap": limits.cap,
        "cap_note": limits.cap_note,
        "max_session_min": limits.max_session_min,
        "goal_sport": limits.goal_sport,
        "event_date": limits.event.isoformat() if limits.event else None,
        "days_to_event": limits.days_to_event,
        "recent_weeks": [{"week_start": w.week_start.isoformat(), "load": w.load} for w in recent],
        "this_week_plan": [
            {
                "date": p.date.isoformat(),
                "sport": p.sport,
                "intensity": p.intensity,
                "duration_min": p.duration_min,
                "status": p.status,
            }
            for p in sorted(this_week_plan, key=lambda p: p.date)
        ],
        "flags": [
            {"kind": str(f.kind), "week_start": f.week_start.isoformat(), "message": f.message}
            for f in flags
            if f.week_start in mondays
        ],
    }
    notes = {
        "goal_name": _clip(goal_text.get("name"), GOAL_NAME_MAX),
        "target": _clip(goal_text.get("target"), GOAL_TARGET_MAX),
        "notes": _clip(goal_text.get("notes"), GOAL_NOTES_MAX),
    }
    return PlanFacts(data=data, notes=notes)


# --------------------------------------------------------------------- generation


@dataclass
class PlanResult:
    source: Literal["coach", "fallback"]
    fallback_reason: Literal["coach_offline", "coach_refused", "checks_failed"] | None
    summary: str
    workouts: list[Workout]
    checks: list[PlanCheck]
    attempts: int
    model_failed_checks: bool = False
    reasons: list[str] = field(default_factory=list)  # why the last failed attempt failed
    model: str | None = None
    prompt_version: str = prompts.PLAN_PROMPT_VERSION


@dataclass
class _Attempt:
    reasons: list[str]
    summary: str | None = None
    workouts: list[Workout] | None = None
    checks: list[PlanCheck] | None = None
    model: str | None = None

    @property
    def ok(self) -> bool:
        return self.checks is not None and all_passed(self.checks)


def _parse_date(text: str) -> dt.date | None:
    try:
        return dt.datetime.strptime(text, "%Y-%m-%d").date()
    except ValueError:
        return None


def _attempt(
    coach: CoachClient,
    facts: PlanFacts,
    limits: PlanLimits,
    timeout_s: float,
    repair: list[str] | None,
) -> _Attempt:
    """One model call. CoachUnavailable and CoachRefused propagate; any other error from
    ``coach.complete`` becomes CoachUnavailable. Errors in our own code are not caught."""
    system, messages = prompts.plan_messages(facts.data, facts.notes, repair)
    request = CoachRequest(
        feature="plan",
        system=system,
        messages=messages,
        output_schema=api_schema(PlanOutput),
        timeout_s=timeout_s,
        max_retries=0,
    )
    try:
        reply = coach.complete(request)
    except (CoachUnavailable, CoachRefused):
        raise
    except CoachBadOutput as exc:
        cut_off = "max_tokens" in exc.detail
        return _Attempt(["reply was cut off; keep it shorter" if cut_off else "reply is not JSON"])
    except Exception as exc:  # an SDK error that isn't a CoachError: never a 500
        log.warning("plan: unexpected coach error %s", type(exc).__name__)
        raise CoachUnavailable(f"unexpected {type(exc).__name__}") from exc
    try:
        raw = reply.json()
    except CoachBadOutput:
        return _Attempt(["reply is not JSON"], model=reply.model)
    try:
        output = PlanOutput.model_validate(raw)
    except ValidationError as exc:
        return _Attempt(schema_reasons(exc, PLAN_FIELDS), model=reply.model)

    dates = [_parse_date(w.date) for w in output.workouts]
    bad = [
        f"workout {i}: date is not a YYYY-MM-DD date"
        for i, d in enumerate(dates, start=1)
        if d is None
    ]
    if bad:
        return _Attempt(bad, model=reply.model)

    workouts = [
        Workout(
            date=d,  # type: ignore[arg-type]  (None ruled out above)
            sport=w.sport,
            intensity=w.intensity,
            title=w.title,
            duration_min=w.duration_min,
            details=w.details,
            reason=w.reason,
        )
        for d, w in zip(dates, output.workouts, strict=True)
    ]
    workouts.sort(key=lambda w: w.date)
    checks = check_plan(workouts, limits)
    reasons = [f"check {c.name} failed: {c.detail}" for c in checks if not c.passed]
    return _Attempt(reasons, output.summary, workouts, checks, reply.model)


def _fallback(
    limits: PlanLimits,
    reason: Literal["coach_offline", "coach_refused", "checks_failed"],
    attempts: int,
    model_failed: bool,
    reasons: list[str],
    model: str | None,
) -> PlanResult:
    summary, workouts = build_fallback(limits)
    log.info(
        "plan fallback: reason=%s attempts=%d prompt_version=%s reasons=%s",
        reason,
        attempts,
        prompts.PLAN_PROMPT_VERSION,
        reasons,
    )
    return PlanResult(
        source="fallback",
        fallback_reason=reason,
        summary=summary,
        workouts=workouts,
        checks=check_plan(workouts, limits),
        attempts=attempts,
        model_failed_checks=model_failed,
        reasons=reasons,
        model=model,
    )


def generate_plan(
    coach: CoachClient,
    facts: PlanFacts,
    limits: PlanLimits,
    *,
    clock: Callable[[], float] = time.monotonic,
) -> PlanResult:
    """At most two calls sharing 60 s; never raises because of the model."""
    deadline = clock() + TOTAL_TIMEOUT_S
    attempts = 0
    model_failed = False
    reasons: list[str] = []
    model: str | None = None
    for i in range(2):
        if i == 1 and deadline - clock() < MIN_RETRY_S:
            break
        attempts += 1
        try:
            attempt = _attempt(coach, facts, limits, deadline - clock(), reasons if i else None)
        except CoachRefused:
            return _fallback(limits, "coach_refused", attempts, model_failed, reasons, model)
        except CoachUnavailable:
            return _fallback(limits, "coach_offline", attempts, model_failed, reasons, model)
        model = attempt.model or model
        if attempt.ok:
            assert attempt.workouts is not None and attempt.checks is not None
            log.info(
                "plan from coach: attempts=%d prompt_version=%s",
                attempts,
                prompts.PLAN_PROMPT_VERSION,
            )
            return PlanResult(
                source="coach",
                fallback_reason=None,
                summary=attempt.summary or "",
                workouts=attempt.workouts,
                checks=attempt.checks,
                attempts=attempts,
                model_failed_checks=model_failed,
                model=model,
            )
        model_failed = True
        reasons = attempt.reasons
    return _fallback(limits, "checks_failed", attempts, model_failed, reasons, model)
