"""The weekly plan (mock-up 05): POST makes next Monday-to-Sunday's plan, GET shows it.

POST always answers with a saved plan that passed every safety check: the model's, or
the rule-based one when the coach is off, refuses or failed the checks twice
(``fallback_reason`` says which). Every query is filtered by the signed-in athlete's
id. See docs/plans/weekly-plan.md.
"""

import datetime as dt
import logging
import math
from typing import Any

from fastapi import APIRouter, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import select

from app import importer, rate_limit
from app.auth import CurrentUser, DbSession
from app.coach.client import Coach
from app.coach.plan import build_plan_facts, generate_plan
from app.coach.plan_checks import (
    GoalInput,
    PlanLimits,
    loads_up_to,
    next_monday,
    plan_limits,
    session_minutes,
    total_load,
)
from app.flags import open_flag
from app.models import (
    Activity,
    FlagSource,
    Goal,
    Plan,
    PlannedWorkout,
    WorkoutStatus,
)
from app.plans_query import find_current_plan
from app.routers import goals as goals_router
from app.training_log import build_training_log

log = logging.getLogger(__name__)

router = APIRouter(tags=["plans"])

RATE_LIMITED_MESSAGE = "You've asked for a lot of plans. Try again in an hour."
FALLBACK_FLAG_REASON = "plan_fallback"
RECENT_SESSION_DAYS = 28


class PlannedWorkoutOut(BaseModel):
    id: int
    date: dt.date
    sport: str | None
    intensity: str
    title: str
    details: str | None
    reason: str | None
    duration_min: int
    planned_load: float
    status: str
    moved_from: dt.date | None
    completed_activity_id: int | None


class PlanOut(BaseModel):
    id: int
    week_start: dt.date
    source: str
    fallback_reason: str | None  # only in the POST answer; not stored
    summary: str | None
    planned_load: float
    load_cap: float
    checks: list[dict[str, Any]] | None
    workouts: list[PlannedWorkoutOut]
    created_at: dt.datetime


def _error(code: int, detail: str, error_code: str, **headers: str) -> JSONResponse:
    return JSONResponse(
        status_code=code, content={"detail": detail, "code": error_code}, headers=headers or None
    )


def _workouts(db: DbSession, plan_id: int) -> list[PlannedWorkout]:
    return list(
        db.scalars(
            select(PlannedWorkout)
            .where(PlannedWorkout.plan_id == plan_id)
            .order_by(PlannedWorkout.date, PlannedWorkout.id)
        )
    )


def _out(db: DbSession, plan: Plan, fallback_reason: str | None = None) -> PlanOut:
    return PlanOut(
        id=plan.id,
        week_start=plan.week_start,
        source=plan.source,
        fallback_reason=fallback_reason,
        summary=plan.summary,
        planned_load=plan.planned_load,
        load_cap=plan.load_cap,
        checks=plan.checks,
        workouts=[
            PlannedWorkoutOut.model_validate(w, from_attributes=True)
            for w in _workouts(db, plan.id)
        ],
        created_at=plan.created_at,
    )


def limits_for(
    db: DbSession, user_id: int, goal: Goal, today: dt.date, week_start: dt.date
) -> PlanLimits:
    """The limits of the plan week starting on ``week_start``, from the athlete's data as of
    ``today``: their loads up to that day and their sessions of the 28 days before it.
    ``PATCH /planned-workouts`` rebuilds a plan's limits with this too."""
    daily_loads = loads_up_to(importer.daily_loads(db, user_id), today)
    since = dt.datetime.combine(
        today - dt.timedelta(days=RECENT_SESSION_DAYS - 1), dt.time(), dt.UTC
    )
    until = dt.datetime.combine(today + dt.timedelta(days=1), dt.time(), dt.UTC)
    recent = db.execute(
        select(Activity.moving_s, Activity.elapsed_s).where(
            Activity.user_id == user_id,
            Activity.started_at >= since,
            Activity.started_at < until,
        )
    ).all()
    return plan_limits(
        GoalInput(
            sport=goal.sport,
            days_per_week=goal.days_per_week,
            available_days=goal.available_days,
            event_date=goal.event_date,
        ),
        daily_loads,
        [session_minutes(moving, elapsed) for moving, elapsed in recent],
        week_start,
    )


@router.post("/plans", status_code=status.HTTP_201_CREATED, response_model=PlanOut)
def create_plan(user: CurrentUser, db: DbSession, coach: Coach) -> PlanOut | JSONResponse:
    """Make and save next week's plan for the main goal.

    201 with the plan (``source`` coach or fallback); 409 ``no_goal`` without a main
    goal; 429 ``rate_limited`` after 10 attempts in an hour. Never 503: a coach failure
    gives the rule-based plan.
    """
    goal = db.scalar(select(Goal).where(Goal.user_id == user.id, Goal.is_main.is_(True)))
    if goal is None:
        return _error(status.HTTP_409_CONFLICT, "Add a goal first.", "no_goal")
    wait_s = rate_limit.start_plan(user.id)
    if wait_s > 0:
        return _error(
            status.HTTP_429_TOO_MANY_REQUESTS,
            RATE_LIMITED_MESSAGE,
            "rate_limited",
            **{"Retry-After": str(max(1, math.ceil(wait_s)))},
        )

    today = goals_router.today_utc()
    week_start = next_monday(today)
    limits = limits_for(db, user.id, goal, today, week_start)

    training_log = build_training_log(db, user, end=today)
    this_week = db.scalar(
        select(Plan)
        .where(Plan.user_id == user.id, Plan.week_start == week_start - dt.timedelta(days=7))
        .order_by(Plan.created_at.desc(), Plan.id.desc())
        .limit(1)
    )
    facts = build_plan_facts(
        limits,
        training_log.weeks,
        _workouts(db, this_week.id) if this_week is not None else [],
        training_log.flags,
        {"name": goal.name, "target": goal.target, "notes": goal.notes},
    )

    result = generate_plan(coach, facts, limits)

    plan = Plan(
        user_id=user.id,
        goal_id=goal.id,
        week_start=week_start,
        planned_load=total_load(result.workouts),
        load_cap=limits.cap,
        source=result.source,
        summary=result.summary,
        checks=[c.as_dict() for c in result.checks],
    )
    db.add(plan)
    db.flush()
    for w in result.workouts:
        db.add(
            PlannedWorkout(
                plan_id=plan.id,
                date=w.date,
                sport=w.sport,
                intensity=w.intensity,
                title=w.title,
                details=w.details,
                reason=w.reason,
                duration_min=w.duration_min,
                planned_load=w.planned_load,
                status=WorkoutStatus.PLANNED,
            )
        )
    if result.source == "fallback" and result.model_failed_checks:
        open_flag(
            db, user.id, plan_id=plan.id, source=FlagSource.GUARDRAIL, reason=FALLBACK_FLAG_REASON
        )
    db.commit()
    db.refresh(plan)
    return _out(db, plan, result.fallback_reason)


@router.get("/plans/current", response_model=PlanOut)
def current_plan(
    user: CurrentUser, db: DbSession, week_start: dt.date | None = None
) -> PlanOut | JSONResponse:
    """The plan for ``week_start`` (a Monday), or for the earliest week from this Monday
    on; the newest plan of that week. 404 ``no_plan`` when there is none."""
    if week_start is not None:
        if week_start.weekday() != 0:
            return _error(
                status.HTTP_422_UNPROCESSABLE_ENTITY,
                "week_start must be a Monday",
                "bad_week_start",
            )
        plan = db.scalar(
            select(Plan)
            .where(Plan.user_id == user.id, Plan.week_start == week_start)
            .order_by(Plan.created_at.desc(), Plan.id.desc())
            .limit(1)
        )
    else:
        plan = find_current_plan(db, user.id, goals_router.today_utc())
    if plan is None:
        return _error(status.HTTP_404_NOT_FOUND, "No plan yet", "no_plan")
    return _out(db, plan)
