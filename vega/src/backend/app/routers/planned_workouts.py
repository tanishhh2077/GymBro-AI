"""PATCH /planned-workouts/{id}: the athlete changes one workout of a weekly plan.

Done, Skip and Undo record what happened and are never refused. A move (a swap with the
workout on the other day) or a new duration or intensity re-runs every safety check with
the plan's own limits; a change that breaks a check that passed before is refused with
409 ``check_failed`` and its ``warnings``, unless the athlete confirms it. Every query is
filtered by the signed-in athlete's id. See docs/plans/planned-workout-edits.md.
"""

import dataclasses
import datetime as dt
from typing import Annotated, Literal

from fastapi import APIRouter, Path, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import select

from app.auth import CurrentUser, DbSession
from app.coach.plan_checks import PlanCheck, PlanLimits, Workout, check_plan, total_load
from app.models import Goal, Plan, PlannedWorkout, WorkoutStatus
from app.routers.plans import PlanOut, _error, _out, _workouts, limits_for

router = APIRouter(tags=["plans"])

CHECK_FAILED_MESSAGE = "This change breaks a safety check."


class WorkoutChange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["planned", "done", "skipped"] | None = None
    date: dt.date | None = None
    duration_min: int | None = Field(default=None, ge=1, le=300)
    intensity: Literal["easy", "moderate", "hard"] | None = None
    confirm: bool = False

    @model_validator(mode="after")
    def _something_to_change(self) -> "WorkoutChange":
        if (self.status, self.date, self.duration_min, self.intensity) == (None,) * 4:
            raise ValueError("Give a status, a date, a duration or an intensity.")
        return self

    @property
    def changes_the_plan(self) -> bool:
        return self.date is not None or self.duration_min is not None or self.intensity is not None


def _as_check(row: PlannedWorkout, **changes: object) -> Workout:
    workout = Workout(
        date=row.date,
        sport=row.sport,
        intensity=row.intensity,
        title=row.title,
        duration_min=row.duration_min,
        details=row.details or "",
        reason=row.reason or "",
    )
    return dataclasses.replace(workout, **changes) if changes else workout


def _plan_goal(db: DbSession, user_id: int, plan: Plan) -> Goal | None:
    """The plan's goal; if it was deleted, the athlete's main goal; else None."""
    if plan.goal_id is not None:
        goal = db.scalar(select(Goal).where(Goal.id == plan.goal_id, Goal.user_id == user_id))
        if goal is not None:
            return goal
    return db.scalar(select(Goal).where(Goal.user_id == user_id, Goal.is_main.is_(True)))


def _limits(db: DbSession, user_id: int, plan: Plan, goal: Goal) -> PlanLimits:
    """The limits ``POST /plans`` used: the data as of the plan's day, and its stored cap."""
    created = plan.created_at
    made_on = (created.astimezone(dt.UTC) if created.tzinfo else created).date()
    limits = limits_for(db, user_id, goal, made_on, plan.week_start)
    return dataclasses.replace(limits, cap=plan.load_cap)


def _moved_from(row: PlannedWorkout, new_date: dt.date) -> dt.date | None:
    """The day the workout was first planned on, or None when it is back there."""
    original = row.moved_from or row.date
    return None if original == new_date else original


@router.patch("/planned-workouts/{workout_id}", response_model=PlanOut)
def change_workout(
    workout_id: Annotated[int, Path(ge=1)],
    body: WorkoutChange,
    user: CurrentUser,
    db: DbSession,
) -> PlanOut | JSONResponse:
    """Change one of the athlete's planned workouts and return the whole plan.

    422 for a status, duration or intensity on a rest day, or a day outside the plan's
    week; 409 ``no_goal`` for a move or edit with no goal to check against; 409
    ``check_failed`` with ``warnings`` when the change breaks a check and ``confirm`` is
    not true. Another athlete's workout is 404.
    """
    found = db.execute(
        select(PlannedWorkout, Plan)
        .join(Plan, Plan.id == PlannedWorkout.plan_id)
        .where(PlannedWorkout.id == workout_id, Plan.user_id == user.id)
    ).first()
    if found is None:
        return _error(status.HTTP_404_NOT_FOUND, "Workout not found", "not_found")
    row, plan = found
    rest = row.intensity == "rest"

    if rest and (body.status is not None or body.duration_min is not None or body.intensity):
        return _error(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "A rest day can't be marked or edited; move a workout onto it instead.",
            "rest_day",
        )
    week = [plan.week_start + dt.timedelta(days=i) for i in range(7)]
    if body.date is not None and body.date not in week:
        return _error(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "A workout can only move to another day of the same week.",
            "outside_week",
        )

    if body.changes_the_plan:
        goal = _plan_goal(db, user.id, plan)
        if goal is None:
            return _error(status.HTTP_409_CONFLICT, "Add a goal first.", "no_goal")
        rows = _workouts(db, plan.id)
        other = (
            next((r for r in rows if r.date == body.date and r.id != row.id), None)
            if body.date is not None and body.date != row.date
            else None
        )
        edits: dict[str, object] = {}
        if body.duration_min is not None:
            edits["duration_min"] = body.duration_min
        if body.intensity is not None:
            edits["intensity"] = body.intensity
        if other is not None:
            edits["date"] = other.date

        def changed(r: PlannedWorkout) -> Workout:
            if r.id == row.id:
                return _as_check(r, **edits)
            if other is not None and r.id == other.id:
                return _as_check(r, date=row.date)  # the swap
            return _as_check(r)

        before = [_as_check(r) for r in rows]
        after = [changed(r) for r in rows]
        limits = _limits(db, user.id, plan, goal)
        checks_before = {c.name: c.passed for c in check_plan(before, limits)}
        checks_after = check_plan(after, limits)
        warnings: list[PlanCheck] = [
            c for c in checks_after if not c.passed and checks_before.get(c.name, True)
        ]
        if warnings and not body.confirm:
            return JSONResponse(
                status_code=status.HTTP_409_CONFLICT,
                content={
                    "detail": CHECK_FAILED_MESSAGE,
                    "code": "check_failed",
                    "warnings": [c.as_dict() for c in warnings],
                },
            )

        new = changed(row)
        if other is not None:
            old_day, new_day = row.date, other.date
            other.moved_from = _moved_from(other, old_day)
            row.moved_from = _moved_from(row, new_day)
            other.date, row.date = old_day, new_day
        row.duration_min = new.duration_min
        row.intensity = new.intensity
        row.planned_load = new.planned_load
        plan.planned_load = total_load(after)
        plan.checks = [c.as_dict() for c in checks_after]

    if body.status is not None:
        row.status = WorkoutStatus(body.status)

    db.commit()
    db.refresh(plan)
    return _out(db, plan)
