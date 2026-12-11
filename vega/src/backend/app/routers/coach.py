"""The coach's post-activity insight (mock-up 03).

POST generates a new insight only when the athlete clicks "Get insight" or
"Regenerate"; GET returns the newest one. Every query is filtered by the signed-in
athlete's id, so another athlete's activity answers 404.

The numbers come from the same places as the rest of the app: the activity's
columns, the drift stored at import (``metrics["hr_drift"]``), and the training
log for the activity's week (load, cap, spike and the fast-start, plateau and
missed-recovery flags). See docs/plans/activity-insight.md.
"""

import datetime as dt
import json
import logging
import math
import unicodedata
from dataclasses import replace
from typing import Any

from fastapi import APIRouter, HTTPException, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, field_validator
from sqlalchemy import select

from app import rate_limit
from app.auth import CurrentUser, DbSession
from app.coach import guardrails
from app.coach.chat import MAX_QUESTION_CHARS, answer_question, load_history
from app.coach.client import Coach
from app.coach.insight import (
    BASELINE_DAYS,
    ActivityInput,
    TrendInput,
    WeekInput,
    build_insight_facts,
    generate_insight,
)
from app.coach.prompts import CHAT_PROMPT_VERSION
from app.coach.tools import ToolRunner
from app.flags import open_flag
from app.importer import utc_day
from app.models import Activity, CoachMessage, FlagSource, MessageKind, MessageRole, User
from app.routers import goals as goals_router
from app.training_log import TrainingLog, build_training_log

log = logging.getLogger(__name__)

router = APIRouter(tags=["coach"])

RATE_LIMITED_MESSAGE = "You've asked for a lot of insights. Try again in an hour."
DROPPED_REASON = "insight_dropped_observation"
CHAT_RATE_LIMITED_MESSAGE = "You've asked a lot of questions. Try again in an hour."
CHAT_HISTORY_LIMIT = 50


class InsightOut(BaseModel):
    id: int
    insight: dict[str, Any]
    data_used: list[dict[str, Any]] | None
    created_at: dt.datetime


def _aware(timestamp: dt.datetime) -> dt.datetime:
    """SQLite (tests) gives naive datetimes that are already UTC."""
    return timestamp if timestamp.tzinfo is not None else timestamp.replace(tzinfo=dt.UTC)


def _zone_pct(metrics: dict[str, Any] | None) -> dict[str, float] | None:
    """Percent of the time with heart-rate zones, so the five add up to 100."""
    zones = (metrics or {}).get("hr_zones")
    if not zones:
        return None
    total = sum(zone.get("seconds") or 0 for zone in zones)
    if total <= 0:
        return None
    return {f"z{zone['zone']}": (zone.get("seconds") or 0) / total * 100 for zone in zones}


def _to_input(activity: Activity) -> ActivityInput:
    drift = (activity.metrics or {}).get("hr_drift")
    return ActivityInput(
        id=activity.id,
        sport=activity.sport,
        started_at=_aware(activity.started_at),
        name=activity.name,
        distance_m=activity.distance_m,
        moving_s=activity.moving_s,
        avg_hr=activity.avg_hr,
        max_hr=activity.max_hr,
        training_load=activity.training_load,
        zone_pct=_zone_pct(activity.metrics),
        hr_drift_pct=drift.get("drift_pct") if drift else None,
        hr_drift_flagged=drift.get("flagged") if drift else None,
    )


def _week_and_trend(
    training_log: TrainingLog, activity: Activity, week_start: dt.date
) -> tuple[WeekInput, TrendInput, dict[str, Any]]:
    """The activity's week, its flags and its fast-start values, from the training log."""
    week_out = next((w for w in training_log.weeks if w.week_start == week_start), None)
    week = (
        WeekInput(load=week_out.load, cap=week_out.cap, load_spike=week_out.load_spike)
        if week_out is not None
        else WeekInput()
    )
    fast_start: dict[str, Any] = {}
    plateau = missed_recovery = None
    for flag in training_log.flags:
        if flag.kind == "fast_start" and flag.activity_id == activity.id:
            values = flag.values
            fast_start = {
                "fast_start_flagged": True,
                "third_paces_s_per_km": (
                    float(values["first_third_pace_s"]),  # type: ignore[arg-type]
                    float(values["middle_third_pace_s"]),  # type: ignore[arg-type]
                    float(values["last_third_pace_s"]),  # type: ignore[arg-type]
                ),
            }
        elif flag.week_start != week_start:
            continue
        elif flag.kind == "plateau" and flag.sport == activity.sport:
            plateau = True
        elif flag.kind == "missed_recovery":
            missed_recovery = True
    return week, TrendInput(plateau, missed_recovery), fast_start


def _owned_activity(db: DbSession, user: User, activity_id: int) -> Activity:
    activity = db.scalar(
        select(Activity).where(Activity.id == activity_id, Activity.user_id == user.id)
    )
    if activity is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Activity not found")
    return activity


def _out(row: CoachMessage) -> InsightOut:
    return InsightOut(
        id=row.id,
        insight=json.loads(row.content),
        data_used=row.data_used,
        created_at=row.created_at,
    )


@router.post(
    "/activities/{activity_id}/insight",
    status_code=status.HTTP_201_CREATED,
    response_model=InsightOut,
)
def create_insight(
    activity_id: int, user: CurrentUser, db: DbSession, coach: Coach
) -> InsightOut | JSONResponse:
    """Generate a new insight for one of the athlete's activities and keep the old ones.

    201 with the insight; 429 ``rate_limited`` after 10 attempts in an hour; 502
    ``coach_bad_output`` when no answer passed the checks (nothing is saved); 503 and
    422 from the coach.
    """
    activity = _owned_activity(db, user, activity_id)
    wait_s = rate_limit.start_insight(user.id)
    if wait_s > 0:
        return JSONResponse(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            content={"detail": RATE_LIMITED_MESSAGE, "code": "rate_limited"},
            headers={"Retry-After": str(max(1, math.ceil(wait_s)))},
        )

    started_at = _aware(activity.started_at)
    history = db.scalars(
        select(Activity).where(
            Activity.user_id == user.id,
            Activity.id != activity.id,
            Activity.started_at >= started_at - dt.timedelta(days=BASELINE_DAYS),
            Activity.started_at < started_at,
        )
    ).all()
    day = utc_day(activity.started_at)
    week_start = day - dt.timedelta(days=day.weekday())
    training_log = build_training_log(db, user, end=week_start + dt.timedelta(days=6))
    week, trend, fast_start = _week_and_trend(training_log, activity, week_start)

    activity_input = replace(_to_input(activity), **fast_start)
    facts = build_insight_facts(activity_input, [_to_input(h) for h in history], week, trend)
    result = generate_insight(coach, facts)

    if result.status != "ok" or result.insight is None:
        log.info("insight unavailable for activity %s: %s", activity.id, result.reasons)
        return JSONResponse(
            status_code=status.HTTP_502_BAD_GATEWAY,
            content={
                "detail": "The coach's answer didn't pass our checks. Please try again.",
                "code": "coach_bad_output",
            },
        )

    row = CoachMessage(
        user_id=user.id,
        kind=MessageKind.INSIGHT,
        role=MessageRole.COACH,
        content=json.dumps(result.insight.model_dump()),
        activity_id=activity.id,
        data_used=result.data_used,
    )
    db.add(row)
    db.flush()
    if result.dropped:
        open_flag(
            db, user.id, message_id=row.id, source=FlagSource.GUARDRAIL, reason=DROPPED_REASON
        )
    db.commit()
    db.refresh(row)
    return _out(row)


@router.get("/activities/{activity_id}/insight", response_model=InsightOut)
def get_insight(activity_id: int, user: CurrentUser, db: DbSession) -> InsightOut | JSONResponse:
    """The newest insight for one of the athlete's activities, or 404 ``no_insight``."""
    activity = _owned_activity(db, user, activity_id)
    row = db.scalar(
        select(CoachMessage)
        .where(
            CoachMessage.user_id == user.id,
            CoachMessage.activity_id == activity.id,
            CoachMessage.kind == MessageKind.INSIGHT,
        )
        .order_by(CoachMessage.created_at.desc(), CoachMessage.id.desc())
        .limit(1)
    )
    if row is None:
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"detail": "No insight yet", "code": "no_insight"},
        )
    return _out(row)


# ------------------------------------------------------------------ Ask your coach

# Control (Cc), invisible format (Cf), private-use (Co) and surrogate (Cs) characters
# are removed from a question; newlines and tabs are kept.
_QUESTION_DROPPED = {"Cc", "Cf", "Co", "Cs"}


class ChatIn(BaseModel):
    message: str

    @field_validator("message")
    @classmethod
    def _clean(cls, value: str) -> str:
        cleaned = "".join(
            ch for ch in value if ch in "\n\t" or unicodedata.category(ch) not in _QUESTION_DROPPED
        ).strip()
        if not 1 <= len(cleaned) <= MAX_QUESTION_CHARS:
            raise ValueError(f"A question has 1 to {MAX_QUESTION_CHARS} characters")
        return cleaned


class MessageOut(BaseModel):
    id: int
    role: str
    content: str
    data_used: list[dict[str, Any]] | None
    safety_triggered: bool
    feedback: str | None
    created_at: dt.datetime


class ChatExchangeOut(BaseModel):
    question: MessageOut
    answer: MessageOut


def _message_out(row: CoachMessage) -> MessageOut:
    return MessageOut.model_validate(row, from_attributes=True)


@router.post("/coach/messages", status_code=status.HTTP_201_CREATED, response_model=ChatExchangeOut)
def ask_coach(
    body: ChatIn, user: CurrentUser, db: DbSession, coach: Coach
) -> ChatExchangeOut | JSONResponse:
    """Ask your coach a question about your own training.

    201 with the question and the answer; 422 for an empty or too long question; 429
    ``rate_limited`` after 20 questions in an hour; 503, 422 and 502 from the coach, and
    then nothing is saved. A question that mentions a symptom gets a fixed answer with
    no model call.
    """
    wait_s = rate_limit.start_chat(user.id)
    if wait_s > 0:
        return JSONResponse(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            content={"detail": CHAT_RATE_LIMITED_MESSAGE, "code": "rate_limited"},
            headers={"Retry-After": str(max(1, math.ceil(wait_s)))},
        )
    message = body.message

    if guardrails.is_symptom(message):
        question = _chat_row(user.id, MessageRole.ATHLETE, message)
        db.add(question)
        db.flush()
        answer = _chat_row(
            user.id, MessageRole.COACH, guardrails.SYMPTOM_ANSWER, data_used=[], safety=True
        )
        db.add(answer)
        db.flush()
        open_flag(
            db, user.id, message_id=answer.id, source=FlagSource.GUARDRAIL, reason="chat_symptom"
        )
        return _commit_exchange(db, question, answer)

    history = load_history(db, user.id)
    runner = ToolRunner(db, user, goals_router.today_utc())
    result = answer_question(coach, runner, history, message)

    question = _chat_row(user.id, MessageRole.ATHLETE, message)
    db.add(question)
    db.flush()
    answer = _chat_row(
        user.id,
        MessageRole.COACH,
        result.answer,
        data_used=[
            {
                "source": "chat_tools",
                "tools": result.tool_log,
                "unchecked_numbers": result.unchecked,
                "leak_blocked": result.leaked,
                "off_topic": result.off_topic,
                "prompt_version": CHAT_PROMPT_VERSION,
                "model": result.model,
                "calls": result.calls,
            }
        ],
    )
    db.add(answer)
    db.flush()
    if result.unchecked:
        open_flag(
            db,
            user.id,
            message_id=answer.id,
            source=FlagSource.GUARDRAIL,
            reason="chat_unchecked_number",
        )
    if result.leaked:
        open_flag(
            db,
            user.id,
            message_id=answer.id,
            source=FlagSource.GUARDRAIL,
            reason="chat_prompt_leak",
        )
    return _commit_exchange(db, question, answer)


@router.get("/coach/messages", response_model=list[MessageOut])
def list_chat(user: CurrentUser, db: DbSession) -> list[MessageOut]:
    """The athlete's last 50 chat messages, oldest first."""
    rows = list(
        db.scalars(
            select(CoachMessage)
            .where(CoachMessage.user_id == user.id, CoachMessage.kind == MessageKind.CHAT)
            .order_by(CoachMessage.created_at.desc(), CoachMessage.id.desc())
            .limit(CHAT_HISTORY_LIMIT)
        )
    )
    rows.reverse()
    return [_message_out(row) for row in rows]


def _chat_row(
    user_id: int,
    role: MessageRole,
    content: str,
    *,
    data_used: list[dict[str, Any]] | None = None,
    safety: bool = False,
) -> CoachMessage:
    return CoachMessage(
        user_id=user_id,
        kind=MessageKind.CHAT,
        role=role,
        content=content,
        data_used=data_used,
        safety_triggered=safety,
    )


def _commit_exchange(
    db: DbSession, question: CoachMessage, answer: CoachMessage
) -> ChatExchangeOut:
    db.commit()
    db.refresh(question)
    db.refresh(answer)
    return ChatExchangeOut(question=_message_out(question), answer=_message_out(answer))
