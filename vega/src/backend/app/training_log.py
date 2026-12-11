"""The training log: 12 weeks of load, fitness and fatigue, the training flags and the review.

``build_training_log`` reads one athlete's data and runs the metrics engine on
it. The GET /training-log endpoint returns its result as is, and the coach's
tools can call the same function, so the screen and the coach always see the
same flags.

A flag is a short warning about the athlete's training that code found in the
numbers. Each flag has its kind, the week (and day) it belongs to, a plain
message for the athlete, the numbers behind it and the ids of the activities it
is based on. The kinds:

- ``hr_drift``: a steady session of 45 minutes or more whose heart rate drifted
  over 5 % (stored on the activity at import, see ``metrics.drift``);
- ``fast_start``: a long run that started fast and faded (``metrics.pacing``);
- ``load_spike``: a week whose load went over its cap from 4 full weeks (``metrics.trends``);
- ``plateau``: zone-2 efficiency that stopped rising (``metrics.efficiency``),
  checked on the last day of each week;
- ``missed_recovery``: 10 days in a row without rest, or low HRV with a raised
  resting heart rate (``metrics.recovery``), at most one of each per week.
"""

import datetime as dt
from collections.abc import Sequence
from dataclasses import asdict
from typing import Any, Literal

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.importer import daily_loads, utc_day
from app.metrics import (
    SessionRecord,
    athlete_max_hr,
    check_fast_start,
    check_plateau,
    days_without_rest,
    fitness_fatigue,
    is_load_spike,
    recovery_markers,
    weekly_load,
    weekly_load_cap,
    zone2_effort,
)
from app.metrics.recovery import REST_DAY_LIMIT
from app.models import Activity, CoachMessage, DailyMetric, MessageKind, Plan, User

WEEKS = 12
"""The log shows the week of the end date and the 11 weeks before it (Monday starts)."""

LOOKBACK_DAYS = 63
"""Days before the first week that the checks read: the plateau compares two 4-week
spans before each week's last day, and recovery needs 35 days before a day."""

SPIKE_WEEKS = 4
"""A load spike is judged only against a cap from 4 full weeks (110 % of their average).

With 1 to 3 full weeks the cap is their plain average: it keeps a new plan from
growing, but an athlete who simply trains a little more each week would go over
it, so it does not raise a spike. The sample athletes' planted spike agrees: no
week before week 5 counts.
"""

FlagKind = Literal["hr_drift", "fast_start", "load_spike", "plateau", "missed_recovery"]
FLAG_KINDS: tuple[FlagKind, ...] = (
    "load_spike",
    "hr_drift",
    "fast_start",
    "plateau",
    "missed_recovery",
)
Value = float | int | str | bool | None


class WeekOut(BaseModel):
    week_start: dt.date  # a Monday
    load: float  # total training load of the week (up to the end date)
    cap: float | None  # the week's own cap, from the 4 full weeks before it
    average_weekly_load: float | None  # the average the cap came from
    weeks_used: int  # full weeks behind the cap, 0 to 4
    load_spike: bool | None  # load over a 4-week cap; None with fewer full weeks before it
    activity_count: int
    rest_days: int  # days without an activity (up to the end date)


class DayOut(BaseModel):
    date: dt.date
    load: float | None  # None before the athlete's history starts
    fitness: float | None
    fatigue: float | None
    form: float | None  # fitness - fatigue


class NextWeekOut(BaseModel):
    week_start: dt.date  # the Monday after the end date's week
    cap: float | None
    average_weekly_load: float | None
    weeks_used: int
    planned_load: float | None  # from the newest plan for that week, if there is one


class FlagOut(BaseModel):
    kind: FlagKind
    week_start: dt.date  # Monday of the week the flag belongs to
    day: dt.date | None  # the day it is about; None for a whole-week flag (load spike)
    sport: str | None  # run or ride for drift, fast start and plateau
    message: str  # plain text for the athlete
    values: dict[str, Value]  # the numbers behind the flag
    activity_id: int | None  # the one activity the flag is about (drift, fast start)
    activity_ids: list[int]  # every activity the flag is based on, oldest first


class CheckOut(BaseModel):
    """How one kind of check stands for the end date's week, for the flags panel."""

    kind: FlagKind
    status: Literal["flagged", "clear", "not_enough_data"]
    message: str


class ReviewOut(BaseModel):
    id: int
    content: str  # as the coach saved it
    data_used: list[dict[str, Any]] | None
    created_at: dt.datetime
    feedback: str | None


class TrainingLog(BaseModel):
    start: dt.date  # Monday of the first week
    end: dt.date
    weeks: list[WeekOut]
    days: list[DayOut]  # every day from start to end
    next_week: NextWeekOut
    flags: list[FlagOut]  # oldest first
    checks: list[CheckOut]  # one per kind
    review: ReviewOut | None  # the newest weekly review written on or before the end date


def _monday(day: dt.date) -> dt.date:
    return day - dt.timedelta(days=day.weekday())


def _date(day: dt.date) -> str:
    return f"{day:%a} {day:%b} {day.day}"


def _plural(count: int, word: str) -> str:
    return f"{count} {word}" if count == 1 else f"{count} {word}s"


def _session(activity: Activity) -> SessionRecord:
    return SessionRecord(
        activity_id=activity.id,
        day=utc_day(activity.started_at),
        sport=activity.sport,
        elapsed_s=activity.elapsed_s,
        distance_m=activity.distance_m,
        avg_hr=activity.avg_hr,
        splits=(activity.metrics or {}).get("splits") or [],
    )


def build_training_log(db: Session, user: User, end: dt.date) -> TrainingLog:
    """The signed-in athlete's training log for the 12 weeks ending with ``end``'s week."""
    start = _monday(end) - dt.timedelta(weeks=WEEKS - 1)
    mondays = [start + dt.timedelta(weeks=k) for k in range(WEEKS)]
    loads = {day: load for day, load in daily_loads(db, user.id).items() if day <= end}

    activities = list(
        db.scalars(
            select(Activity)
            .where(
                Activity.user_id == user.id,
                Activity.started_at
                >= dt.datetime.combine(start - dt.timedelta(days=LOOKBACK_DAYS), dt.time(), dt.UTC),
                Activity.started_at
                < dt.datetime.combine(end + dt.timedelta(days=1), dt.time(), dt.UTC),
            )
            .order_by(Activity.started_at, Activity.id)
        )
    )
    sessions = [_session(a) for a in activities]
    rows = {
        row.date: row
        for row in db.scalars(
            select(DailyMetric).where(DailyMetric.user_id == user.id, DailyMetric.date <= end)
        )
    }
    max_hr = athlete_max_hr(user.max_hr, user.birth_year, on=end)

    weeks = [_week(monday, end, loads, sessions) for monday in mondays]
    flags = sorted(
        _drift_flags(activities, sessions, start)
        + _fast_start_flags(sessions, start, max_hr)
        + _spike_flags(weeks, sessions, end)
        + _plateau_flags(sessions, mondays, end, max_hr)
        + _recovery_flags(sessions, rows, mondays, end),
        key=lambda f: (f.week_start, f.day or f.week_start, FLAG_KINDS.index(f.kind)),
    )
    next_monday = _monday(end) + dt.timedelta(weeks=1)
    next_cap = weekly_load_cap(loads, next_monday)
    plan = db.scalar(
        select(Plan)
        .where(Plan.user_id == user.id, Plan.week_start == next_monday)
        .order_by(Plan.created_at.desc(), Plan.id.desc())
        .limit(1)
    )
    review = db.scalar(
        select(CoachMessage)
        .where(
            CoachMessage.user_id == user.id,
            CoachMessage.kind == MessageKind.REVIEW,
            CoachMessage.created_at
            < dt.datetime.combine(end + dt.timedelta(days=1), dt.time(), dt.UTC),
        )
        .order_by(CoachMessage.created_at.desc(), CoachMessage.id.desc())
        .limit(1)
    )
    return TrainingLog(
        start=start,
        end=end,
        weeks=weeks,
        days=_days(start, end, loads, rows),
        next_week=NextWeekOut(
            week_start=next_monday,
            cap=next_cap.cap,
            average_weekly_load=next_cap.average_weekly_load,
            weeks_used=next_cap.weeks_used,
            planned_load=plan.planned_load if plan is not None else None,
        ),
        flags=flags,
        checks=_checks(
            weeks[-1],
            flags,
            sessions,
            end,
            max_hr,
            {a.id for a in activities if (a.metrics or {}).get("hr_drift")},
        ),
        review=ReviewOut.model_validate(review, from_attributes=True) if review else None,
    )


def _week(
    monday: dt.date, end: dt.date, loads: dict[dt.date, float], sessions: Sequence[SessionRecord]
) -> WeekOut:
    cap = weekly_load_cap(loads, monday)
    last = min(monday + dt.timedelta(days=6), end)
    days = [monday + dt.timedelta(days=k) for k in range((last - monday).days + 1)]
    trained = {s.day for s in sessions if monday <= s.day <= last}
    return WeekOut(
        week_start=monday,
        load=weekly_load(loads, monday),
        cap=cap.cap,
        average_weekly_load=cap.average_weekly_load,
        weeks_used=cap.weeks_used,
        load_spike=is_load_spike(loads, monday) if cap.weeks_used == SPIKE_WEEKS else None,
        activity_count=sum(1 for s in sessions if monday <= s.day <= last),
        rest_days=sum(1 for d in days if d not in trained),
    )


def _days(
    start: dt.date, end: dt.date, loads: dict[dt.date, float], rows: dict[dt.date, DailyMetric]
) -> list[DayOut]:
    """Stored fitness and fatigue, continued as rest days from the last activity to ``end``.

    The stored rows stop at the last activity (``update_daily_trends``); the days
    after it come from the same formula with load 0, so today's numbers decay.
    """
    series = {trend.day: trend for trend in fitness_fatigue(loads, end=end)} if loads else {}
    days = []
    day = start
    while day <= end:
        row = rows.get(day)
        if row is not None and row.fitness is not None and row.fatigue is not None:
            load, fitness, fatigue = row.training_load, row.fitness, row.fatigue
        elif day in series:
            trend = series[day]
            load, fitness, fatigue = trend.load, trend.fitness, trend.fatigue
        else:
            load = fitness = fatigue = None
        form = round(fitness - fatigue, 1) if fitness is not None and fatigue is not None else None
        days.append(DayOut(date=day, load=load, fitness=fitness, fatigue=fatigue, form=form))
        day += dt.timedelta(days=1)
    return days


def _drift_flags(
    activities: Sequence[Activity], sessions: Sequence[SessionRecord], start: dt.date
) -> list[FlagOut]:
    flags = []
    for activity, session in zip(activities, sessions, strict=True):
        drift = (activity.metrics or {}).get("hr_drift")
        if session.day < start or not drift or not drift.get("flagged"):
            continue
        minutes = round(session.elapsed_s / 60)
        flags.append(
            FlagOut(
                kind="hr_drift",
                week_start=_monday(session.day),
                day=session.day,
                sport=session.sport,
                message=(
                    f"Heart-rate drift of {drift['drift_pct']}% on your {minutes}-minute "
                    f"{session.sport} on {_date(session.day)}: the second half covered "
                    "less ground per heartbeat than the first (over 5% is flagged)."
                ),
                values=dict(drift),
                activity_id=session.activity_id,
                activity_ids=[session.activity_id],
            )
        )
    return flags


def _fast_start_flags(
    sessions: Sequence[SessionRecord], start: dt.date, max_hr: float | None
) -> list[FlagOut]:
    flags = []
    for session in sessions:
        if session.day < start:
            continue
        result = check_fast_start(session, sessions, max_hr)
        if result is None or not result.flagged:
            continue
        values = asdict(result)
        for key in ("activity_id", "day", "easy_run_ids", "flagged"):
            values.pop(key)
        flags.append(
            FlagOut(
                kind="fast_start",
                week_start=_monday(session.day),
                day=session.day,
                sport="run",
                message=(
                    f"Fast start on your long run on {_date(session.day)}: the first third "
                    f"was {result.faster_than_easy_pct}% faster than your easy pace and the "
                    f"last third {result.slower_than_first_pct}% slower than the first."
                ),
                values=values,
                activity_id=session.activity_id,
                activity_ids=[session.activity_id, *result.easy_run_ids],
            )
        )
    return flags


def _spike_flags(
    weeks: Sequence[WeekOut], sessions: Sequence[SessionRecord], end: dt.date
) -> list[FlagOut]:
    flags = []
    for week in weeks:
        if not week.load_spike or week.cap is None:
            continue
        last = min(week.week_start + dt.timedelta(days=6), end)
        over = round((week.load - week.cap) / week.cap * 100, 1) if week.cap else None
        flags.append(
            FlagOut(
                kind="load_spike",
                week_start=week.week_start,
                day=None,
                sport=None,
                message=(
                    f"Load spike in the week of {_date(week.week_start)}: a load of "
                    f"{week.load:g} against a cap of {week.cap:g}, from the "
                    f"{_plural(week.weeks_used, 'full week')} before it."
                ),
                values={
                    "load": week.load,
                    "cap": week.cap,
                    "over_cap_pct": over,
                    "weeks_used": week.weeks_used,
                },
                activity_id=None,
                activity_ids=[s.activity_id for s in sessions if week.week_start <= s.day <= last],
            )
        )
    return flags


def _plateau_flags(
    sessions: Sequence[SessionRecord],
    mondays: Sequence[dt.date],
    end: dt.date,
    max_hr: float | None,
) -> list[FlagOut]:
    efforts = [e for s in sessions if (e := zone2_effort(s, max_hr)) is not None]
    flags = []
    for monday in mondays:
        day = min(monday + dt.timedelta(days=6), end)
        for sport in ("run", "ride"):
            result = check_plateau(efforts, sport, day)
            if result is None or not result.plateau:
                continue
            flags.append(
                FlagOut(
                    kind="plateau",
                    week_start=monday,
                    day=day,
                    sport=sport,
                    message=(
                        f"Plateau in your zone-2 {sport}s: efficiency changed "
                        f"{result.change_pct:+.1f}% over the last 4 weeks "
                        f"({result.sessions} sessions), after rising "
                        f"{result.previous_change_pct:.1f}% in the 4 weeks before."
                    ),
                    values={
                        "sessions": result.sessions,
                        "first_half_efficiency": result.first_half_efficiency,
                        "second_half_efficiency": result.second_half_efficiency,
                        "change_pct": result.change_pct,
                        "previous_change_pct": result.previous_change_pct,
                    },
                    activity_id=None,
                    activity_ids=list(result.activity_ids),
                )
            )
    return flags


def _recovery_flags(
    sessions: Sequence[SessionRecord],
    rows: dict[dt.date, DailyMetric],
    mondays: Sequence[dt.date],
    end: dt.date,
) -> list[FlagOut]:
    trained = {s.day for s in sessions}
    hrv = {d: r.hrv_ms for d, r in rows.items() if r.hrv_ms is not None}
    resting = {d: float(r.resting_hr) for d, r in rows.items() if r.resting_hr is not None}
    flags = []
    for monday in mondays:
        last = min(monday + dt.timedelta(days=6), end)
        days = [monday + dt.timedelta(days=k) for k in range((last - monday).days + 1)]
        streak_days = [d for d in days if days_without_rest(trained, d) >= REST_DAY_LIMIT]
        if streak_days:
            final = streak_days[-1]
            length = days_without_rest(trained, final)
            since = final - dt.timedelta(days=length - 1)
            flags.append(
                FlagOut(
                    kind="missed_recovery",
                    week_start=monday,
                    day=streak_days[0],
                    sport=None,
                    message=(
                        f"{length} days in a row without a rest day "
                        f"({_date(since)} to {_date(final)})."
                    ),
                    values={
                        "reason": "no_rest_day",
                        "days_without_rest": length,
                        "since": since.isoformat(),
                    },
                    activity_id=None,
                    activity_ids=[s.activity_id for s in sessions if since <= s.day <= final],
                )
            )
        poor = [m for d in days if (m := recovery_markers(hrv, resting, d)) and m.poor]
        if poor:
            first = poor[0]
            values: dict[str, Value] = {"reason": "low_hrv"}
            values |= {k: v for k, v in asdict(first).items() if k not in ("day", "poor")}
            values["poor_days"] = len(poor)
            flags.append(
                FlagOut(
                    kind="missed_recovery",
                    week_start=monday,
                    day=first.day,
                    sport=None,
                    message=(
                        f"Signs of poor recovery from {_date(first.day)}: your 7-day HRV is "
                        f"{first.hrv_pct_of_baseline}% of the 28 days before, and your resting "
                        f"heart rate is up {first.resting_hr_rise_bpm} bpm."
                    ),
                    values=values,
                    activity_id=None,
                    activity_ids=[],
                )
            )
    return flags


def _checks(
    week: WeekOut,
    flags: Sequence[FlagOut],
    sessions: Sequence[SessionRecord],
    end: dt.date,
    max_hr: float | None,
    drift_measured: set[int],
) -> list[CheckOut]:
    """The status of each kind of check for the end date's week.

    ``drift_measured`` holds the ids of activities whose heart-rate drift was measured.
    """
    this_week = [f for f in flags if f.week_start == week.week_start]
    current = [s for s in sessions if week.week_start <= s.day <= end]

    def flagged(kind: FlagKind) -> CheckOut | None:
        found = [f for f in this_week if f.kind == kind]
        return CheckOut(kind=kind, status="flagged", message=found[-1].message) if found else None

    def check(kind: FlagKind, measured: bool, clear: str, missing: str) -> CheckOut:
        return flagged(kind) or CheckOut(
            kind=kind,
            status="clear" if measured else "not_enough_data",
            message=clear if measured else missing,
        )

    efforts = [e for s in sessions if (e := zone2_effort(s, max_hr)) is not None]
    plateaus = [p for sport in ("run", "ride") if (p := check_plateau(efforts, sport, end))]
    plateau_clear = "; ".join(
        f"no plateau in your zone-2 {p.sport}s ({p.change_pct:+.1f}% over 4 weeks)"
        for p in plateaus
    )
    return [
        check(
            "load_spike",
            week.load_spike is not None,
            f"This week's load of {week.load:g} is within its cap of {week.cap:g}."
            if week.cap is not None
            else "",
            "No spike check yet: it needs 4 full weeks of history.",
        ),
        check(
            "hr_drift",
            any(s.activity_id in drift_measured for s in current),
            "No heart-rate drift over 5% on this week's steady sessions.",
            "No steady run or ride of 45 minutes or more this week.",
        ),
        check(
            "fast_start",
            any(check_fast_start(s, sessions, max_hr) is not None for s in current),
            "This week's long run started at an even pace.",
            "No long run this week, or no easy pace yet (3 easy runs in 4 weeks).",
        ),
        check(
            "plateau",
            bool(plateaus),
            plateau_clear[:1].upper() + plateau_clear[1:] + "." if plateaus else "",
            "Not enough zone-2 sessions to tell (6 in 4 weeks, after 4 weeks before).",
        ),
        check(
            "missed_recovery",
            True,
            f"{_plural(week.rest_days, 'rest day')} this week.",
            "",
        ),
    ]
