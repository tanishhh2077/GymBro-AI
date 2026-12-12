"""Goals and events (mock-up 01): the races or events an athlete trains for.

At most one of an athlete's goals is the main goal, and the weekly plan builds
toward it. A new goal becomes the main goal when the athlete has no main goal (so
the first goal always does), or when it is added with ``is_main: true``.

Checks that need the stored goal or today's date (an event date in the past, fewer
weekdays than training days) run in the endpoints, and answer 422 in the same shape
as Pydantic's own validation errors, so the frontend reads every 422 the same way.
"""

from datetime import UTC, date, datetime
from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, status
from fastapi.exceptions import RequestValidationError
from pydantic import AfterValidator, BaseModel, ConfigDict
from pydantic_core import PydanticCustomError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import CurrentUser, DbSession
from app.models import Goal, GoalSport, Weekday
from app.text import range_rule, text_rule

router = APIRouter(prefix="/goals", tags=["goals"])

_WEEKDAY_ORDER = [day.value for day in Weekday]  # "mon" .. "sun"


def today_utc() -> date:
    """Today's date in UTC. An event on this date counts as upcoming, not past."""
    return datetime.now(UTC).date()


def _weekdays_rule(days: list[str]) -> list[str]:
    """At least one weekday, each once, returned in weekday order (Monday first)."""
    if not days:
        raise PydanticCustomError("weekdays", "Choose at least one weekday")
    if len(set(days)) != len(days):
        raise PydanticCustomError("weekdays", "Choose each weekday once")
    return sorted(days, key=_WEEKDAY_ORDER.index)


GoalName = Annotated[
    str, text_rule("Enter a name of 1 to 120 characters", max_length=120, required=True)
]
Target = Annotated[
    str, text_rule("The target can be at most 120 characters", max_length=120, required=False)
]
# Untrusted: the coach's prompt marks the notes as data, never as instructions.
Notes = Annotated[
    str,
    text_rule(
        "Notes can be at most 1,000 characters", max_length=1000, required=False, multiline=True
    ),
]
DaysPerWeek = Annotated[int, range_rule("Choose 1 to 7 days a week", 1, 7)]
AvailableDays = Annotated[list[Weekday], AfterValidator(_weekdays_rule)]


class GoalCreate(BaseModel):
    # Enum fields hold their plain string value ("run", "mon") after validation.
    model_config = ConfigDict(use_enum_values=True)

    sport: GoalSport
    name: GoalName
    event_date: date | None = None  # today or later
    target: Target | None = None
    days_per_week: DaysPerWeek
    available_days: AvailableDays  # at least days_per_week of them
    notes: Notes | None = None
    is_main: bool = False  # true makes the new goal the main goal


class GoalUpdate(BaseModel):
    """A partial edit: only the fields sent change.

    Sending null clears event_date, target or notes. The other fields cannot be
    cleared: their default None only marks "not sent", and a null that is sent fails
    validation because their types do not allow None.
    """

    model_config = ConfigDict(use_enum_values=True)

    sport: GoalSport = None
    name: GoalName = None
    event_date: date | None = None
    target: Target | None = None
    days_per_week: DaysPerWeek = None
    available_days: AvailableDays = None
    notes: Notes | None = None
    is_main: bool = None  # true makes this goal the main goal


class GoalOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    sport: str
    name: str
    event_date: date | None
    target: str | None
    days_per_week: int
    available_days: list[str] | None  # None only on goals saved before migration 0004
    notes: str | None
    is_main: bool
    created_at: datetime


@router.get("", response_model=list[GoalOut])
def list_goals(user: CurrentUser, db: DbSession) -> list[Goal]:
    """The signed-in athlete's goals: the main goal first, then by event date (soonest
    first, goals without a date last), then in the order they were added."""
    return list(
        db.scalars(
            select(Goal)
            .where(Goal.user_id == user.id)
            .order_by(Goal.is_main.desc(), Goal.event_date.is_(None), Goal.event_date, Goal.id)
        )
    )


@router.post("", status_code=status.HTTP_201_CREATED, response_model=GoalOut)
def add_goal(body: GoalCreate, user: CurrentUser, db: DbSession) -> Goal:
    """Add a goal. It becomes the main goal if the athlete has none, or if is_main is true."""
    if body.event_date is not None:
        _refuse_past_date(body.event_date)
    _refuse_too_few_weekdays(body.days_per_week, body.available_days)
    goal = Goal(
        user_id=user.id,
        sport=body.sport,
        name=body.name,
        event_date=body.event_date,
        target=body.target,
        days_per_week=body.days_per_week,
        available_days=body.available_days,
        notes=body.notes,
    )
    db.add(goal)
    if body.is_main or _main_goal(db, user.id) is None:
        _make_main(db, user.id, goal)
    db.commit()
    db.refresh(goal)
    return goal


@router.patch("/{goal_id}", response_model=GoalOut)
def edit_goal(goal_id: int, body: GoalUpdate, user: CurrentUser, db: DbSession) -> Goal:
    """Change some fields of one of the athlete's goals, or make it the main goal.

    The event date is checked only when it changes, so a goal whose event has
    passed can still be renamed. is_main false is refused on the main goal (the
    athlete makes another goal main instead) and changes nothing on another goal.
    """
    goal = _own_goal(db, user.id, goal_id)
    changes: dict[str, Any] = body.model_dump(exclude_unset=True)
    make_main = changes.pop("is_main", None)

    new_date = changes.get("event_date")
    if new_date is not None and new_date != goal.event_date:
        _refuse_past_date(new_date)
    if "days_per_week" in changes or "available_days" in changes:
        _refuse_too_few_weekdays(
            changes.get("days_per_week", goal.days_per_week),
            changes.get("available_days", goal.available_days),
        )
    if make_main is False and goal.is_main:
        raise _invalid("is_main", "Make another goal the main goal instead", False)

    for field, value in changes.items():
        setattr(goal, field, value)
    if make_main and not goal.is_main:
        _make_main(db, user.id, goal)
    db.commit()
    db.refresh(goal)
    return goal


@router.delete("/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_goal(goal_id: int, user: CurrentUser, db: DbSession) -> None:
    """Delete one of the athlete's goals. Plans made for it stay, without the goal.

    If it was the main goal, another goal becomes main: the one with the nearest
    event date from today on; if no goal has an upcoming date, the most recently
    added goal without a date; otherwise none. A goal whose event has passed is
    never made main.
    """
    goal = _own_goal(db, user.id, goal_id)
    was_main = goal.is_main
    db.delete(goal)
    db.flush()
    if was_main:
        successor = _next_main_goal(db, user.id)
        if successor is not None:
            successor.is_main = True
    db.commit()


def _own_goal(db: Session, user_id: int, goal_id: int) -> Goal:
    """The athlete's goal with this id. Another athlete's goal answers 404, not 403,
    so the response does not reveal that the goal exists."""
    goal = db.scalar(select(Goal).where(Goal.id == goal_id, Goal.user_id == user_id))
    if goal is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Goal not found")
    return goal


def _main_goal(db: Session, user_id: int) -> Goal | None:
    return db.scalar(select(Goal).where(Goal.user_id == user_id, Goal.is_main))


def _make_main(db: Session, user_id: int, goal: Goal) -> None:
    """Make ``goal`` the athlete's main goal, and the previous main goal an ordinary one.

    A partial unique index allows one main goal per athlete, and the database checks
    it after every UPDATE statement. Within one flush SQLAlchemy may write the two
    changes in either order, so the previous main goal is unset and flushed first.
    The caller commits both changes together.
    """
    previous = _main_goal(db, user_id)
    if previous is not None and previous is not goal:
        previous.is_main = False
        db.flush()
    goal.is_main = True


def _next_main_goal(db: Session, user_id: int) -> Goal | None:
    upcoming = db.scalar(
        select(Goal)
        .where(Goal.user_id == user_id, Goal.event_date >= today_utc())
        .order_by(Goal.event_date, Goal.id)
        .limit(1)
    )
    if upcoming is not None:
        return upcoming
    return db.scalar(
        select(Goal)
        .where(Goal.user_id == user_id, Goal.event_date.is_(None))
        .order_by(Goal.id.desc())
        .limit(1)
    )


def _refuse_past_date(event_date: date) -> None:
    if event_date < today_utc():
        raise _invalid("event_date", "The event date is in the past", event_date)


def _refuse_too_few_weekdays(days_per_week: int, available_days: list[str] | None) -> None:
    # available_days is None only on a goal saved before migration 0004.
    if available_days is not None and len(available_days) < days_per_week:
        raise _invalid(
            "available_days", f"Choose at least {days_per_week} weekdays", available_days
        )


def _invalid(field: str, message: str, value: object) -> RequestValidationError:
    """A 422 for one request field, in the same shape as Pydantic's validation errors."""
    return RequestValidationError(
        [{"type": "value_error", "loc": ("body", field), "msg": message, "input": value}]
    )
