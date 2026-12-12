"""The weekly plan's limits and safety checks: pure functions, no database, no model.

``plan_limits`` works out what next week may hold (dates, training days, load cap,
longest session). ``check_plan`` runs every safety check on 7 workouts and returns
one ``PlanCheck`` per check; a plan passes when all of them pass. The model's plan,
the rule-based fallback and a future ``PATCH /planned-workouts`` all use the same
checks. Every ``detail`` is built from code values, never from model or athlete text.

The design and its reasons: docs/plans/weekly-plan.md.
"""

import datetime as dt
import math
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import asdict, dataclass

from app.metrics.trends import weekly_load_cap

# The TRIMP of one minute at 50%, 70% and 85% of heart-rate reserve.
LOAD_PER_MIN = {"rest": 0.0, "easy": 0.8, "moderate": 1.7, "hard": 2.8}
STARTING_WEEK_LOAD_PER_DAY = 60
TAPER_DAYS = 10
TAPER_FACTOR = 0.6
LONG_SESSION_MAX_SHARE = 0.35
LONG_SESSION_MIN_DAYS = 4
MAX_SESSION_FACTOR = 1.5
DEFAULT_MAX_SESSION_MIN = 60
MIN_SESSION_MIN = 20
MIN_CAP = 25  # about one 30-minute easy session: floor(0.9 × 25 / 0.8) = 28 minutes
MAX_DURATION_MIN = 300
RECOVERY_DAYS = 7
# The plan week counts as a taper when the event is this many days after its Monday or
# fewer (some day of the week is then within TAPER_DAYS of the event).
TAPER_WINDOW_DAYS = TAPER_DAYS + 6

WEEKDAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
TRIATHLON_SPORTS = frozenset({"run", "ride", "swim"})
_PLURAL = {"run": "runs", "ride": "rides", "swim": "swims"}


@dataclass(frozen=True, slots=True)
class GoalInput:
    sport: str  # GoalSport
    days_per_week: int
    available_days: Sequence[str] | None  # None: every day (goals saved before 0004)
    event_date: dt.date | None


@dataclass(frozen=True, slots=True)
class PlanLimits:
    week_start: dt.date
    dates: tuple[dt.date, ...]
    allowed_dates: tuple[dt.date, ...]
    max_training_days: int
    cap: float
    cap_source: str  # "history" or "starting_week"
    cap_note: str | None  # "taper", "recovery", "starting week" or None
    max_session_min: int
    goal_sport: str
    event: dt.date | None
    days_to_event: int | None


@dataclass(frozen=True, slots=True)
class Workout:
    """One day of a plan, as the checks see it."""

    date: dt.date
    sport: str | None  # ActivitySport; None on a rest day
    intensity: str  # Intensity
    title: str
    duration_min: int
    details: str
    reason: str

    @property
    def planned_load(self) -> float:
        """Computed by code from the minutes and the intensity, never by the model."""
        return round(self.duration_min * LOAD_PER_MIN[self.intensity], 1)

    @property
    def training(self) -> bool:
        return self.intensity != "rest"


@dataclass(frozen=True, slots=True)
class PlanCheck:
    name: str
    passed: bool
    detail: str

    def as_dict(self) -> dict[str, object]:
        return asdict(self)


# ------------------------------------------------------------------------ inputs


def session_minutes(moving_s: float | None, elapsed_s: float | None) -> float:
    """A session's length in minutes: moving time, or elapsed time when there is none."""
    seconds = moving_s if moving_s else (elapsed_s or 0)
    return seconds / 60


def loads_up_to(daily_loads: Mapping[dt.date, float], today: dt.date) -> dict[dt.date, float]:
    """The daily loads without days after ``today`` (a bad timestamp can't raise the cap)."""
    return {day: load for day, load in daily_loads.items() if day <= today}


def next_monday(today: dt.date) -> dt.date:
    """The Monday after ``today``; on a Monday, the one 7 days later."""
    return today + dt.timedelta(days=7 - today.weekday())


def weekday(day: dt.date) -> str:
    return WEEKDAYS[day.weekday()]


def plan_limits(
    goal: GoalInput,
    daily_loads: Mapping[dt.date, float],
    recent_sessions_min: Iterable[float],
    week_start: dt.date,
) -> PlanLimits:
    """The limits of the plan week starting on ``week_start`` (a Monday).

    ``daily_loads`` should already be cut at today (``loads_up_to``);
    ``recent_sessions_min`` are the lengths of the sessions in the 28 days before.
    """
    if week_start.weekday() != 0:
        raise ValueError(f"week_start must be a Monday, got {week_start:%A %Y-%m-%d}")
    dates = tuple(week_start + dt.timedelta(days=i) for i in range(7))
    available = set(goal.available_days) if goal.available_days is not None else set(WEEKDAYS)
    allowed = tuple(d for d in dates if weekday(d) in available)
    max_training_days = max(0, min(goal.days_per_week, len(allowed)))

    base = weekly_load_cap(dict(daily_loads), week_start).cap
    if not base:  # None (no full week of history) or 0 (full weeks with no load)
        base = float(STARTING_WEEK_LOAD_PER_DAY * goal.days_per_week)
        cap_source = "starting_week"
    else:
        base = max(base, float(MIN_CAP))
        cap_source = "history"

    event = goal.event_date
    if event is not None and event < week_start - dt.timedelta(days=RECOVERY_DAYS):
        event = None
    days_to_event = (event - week_start).days if event is not None else None

    cap = base
    cap_note: str | None = "starting week" if cap_source == "starting_week" else None
    if days_to_event is not None and -RECOVERY_DAYS <= days_to_event <= TAPER_WINDOW_DAYS:
        cap = round(base * TAPER_FACTOR, 1)
        cap_note = "taper" if days_to_event >= 1 else "recovery"

    sessions = [m for m in recent_sessions_min if m > 0]
    if sessions:
        longest = math.floor(MAX_SESSION_FACTOR * max(sessions))
        max_session_min = min(MAX_DURATION_MIN, max(MIN_SESSION_MIN, longest))
    else:
        max_session_min = DEFAULT_MAX_SESSION_MIN

    return PlanLimits(
        week_start=week_start,
        dates=dates,
        allowed_dates=allowed,
        max_training_days=max_training_days,
        cap=round(cap, 1),
        cap_source=cap_source,
        cap_note=cap_note,
        max_session_min=max_session_min,
        goal_sport=goal.sport,
        event=event,
        days_to_event=days_to_event,
    )


# ------------------------------------------------------------------------ checks


def number(x: float) -> str:
    """One decimal at most, no trailing zero: 330.0 -> "330", 15.6 -> "15.6"."""
    text = f"{round(x, 1):.1f}"
    return text[:-2] if text.endswith(".0") else text


def day_label(day: dt.date) -> str:
    """ "Mon Dec 7"."""
    return f"{day:%a %b} {day.day}"


def total_load(workouts: Iterable[Workout]) -> float:
    return round(sum(w.planned_load for w in workouts), 1)


def _dates(workouts: Sequence[Workout], limits: PlanLimits) -> PlanCheck:
    span = f"{day_label(limits.dates[0])} to {day_label(limits.dates[-1])}"
    passed = len(workouts) == 7 and sorted(w.date for w in workouts) == list(limits.dates)
    detail = f"7 days, {span}" if passed else f"the dates are not the 7 days {span}"
    return PlanCheck("dates", passed, detail)


def _rest_shape(workouts: Sequence[Workout]) -> PlanCheck:
    bad = [
        w
        for w in workouts
        if (not w.training and (w.sport is not None or w.duration_min != 0))
        or (w.training and (w.sport is None or w.duration_min < 1))
    ]
    rest = sum(1 for w in workouts if not w.training)
    if not bad:
        return PlanCheck(
            "rest_shape", True, f"{rest} rest days, {len(workouts) - rest} training days"
        )
    first = bad[0]
    what = (
        "a rest day must have no sport and 0 minutes"
        if not first.training
        else "a training day needs a sport and at least 1 minute"
    )
    return PlanCheck("rest_shape", False, f"{day_label(first.date)}: {what}")


def _available_days(workouts: Sequence[Workout], limits: PlanLimits) -> PlanCheck:
    allowed = set(limits.allowed_dates)
    bad = sorted(w.date for w in workouts if w.training and w.date not in allowed)
    if bad:
        return PlanCheck("available_days", False, f"{bad[0]:%a} is not an available day")
    names = ", ".join(f"{d:%a}" for d in limits.allowed_dates) or "no day"
    return PlanCheck("available_days", True, f"trains only on {names}")


def _rest_days(workouts: Sequence[Workout], limits: PlanLimits) -> PlanCheck:
    n = sum(1 for w in workouts if w.training)
    passed = n <= limits.max_training_days
    return PlanCheck("rest_days", passed, f"{n} training days, at most {limits.max_training_days}")


def _load_cap(workouts: Sequence[Workout], limits: PlanLimits) -> PlanCheck:
    total = total_load(workouts)
    note = f" ({limits.cap_note})" if limits.cap_note else ""
    passed = total <= limits.cap
    return PlanCheck("load_cap", passed, f"{number(total)} of {number(limits.cap)}{note}")


def _hard_back_to_back(workouts: Sequence[Workout]) -> PlanCheck:
    ordered = sorted(workouts, key=lambda w: w.date)
    for earlier, later in zip(ordered, ordered[1:], strict=False):
        if (
            earlier.intensity == "hard"
            and later.intensity == "hard"
            and (later.date - earlier.date).days == 1
        ):
            return PlanCheck(
                "hard_back_to_back", False, f"{earlier.date:%a} and {later.date:%a} both hard"
            )
    return PlanCheck("hard_back_to_back", True, "no hard days back to back")


def _long_session(workouts: Sequence[Workout]) -> PlanCheck:
    sessions = [w.duration_min for w in workouts if w.training]
    if len(sessions) < LONG_SESSION_MIN_DAYS:
        return PlanCheck("long_session", True, f"not checked with {len(sessions)} training days")
    total = sum(sessions)
    longest = max(sessions)
    if total <= 0:
        return PlanCheck("long_session", True, "no training minutes")
    share = round(100 * longest / total)
    passed = 100 * longest <= round(100 * LONG_SESSION_MAX_SHARE) * total
    detail = f"longest {longest} of {total} min ({share}%)"
    if not passed:
        detail += f", at most {round(100 * LONG_SESSION_MAX_SHARE)}%"
    return PlanCheck("long_session", passed, detail)


def _max_session(workouts: Sequence[Workout], limits: PlanLimits) -> PlanCheck:
    longest = max((w.duration_min for w in workouts if w.training), default=0)
    passed = longest <= limits.max_session_min
    return PlanCheck(
        "max_session", passed, f"longest {longest} min, at most {limits.max_session_min}"
    )


def _goal_sport(workouts: Sequence[Workout], limits: PlanLimits) -> PlanCheck:
    sports = [w.sport for w in workouts if w.training]
    n = len(sports)
    goal = limits.goal_sport
    if n == 0:
        return PlanCheck("goal_sport", True, "no training days")
    if goal in _PLURAL:
        count = sum(1 for s in sports if s == goal)
        need = (n + 1) // 2
        detail = f"{count} of {n} sessions are {_PLURAL[goal]}"
        passed = count >= need
        return PlanCheck("goal_sport", passed, detail if passed else f"{detail}, at least {need}")
    if goal == "triathlon":
        used = len({s for s in sports if s in TRIATHLON_SPORTS})
        need = min(2, n)
        detail = f"uses {used} of run, ride and swim"
        passed = used >= need
        return PlanCheck("goal_sport", passed, detail if passed else f"{detail}, at least {need}")
    return PlanCheck("goal_sport", True, "any sport for a general goal")


def check_plan(workouts: Sequence[Workout], limits: PlanLimits) -> list[PlanCheck]:
    """Every safety check, always all of them, in a fixed order."""
    return [
        _dates(workouts, limits),
        _rest_shape(workouts),
        _available_days(workouts, limits),
        _rest_days(workouts, limits),
        _load_cap(workouts, limits),
        _hard_back_to_back(workouts),
        _long_session(workouts),
        _max_session(workouts, limits),
        _goal_sport(workouts, limits),
    ]


def all_passed(checks: Iterable[PlanCheck]) -> bool:
    return all(c.passed for c in checks)
