"""Everything Vega stores about one athlete, as one JSON document (GET /me/export).

The proposal promises that athletes can export all their data at any time. The
document has the profile, goals, daily metrics, plans with their workouts and
check results, coach messages, the athlete's flags in the review queue, and the
activities with their metrics and per-second samples (the stream).

It leaves out the password hash and the sign-in sessions, which are secrets rather
than the athlete's data, and the user_id column, which is the same on every row.

The streams make up most of the size. The synthetic athletes record a sample every
10 seconds, and their 12 weeks of streams come to 1.1 to 1.7 MB of JSON; a watch that
records every second makes about ten times that, roughly 15 MB. So the activities
come last and are written one at a time: the server holds one activity's stream in
memory at a time, not all of them.
"""

import json
from collections import defaultdict
from collections.abc import Iterator
from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy import Select, inspect, select
from sqlalchemy.orm import Session

from app.db import Base
from app.models import (
    Activity,
    ActivityStream,
    AiFlag,
    CoachMessage,
    DailyMetric,
    Goal,
    Plan,
    PlannedWorkout,
    User,
)

FORMAT_VERSION = 1

# The profile is listed field by field, so a secret column such as the password
# hash can never slip into the export.
PROFILE_FIELDS = (
    "id",
    "email",
    "display_name",
    "sex",
    "birth_year",
    "max_hr",
    "role",
    "created_at",
)

ACTIVITIES_PER_FETCH = 20  # rows read from the database at a time


def export_document(db: Session, user: User) -> Iterator[str]:
    """The athlete's data as a JSON document, in pieces of text.

    Everything except the activities is read now, so a database error answers 500
    before any of the download is sent. The activities are read while the pieces
    are being sent. Every query is limited to ``user.id``; planned workouts and
    streams, which have no user_id column, through their plan or activity.
    """
    head = {
        "app": "Vega",
        "format_version": FORMAT_VERSION,
        "exported_at": datetime.now(UTC),
        "profile": {field: getattr(user, field) for field in PROFILE_FIELDS},
        "goals": _rows(db, select(Goal).where(Goal.user_id == user.id).order_by(Goal.id)),
        "daily_metrics": _rows(
            db,
            select(DailyMetric).where(DailyMetric.user_id == user.id).order_by(DailyMetric.date),
        ),
        "plans": _plans(db, user.id),
        "coach_messages": _rows(
            db,
            select(CoachMessage)
            .where(CoachMessage.user_id == user.id)
            .order_by(CoachMessage.created_at, CoachMessage.id),
        ),
        "ai_flags": _rows(db, select(AiFlag).where(AiFlag.user_id == user.id).order_by(AiFlag.id)),
    }
    return _pieces(head, _activities(db, user.id))


def _pieces(head: dict[str, Any], activities: Iterator[dict[str, Any]]) -> Iterator[str]:
    # The head without its closing brace, then "activities": [...] and the brace.
    yield _dumps(head)[:-1] + ',"activities":['
    for index, activity in enumerate(activities):
        yield ("," if index else "") + _dumps(activity)
    yield "]}"


def _activities(db: Session, user_id: int) -> Iterator[dict[str, Any]]:
    """The athlete's activities, oldest first, each with its stream (or None)."""
    rows = db.execute(
        select(Activity, ActivityStream)
        .outerjoin(ActivityStream, ActivityStream.activity_id == Activity.id)
        .where(Activity.user_id == user_id)
        .order_by(Activity.started_at, Activity.id)
        .execution_options(yield_per=ACTIVITIES_PER_FETCH)
    )
    for activity, stream in rows:
        row = _row(activity)
        row["stream"] = None if stream is None else {"samples": stream.samples, "laps": stream.laps}
        yield row


def _plans(db: Session, user_id: int) -> list[dict[str, Any]]:
    """The athlete's plans, oldest week first, each with its workouts in date order."""
    workouts = defaultdict(list)
    for workout in db.scalars(
        select(PlannedWorkout)
        .join(Plan, PlannedWorkout.plan_id == Plan.id)
        .where(Plan.user_id == user_id)
        .order_by(PlannedWorkout.date, PlannedWorkout.id)
    ):
        workouts[workout.plan_id].append(_row(workout))
    plans = _rows(
        db, select(Plan).where(Plan.user_id == user_id).order_by(Plan.week_start, Plan.id)
    )
    for plan in plans:
        plan["workouts"] = workouts[plan["id"]]
    return plans


def _rows(db: Session, query: Select) -> list[dict[str, Any]]:
    return [_row(item) for item in db.scalars(query)]


def _row(item: Base) -> dict[str, Any]:
    """Every column of a database row except user_id."""
    columns = inspect(item).mapper.column_attrs
    return {column.key: getattr(item, column.key) for column in columns if column.key != "user_id"}


def _dumps(value: Any) -> str:
    return json.dumps(value, default=_json_value, ensure_ascii=False, separators=(",", ":"))


def _json_value(value: Any) -> str:
    if isinstance(value, date):  # also datetime, a subclass of date
        return value.isoformat()
    raise TypeError(f"Cannot export a value of type {type(value).__name__}")
