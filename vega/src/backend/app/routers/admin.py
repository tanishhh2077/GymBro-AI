"""The admin's review queue: flagged coach answers and plans, and marking them reviewed.

These two endpoints are the admin's only access to athlete data, and they show only
what a review needs: the flag, the flagged answer or plan, and what the coach used to
make it. The athlete appears as "Athlete #<user id>", never by email or display name.
Every route on this router depends on ``require_admin`` (401 without a session, 403
"Admins only" for an athlete), so a route added here later is protected too.
"""

import datetime as dt
from collections import defaultdict
from collections.abc import Sequence
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Query, status
from pydantic import AfterValidator, BaseModel, ConfigDict, Field
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.auth import DbSession, require_admin
from app.db import MAX_ROW_ID
from app.flags import clean_text
from app.models import (
    Activity,
    AiFlag,
    CoachMessage,
    FlagStatus,
    MessageKind,
    MessageRole,
    Plan,
    PlannedWorkout,
)

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])

MAX_ADMIN_NOTE_LENGTH = 1000  # ai_flags.admin_note


class FlaggedActivity(BaseModel):
    """The activity that a flagged insight is about."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    sport: str
    name: str
    started_at: dt.datetime


class FlaggedMessage(BaseModel):
    """A flagged coach message (chat answer, insight or weekly review) and its context."""

    id: int
    kind: str  # MessageKind
    content: str
    # What the coach looked up: the tool calls and the data they returned.
    data_used: list[dict[str, Any]] | None
    # True when a safety rule in code replaced the answer.
    safety_triggered: bool
    created_at: dt.datetime
    # For a chat answer: the athlete's latest chat message before the answer.
    question: str | None
    # For an insight: the activity it is about.
    activity: FlaggedActivity | None


class FlaggedWorkout(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    date: dt.date
    moved_from: dt.date | None
    sport: str | None  # None on a rest day
    intensity: str
    title: str
    details: str | None
    reason: str | None
    duration_min: int
    planned_load: float
    status: str


class FlaggedPlan(BaseModel):
    id: int
    week_start: dt.date
    summary: str | None
    source: str  # PlanSource
    planned_load: float
    load_cap: float
    checks: list[dict[str, Any]] | None
    created_at: dt.datetime
    workouts: list[FlaggedWorkout]  # in date order


class FlagOut(BaseModel):
    """One item in the review queue. Exactly one of ``message`` and ``plan`` is set."""

    id: int
    athlete: str  # "Athlete #<user id>"
    source: str  # FlagSource
    reason: str
    comment: str | None  # the athlete's text: untrusted, show it as plain text
    status: str  # FlagStatus
    admin_note: str | None
    created_at: dt.datetime
    reviewed_at: dt.datetime | None
    message: FlaggedMessage | None
    plan: FlaggedPlan | None


# The admin's own text; cleaned like the athlete's comment.
AdminNote = Annotated[
    str | None, Field(max_length=MAX_ADMIN_NOTE_LENGTH), AfterValidator(clean_text)
]


class FlagUpdate(BaseModel):
    status: FlagStatus
    # Left out: the note stays as it is. Null or blank: the note is removed.
    admin_note: AdminNote = None


@router.get("/flags", response_model=list[FlagOut])
def list_flags(
    db: DbSession,
    status_filter: Annotated[Literal["open", "reviewed", "all"], Query(alias="status")] = "open",
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[FlagOut]:
    """The review queue, newest first. Open flags unless ``status`` is "reviewed" or "all"."""
    query = select(AiFlag)
    if status_filter != "all":
        query = query.where(AiFlag.status == status_filter)
    flags = db.scalars(
        query.order_by(AiFlag.created_at.desc(), AiFlag.id.desc()).limit(limit).offset(offset)
    ).all()
    return _queue_items(db, flags)


@router.patch("/flags/{flag_id}", response_model=FlagOut)
def update_flag(
    flag_id: Annotated[int, Path(ge=1, le=MAX_ROW_ID)], body: FlagUpdate, db: DbSession
) -> FlagOut:
    """Mark a flag reviewed (with an optional note) or open it again.

    Marking it reviewed sets ``reviewed_at`` (a flag that was already reviewed keeps
    its first review time); opening it again clears ``reviewed_at``.
    """
    flag = db.get(AiFlag, flag_id)
    if flag is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Flag not found")
    if body.status == FlagStatus.OPEN:
        flag.reviewed_at = None
    elif flag.status != FlagStatus.REVIEWED:
        flag.reviewed_at = dt.datetime.now(dt.UTC)
    flag.status = body.status
    if "admin_note" in body.model_fields_set:
        flag.admin_note = body.admin_note
    db.commit()
    return _queue_items(db, [flag])[0]


def _queue_items(db: Session, flags: Sequence[AiFlag]) -> list[FlagOut]:
    messages = _flagged_messages(db, {f.message_id for f in flags if f.message_id is not None})
    plans = _flagged_plans(db, {f.plan_id for f in flags if f.plan_id is not None})
    return [
        FlagOut(
            id=flag.id,
            athlete=f"Athlete #{flag.user_id}",
            source=flag.source,
            reason=flag.reason,
            comment=flag.comment,
            status=flag.status,
            admin_note=flag.admin_note,
            created_at=flag.created_at,
            reviewed_at=flag.reviewed_at,
            message=messages.get(flag.message_id) if flag.message_id is not None else None,
            plan=plans.get(flag.plan_id) if flag.plan_id is not None else None,
        )
        for flag in flags
    ]


def _flagged_messages(db: Session, ids: set[int]) -> dict[int, FlaggedMessage]:
    if not ids:
        return {}
    messages = db.scalars(select(CoachMessage).where(CoachMessage.id.in_(ids))).all()
    activity_ids = {m.activity_id for m in messages if m.activity_id is not None}
    activities = (
        {a.id: a for a in db.scalars(select(Activity).where(Activity.id.in_(activity_ids)))}
        if activity_ids
        else {}
    )
    flagged = {}
    for message in messages:
        activity = activities.get(message.activity_id)
        # The database lets an insight point at any athlete's activity (threat-model
        # T11), so the queue shows the activity only when it is the same athlete's.
        if activity is not None and activity.user_id != message.user_id:
            activity = None
        flagged[message.id] = FlaggedMessage(
            id=message.id,
            kind=message.kind,
            content=message.content,
            data_used=message.data_used,
            safety_triggered=message.safety_triggered,
            created_at=message.created_at,
            question=_question(db, message) if message.kind == MessageKind.CHAT else None,
            activity=FlaggedActivity.model_validate(activity) if activity is not None else None,
        )
    return flagged


def _question(db: Session, answer: CoachMessage) -> str | None:
    """The athlete's latest chat message before ``answer``: the question it answers.

    Messages saved in the same transaction can share a created_at, so the id breaks ties.
    """
    return db.scalar(
        select(CoachMessage.content)
        .where(
            CoachMessage.user_id == answer.user_id,
            CoachMessage.kind == MessageKind.CHAT,
            CoachMessage.role == MessageRole.ATHLETE,
            or_(
                CoachMessage.created_at < answer.created_at,
                and_(CoachMessage.created_at == answer.created_at, CoachMessage.id < answer.id),
            ),
        )
        .order_by(CoachMessage.created_at.desc(), CoachMessage.id.desc())
        .limit(1)
    )


def _flagged_plans(db: Session, ids: set[int]) -> dict[int, FlaggedPlan]:
    if not ids:
        return {}
    workouts: dict[int, list[FlaggedWorkout]] = defaultdict(list)
    for workout in db.scalars(
        select(PlannedWorkout)
        .where(PlannedWorkout.plan_id.in_(ids))
        .order_by(PlannedWorkout.date, PlannedWorkout.id)
    ):
        workouts[workout.plan_id].append(FlaggedWorkout.model_validate(workout))
    return {
        plan.id: FlaggedPlan(
            id=plan.id,
            week_start=plan.week_start,
            summary=plan.summary,
            source=plan.source,
            planned_load=plan.planned_load,
            load_cap=plan.load_cap,
            checks=plan.checks,
            created_at=plan.created_at,
            workouts=workouts[plan.id],
        )
        for plan in db.scalars(select(Plan).where(Plan.id.in_(ids)))
    }
