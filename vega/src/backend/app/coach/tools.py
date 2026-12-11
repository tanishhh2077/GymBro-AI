"""The chat's six read-only tools (docs/plans/chat.md).

``ToolRunner`` holds the signed-in athlete, so every query filters on their id and the
model never passes a user id. Results are fixed JSON fields with every number written
by code as a display string (the model copies, never computes), escaped with
``prompts.data_block`` and capped at ``RESULT_CAP_BYTES``.
"""

import datetime as dt
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.coach.insight import format_time
from app.coach.prompts import data_block
from app.coach.structured import api_schema, round_half_up
from app.db import MAX_ROW_ID
from app.importer import utc_day
from app.models import (
    Activity,
    ActivitySport,
    DailyMetric,
    Goal,
    PlannedWorkout,
    User,
)
from app.plans_query import find_current_plan
from app.training_log import TrainingLog, build_training_log

RESULT_CAP_BYTES = 4096
MAX_SPLITS = 30
DEFAULT_LIMIT = 10
DEFAULT_WEEKS = 12
DEFAULT_DAYS = 28

NON_NUMBER_KEYS = frozenset(
    {
        "id",
        "name",
        "title",
        "target",
        "date",
        "week_start",
        "event_date",
        "sport",
        "kind",
        "status",
        "source",
        "intensity",
        "zone",
        "error",
        "available_days",
        "flag_kinds",
        "split",
    }
)

BAD_INPUT = {"error": "bad input"}
NOT_FOUND = {"error": "not found"}
TOO_LARGE = {"error": "result too large"}


# ------------------------------------------------------------------------ inputs


class _Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


def _parse_day(value: str | None) -> str | None:
    if value is not None:
        dt.datetime.strptime(value, "%Y-%m-%d")
    return value


class ActivitiesInput(_Input):
    sport: ActivitySport | None = Field(description="Only this sport, or null for all.")
    from_date: str | None = Field(description="First day, YYYY-MM-DD, or null.")
    to_date: str | None = Field(description="Last day, YYYY-MM-DD, or null.")
    limit: int | None = Field(ge=1, le=20, description="1 to 20; null means 10.")

    _days = field_validator("from_date", "to_date")(_parse_day)


class DetailInput(_Input):
    activity_id: int = Field(ge=1, le=MAX_ROW_ID, description="An id from get_activities.")


class TrainingLoadInput(_Input):
    weeks: int | None = Field(ge=1, le=12, description="1 to 12; null means 12.")


class NoInput(_Input):
    pass


class RecoveryInput(_Input):
    days: int | None = Field(ge=1, le=28, description="1 to 28; null means 28.")


_TOOLS: dict[str, tuple[type[_Input], str]] = {
    "get_activities": (
        ActivitiesInput,
        "The athlete's activities, newest first, with distance, duration, pace, average "
        "heart rate, load and the kinds of flags on each.",
    ),
    "get_activity_detail": (
        DetailInput,
        "One activity in detail: splits, heart-rate zones, heart-rate drift, fast start "
        "and best efforts.",
    ),
    "get_training_load": (
        TrainingLoadInput,
        "Weekly training load and cap, load spikes, the training flags of those weeks, "
        "and today's fitness, fatigue and form.",
    ),
    "get_goal": (NoInput, "The athlete's main goal."),
    "get_plan": (NoInput, "The athlete's current weekly plan."),
    "get_recovery": (
        RecoveryInput,
        "Daily sleep, resting heart rate and HRV, oldest first.",
    ),
}

TOOL_DEFINITIONS: list[dict[str, Any]] = [
    {
        "name": name,
        "description": description,
        "input_schema": api_schema(model),
        "strict": True,
    }
    for name, (model, description) in _TOOLS.items()
]


# -------------------------------------------------------------------- formatting


def _int(x: float) -> str:
    return str(int(round_half_up(x)))


def _one(x: float) -> str:
    return str(round_half_up(x, 1))


def _distance(sport: str, metres: float | None) -> str | None:
    if not metres or metres <= 0:
        return None
    if sport == ActivitySport.SWIM:
        return f"{_int(metres)} m"
    return f"{_one(metres / 1000)} km"


def _pace(sport: str, metres: float | None, seconds: float | None) -> str | None:
    if not metres or metres <= 0 or not seconds or seconds <= 0:
        return None
    if sport == ActivitySport.RUN:
        return f"{format_time(seconds / (metres / 1000))} /km"
    if sport == ActivitySport.SWIM:
        return f"{format_time(seconds / (metres / 100))} /100 m"
    if sport == ActivitySport.RIDE:
        return f"{_one((metres / 1000) / (seconds / 3600))} km/h"
    return None


def _bpm(value: float | None) -> str | None:
    return f"{_int(value)} bpm" if value is not None else None


def _load(value: float | None) -> str | None:
    return _int(value) if value is not None else None


def _flag_value(key: str, value: float) -> str:
    if key.endswith("_pace_s"):
        return f"{format_time(value)} /km"
    if key.endswith("_speed_ms"):
        return f"{_one(value * 3.6)} km/h"
    text = _one(value)
    return text[:-2] if text.endswith(".0") else text


def _split_pace(sport: str, pace_s: float | None) -> str | None:
    if not pace_s or pace_s <= 0:
        return None
    if sport == ActivitySport.RUN:
        return f"{format_time(pace_s)} /km"
    if sport == ActivitySport.SWIM:
        return f"{format_time(pace_s)} /100 m"
    if sport == ActivitySport.RIDE:
        return f"{_one(3600 / pace_s)} km/h"
    return None


def _sample(items: list[Any], size: int) -> list[Any]:
    """``size`` items spread evenly, always keeping the first and the last."""
    if len(items) <= size:
        return items
    return [items[round(i * (len(items) - 1) / (size - 1))] for i in range(size)]


def _best_effort_distance(metres: float) -> str:
    return f"{int(metres // 1000)} km" if metres % 1000 == 0 else f"{_int(metres)} m"


# -------------------------------------------------------------------- number fields


def number_sources(data: Any, key: str | None = None) -> list[str]:
    """Every number field of a tool result, as strings: walks dicts and lists; skips
    booleans, nulls and the scalars under ``NON_NUMBER_KEYS`` (a scalar in a list takes
    the list's key)."""
    if isinstance(data, dict):
        return [s for k, v in data.items() for s in number_sources(v, k)]
    if isinstance(data, list):
        return [s for item in data for s in number_sources(item, key)]
    if isinstance(data, bool) or data is None or key in NON_NUMBER_KEYS:
        return []
    if isinstance(data, str | int | float):
        return [str(data)]
    return []


# ------------------------------------------------------------------------ runner


@dataclass(slots=True)
class ToolOutcome:
    name: str
    input: dict[str, Any]  # the validated input with defaults applied; {} when invalid
    data: dict[str, Any]  # the capped result
    is_error: bool
    text: str  # data_block(data), sent to the model


class _NotFound(Exception):
    pass


class ToolRunner:
    """Runs the tools for one signed-in athlete, as of ``today`` (UTC)."""

    def __init__(self, db: Session, user: User, today: dt.date) -> None:
        self.db = db
        self.user = user
        self.today = today
        self._log: TrainingLog | None = None

    def run(self, name: str, raw_input: Any) -> ToolOutcome:
        tool = _TOOLS.get(name)
        if tool is None or not isinstance(raw_input, dict):
            # The name is the model's text: an unknown one is stored cut to 64 characters.
            return _outcome(str(name)[:64], {}, dict(BAD_INPUT), True)
        try:
            parsed = tool[0].model_validate(raw_input)
        except ValidationError:
            return _outcome(name, {}, dict(BAD_INPUT), True)
        effective = parsed.model_dump(mode="json")
        try:
            data = getattr(self, f"_{name}")(parsed, effective)
        except _NotFound:
            return _outcome(name, effective, dict(NOT_FOUND), True)
        return _capped(name, effective, data)

    # ----------------------------------------------------------------- helpers

    def _today_log(self) -> TrainingLog:
        if self._log is None:
            self._log = build_training_log(self.db, self.user, end=self.today)
        return self._log

    def _end_of_today(self) -> dt.datetime:
        return dt.datetime.combine(self.today + dt.timedelta(days=1), dt.time(), dt.UTC)

    def _flag_kinds(self, activity_id: int) -> list[str]:
        return [f.kind for f in self._today_log().flags if f.activity_id == activity_id]

    def _summary(self, a: Activity) -> dict[str, Any]:
        seconds = a.moving_s or a.elapsed_s
        return {
            "id": a.id,
            "date": utc_day(a.started_at).isoformat(),
            "sport": a.sport,
            "name": a.name,
            "distance": _distance(a.sport, a.distance_m),
            "duration": format_time(seconds) if seconds else None,
            "pace": _pace(a.sport, a.distance_m, seconds),
            "avg_hr": _bpm(a.avg_hr),
            "load": _load(a.training_load),
        }

    # ------------------------------------------------------------------- tools

    def _get_activities(self, p: ActivitiesInput, effective: dict[str, Any]) -> dict[str, Any]:
        limit = p.limit if p.limit is not None else DEFAULT_LIMIT
        effective["limit"] = limit
        query = select(Activity).where(
            Activity.user_id == self.user.id, Activity.started_at < self._end_of_today()
        )
        if p.sport is not None:
            query = query.where(Activity.sport == p.sport)
        if p.from_date is not None:
            first = dt.date.fromisoformat(p.from_date)
            query = query.where(
                Activity.started_at >= dt.datetime.combine(first, dt.time(), dt.UTC)
            )
        if p.to_date is not None:
            last = dt.date.fromisoformat(p.to_date) + dt.timedelta(days=1)
            query = query.where(Activity.started_at < dt.datetime.combine(last, dt.time(), dt.UTC))
        rows = self.db.scalars(
            query.order_by(Activity.started_at.desc(), Activity.id.desc()).limit(limit)
        )
        return {
            "activities": [{**self._summary(a), "flag_kinds": self._flag_kinds(a.id)} for a in rows]
        }

    def _get_activity_detail(self, p: DetailInput, effective: dict[str, Any]) -> dict[str, Any]:
        a = self.db.scalar(
            select(Activity).where(Activity.id == p.activity_id, Activity.user_id == self.user.id)
        )
        if a is None:
            raise _NotFound
        metrics = a.metrics or {}
        splits = [
            {
                "split": s.get("index"),
                "pace": _split_pace(a.sport, s.get("pace_s")),
                "avg_hr": _bpm(s.get("avg_hr")),
                "partial": bool(s.get("partial")),
            }
            for s in metrics.get("splits") or []
        ]
        zones = None
        zone_rows = metrics.get("hr_zones") or []
        total = sum(z.get("seconds") or 0 for z in zone_rows)
        if total > 0:
            zones = [
                {
                    "zone": f"Z{z['zone']} {z.get('name', '')}".strip(),
                    "pct": f"{_int((z.get('seconds') or 0) / total * 100)}%",
                }
                for z in zone_rows
            ]
        drift_row = metrics.get("hr_drift")
        drift = (
            {"pct": f"{_one(drift_row['drift_pct'])}%", "flagged": bool(drift_row.get("flagged"))}
            if drift_row
            else None
        )
        day = utc_day(a.started_at)
        sunday = day + dt.timedelta(days=6 - day.weekday())
        fast_start = None
        for flag in build_training_log(self.db, self.user, end=sunday).flags:
            if flag.kind == "fast_start" and flag.activity_id == a.id:
                v = flag.values
                fast_start = {
                    "first_third": f"{format_time(float(v['first_third_pace_s']))} /km",  # type: ignore[arg-type]
                    "middle_third": f"{format_time(float(v['middle_third_pace_s']))} /km",  # type: ignore[arg-type]
                    "last_third": f"{format_time(float(v['last_third_pace_s']))} /km",  # type: ignore[arg-type]
                    "faster_than_easy": f"{_one(float(v['faster_than_easy_pct']))}%",  # type: ignore[arg-type]
                    "slower_than_first": f"{_one(float(v['slower_than_first_pct']))}%",  # type: ignore[arg-type]
                }
                break
        return {
            **self._summary(a),
            "max_hr": _bpm(a.max_hr),
            "splits": _sample(splits, MAX_SPLITS),
            "zones": zones,
            "drift": drift,
            "fast_start": fast_start,
            "best_efforts": [
                {
                    "distance": _best_effort_distance(e["distance_m"]),
                    "time": format_time(e["elapsed_s"]),
                }
                for e in metrics.get("best_efforts") or []
            ],
        }

    def _get_training_load(self, p: TrainingLoadInput, effective: dict[str, Any]) -> dict[str, Any]:
        weeks = p.weeks if p.weeks is not None else DEFAULT_WEEKS
        effective["weeks"] = weeks
        log = self._today_log()
        chosen = log.weeks[-weeks:]
        starts = {w.week_start for w in chosen}
        last = log.days[-1] if log.days else None
        return {
            "weeks": [
                {
                    "week_start": w.week_start.isoformat(),
                    "load": _int(w.load),
                    "cap": _load(w.cap),
                    "load_spike": w.load_spike,
                }
                for w in chosen
            ],
            "today": {
                "fitness": _one(last.fitness) if last and last.fitness is not None else None,
                "fatigue": _one(last.fatigue) if last and last.fatigue is not None else None,
                "form": _one(last.form) if last and last.form is not None else None,
            },
            "flags": [
                {
                    "kind": f.kind,
                    "week_start": f.week_start.isoformat(),
                    "message": f.message,
                    "values": {
                        k: _flag_value(k, v)
                        for k, v in f.values.items()
                        if isinstance(v, int | float) and not isinstance(v, bool)
                    },
                }
                for f in log.flags
                if f.week_start in starts
            ],
        }

    def _get_goal(self, p: NoInput, effective: dict[str, Any]) -> dict[str, Any]:
        goal = self.db.scalar(select(Goal).where(Goal.user_id == self.user.id, Goal.is_main))
        if goal is None:
            return {"goal": None}
        return {
            "goal": {
                "sport": goal.sport,
                "name": goal.name,
                "event_date": goal.event_date.isoformat() if goal.event_date else None,
                "target": goal.target,
                "days_per_week": goal.days_per_week,
                "available_days": goal.available_days,
            }
        }

    def _get_plan(self, p: NoInput, effective: dict[str, Any]) -> dict[str, Any]:
        plan = find_current_plan(self.db, self.user.id, self.today)
        if plan is None:
            return {"plan": None}
        workouts = self.db.scalars(
            select(PlannedWorkout)
            .where(PlannedWorkout.plan_id == plan.id)
            .order_by(PlannedWorkout.date, PlannedWorkout.id)
        )
        return {
            "plan": {
                "week_start": plan.week_start.isoformat(),
                "source": plan.source,
                "load_cap": _int(plan.load_cap),
                "planned_load": _int(plan.planned_load),
                "workouts": [
                    {
                        "date": w.date.isoformat(),
                        "sport": w.sport,
                        "intensity": w.intensity,
                        "title": w.title,
                        "duration": f"{w.duration_min} min",
                        "status": w.status,
                    }
                    for w in workouts
                ],
            }
        }

    def _get_recovery(self, p: RecoveryInput, effective: dict[str, Any]) -> dict[str, Any]:
        days = p.days if p.days is not None else DEFAULT_DAYS
        effective["days"] = days
        first = self.today - dt.timedelta(days=days - 1)
        rows = self.db.scalars(
            select(DailyMetric)
            .where(
                DailyMetric.user_id == self.user.id,
                DailyMetric.date >= first,
                DailyMetric.date <= self.today,
            )
            .order_by(DailyMetric.date)
        )
        return {
            "days": [
                {
                    "date": r.date.isoformat(),
                    "sleep": f"{_one(r.sleep_hours)} h" if r.sleep_hours is not None else None,
                    "resting_hr": _bpm(r.resting_hr),
                    "hrv": f"{_int(r.hrv_ms)} ms" if r.hrv_ms is not None else None,
                }
                for r in rows
                if r.sleep_hours is not None or r.resting_hr is not None or r.hrv_ms is not None
            ]
        }


# --------------------------------------------------------------------------- cap


def _outcome(
    name: str, effective: dict[str, Any], data: dict[str, Any], is_error: bool
) -> ToolOutcome:
    return ToolOutcome(name, effective, data, is_error, data_block(data))


def _fits(text: str) -> bool:
    return len(text.encode()) <= RESULT_CAP_BYTES


def _drop_one(name: str, data: dict[str, Any]) -> bool:
    """Remove the next item in the tool's truncation order; False when none is left."""
    if name == "get_activities" and data.get("activities"):
        data["activities"].pop()
        return True
    if name == "get_training_load" and data.get("weeks"):
        week = data["weeks"].pop(0)["week_start"]
        data["flags"] = [f for f in data["flags"] if f["week_start"] != week]
        return True
    if name == "get_recovery" and data.get("days"):
        data["days"].pop(0)
        return True
    if name == "get_activity_detail":
        if data.get("best_efforts"):
            data["best_efforts"].pop()
            return True
        splits = data.get("splits") or []
        if len(splits) > 2:
            splits.pop(len(splits) // 2)
            return True
    return False


def _capped(name: str, effective: dict[str, Any], data: dict[str, Any]) -> ToolOutcome:
    text = data_block(data)
    while not _fits(text):
        if not _drop_one(name, data):
            return _outcome(name, effective, dict(TOO_LARGE), True)
        data["truncated"] = True
        text = data_block(data)
    return ToolOutcome(name, effective, data, False, text)
