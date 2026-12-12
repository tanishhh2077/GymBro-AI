"""What the database schema guarantees, checked on SQLite with foreign keys on.

Postgres enforces the same constraints; these tests need no running database.
"""

from datetime import UTC, date, datetime

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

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
    UserSession,
)

ALL_MODELS = [
    User,
    UserSession,
    Goal,
    Activity,
    ActivityStream,
    DailyMetric,
    Plan,
    PlannedWorkout,
    CoachMessage,
    AiFlag,
]


def _add_user(db: Session, email: str) -> User:
    user = User(email=email)
    db.add(user)
    db.flush()
    return user


def _add_activity(db: Session, user: User, file_sha256: str) -> Activity:
    activity = Activity(
        user_id=user.id,
        sport="run",
        name="Long run",
        started_at=datetime(2026, 11, 29, 8, 0, tzinfo=UTC),
        elapsed_s=5400,
        source_format="fit",
        source_filename="long_run_2026-11-29.fit",
        file_sha256=file_sha256,
    )
    db.add(activity)
    db.flush()
    return activity


def _add_athlete_with_one_of_everything(db: Session, email: str, file_sha256: str):
    """One row in every table, all owned by one athlete."""
    user = _add_user(db, email)
    goal = Goal(user_id=user.id, sport="run", name="Spring 10K", days_per_week=4, is_main=True)
    db.add(goal)
    activity = _add_activity(db, user, file_sha256)
    plan = Plan(
        user_id=user.id,
        goal_id=goal.id,
        week_start=date(2026, 11, 30),
        planned_load=360,
        load_cap=398,
        source="coach",
    )
    db.add(plan)
    db.flush()
    workout = PlannedWorkout(
        plan_id=plan.id,
        date=date(2026, 11, 29),
        sport="run",
        intensity="easy",
        title="Long run, 16 km",
        planned_load=115,
        completed_activity_id=activity.id,
    )
    db.add_all(
        [
            ActivityStream(activity_id=activity.id, samples={"t": [0, 1], "hr": [121, 122]}),
            DailyMetric(user_id=user.id, date=date(2026, 11, 29), resting_hr=52),
            UserSession(
                user_id=user.id,
                token_hash=file_sha256,
                expires_at=datetime(2026, 12, 20, tzinfo=UTC),
            ),
            CoachMessage(
                user_id=user.id,
                kind="insight",
                role="coach",
                content="Even pacing today.",
                activity_id=activity.id,
            ),
            workout,
        ]
    )
    db.flush()
    db.add(AiFlag(user_id=user.id, plan_id=plan.id, source="athlete", reason="not_right"))
    db.commit()
    return user, goal, activity, plan, workout


def _row_counts(db: Session) -> dict[str, int]:
    return {
        model.__tablename__: db.scalar(select(func.count()).select_from(model))
        for model in ALL_MODELS
    }


def test_deleting_an_athlete_deletes_all_their_data_and_no_one_elses(db):
    leaving, *_ = _add_athlete_with_one_of_everything(db, "leaving@example.com", "a" * 64)
    _add_athlete_with_one_of_everything(db, "staying@example.com", "b" * 64)

    db.delete(leaving)
    db.commit()

    assert _row_counts(db) == {
        "users": 1,
        "sessions": 1,
        "goals": 1,
        "activities": 1,
        "activity_streams": 1,
        "daily_metrics": 1,
        "plans": 1,
        "planned_workouts": 1,
        "coach_messages": 1,
        "ai_flags": 1,
    }


def test_an_athlete_cannot_import_the_same_file_twice(db):
    user = _add_user(db, "runner@example.com")
    _add_activity(db, user, "c" * 64)

    with pytest.raises(IntegrityError):
        _add_activity(db, user, "c" * 64)


def test_two_athletes_can_import_the_same_file(db):
    first = _add_user(db, "first@example.com")
    second = _add_user(db, "second@example.com")
    _add_activity(db, first, "d" * 64)
    _add_activity(db, second, "d" * 64)

    db.commit()

    assert db.scalar(select(func.count()).select_from(Activity)) == 2


def test_an_athlete_has_one_daily_metrics_row_per_day(db):
    user = _add_user(db, "sleeper@example.com")
    db.add(DailyMetric(user_id=user.id, date=date(2026, 12, 1), resting_hr=50))
    db.flush()

    db.add(DailyMetric(user_id=user.id, date=date(2026, 12, 1), resting_hr=54))
    with pytest.raises(IntegrityError):
        db.flush()


def test_an_activity_has_at_most_one_stream(db):
    user = _add_user(db, "streamer@example.com")
    activity = _add_activity(db, user, "e" * 64)
    db.add(ActivityStream(activity_id=activity.id, samples={"t": [0]}))
    db.flush()

    db.add(ActivityStream(activity_id=activity.id, samples={"t": [0]}))
    with pytest.raises(IntegrityError):
        db.flush()


def test_an_athlete_has_at_most_one_main_goal(db):
    user = _add_user(db, "racer@example.com")
    db.add_all(
        [
            Goal(user_id=user.id, sport="run", name="Spring 10K", days_per_week=4, is_main=True),
            Goal(user_id=user.id, sport="triathlon", name="Sprint tri", days_per_week=5),
            Goal(user_id=user.id, sport="swim", name="Open water 1 km", days_per_week=3),
        ]
    )
    db.flush()

    db.add(Goal(user_id=user.id, sport="ride", name="Century", days_per_week=4, is_main=True))
    with pytest.raises(IntegrityError):
        db.flush()


def test_each_athlete_can_have_their_own_main_goal(db):
    first = _add_user(db, "first@example.com")
    second = _add_user(db, "second@example.com")
    db.add_all(
        [
            Goal(user_id=first.id, sport="run", name="Spring 10K", days_per_week=4, is_main=True),
            Goal(user_id=second.id, sport="run", name="Fall half", days_per_week=5, is_main=True),
        ]
    )

    db.commit()

    assert db.scalar(select(func.count()).select_from(Goal).where(Goal.is_main)) == 2


def test_deleting_an_activity_deletes_its_stream_and_insight(db):
    _, _, activity, _, _ = _add_athlete_with_one_of_everything(db, "a@example.com", "f" * 64)

    db.delete(activity)
    db.commit()

    assert db.scalar(select(func.count()).select_from(ActivityStream)) == 0
    assert db.scalar(select(func.count()).select_from(CoachMessage)) == 0


def test_deleting_an_activity_keeps_the_planned_workout_it_completed(db):
    _, _, activity, _, workout = _add_athlete_with_one_of_everything(db, "a@example.com", "0" * 64)

    db.delete(activity)
    db.commit()

    assert db.get(PlannedWorkout, workout.id).completed_activity_id is None


def test_deleting_a_goal_keeps_the_plans_made_for_it(db):
    _, goal, _, plan, _ = _add_athlete_with_one_of_everything(db, "a@example.com", "1" * 64)

    db.delete(goal)
    db.commit()

    assert db.get(Plan, plan.id).goal_id is None


def _add_message(db: Session, user: User) -> CoachMessage:
    message = CoachMessage(user_id=user.id, kind="chat", role="coach", content="Easy day today.")
    db.add(message)
    db.flush()
    return message


def _add_plan(db: Session, user: User) -> Plan:
    plan = Plan(
        user_id=user.id,
        week_start=date(2026, 12, 7),
        planned_load=300,
        load_cap=330,
        source="coach",
    )
    db.add(plan)
    db.flush()
    return plan


def test_a_new_user_is_an_athlete(db):
    user = _add_user(db, "new@example.com")
    db.commit()
    db.refresh(user)

    assert user.role == "athlete"


def test_a_goal_keeps_the_weekdays_the_athlete_can_train(db):
    user = _add_user(db, "racer@example.com")
    goal = Goal(
        user_id=user.id,
        sport="run",
        name="Spring 10K",
        days_per_week=3,
        available_days=["mon", "wed", "sat"],
    )
    db.add(goal)
    db.commit()
    db.expire_all()

    assert db.get(Goal, goal.id).available_days == ["mon", "wed", "sat"]


def test_a_plan_keeps_the_result_of_each_check(db):
    user = _add_user(db, "planner@example.com")
    plan = _add_plan(db, user)
    plan.checks = [{"name": "load_cap", "passed": True, "detail": "300 of 330"}]
    db.commit()
    db.expire_all()

    assert db.get(Plan, plan.id).checks == [
        {"name": "load_cap", "passed": True, "detail": "300 of 330"}
    ]


def test_a_flag_is_open_until_an_admin_reviews_it(db):
    user = _add_user(db, "asker@example.com")
    flag = AiFlag(
        user_id=user.id, message_id=_add_message(db, user).id, source="athlete", reason="not_right"
    )
    db.add(flag)
    db.commit()
    db.refresh(flag)

    assert flag.status == "open"
    assert flag.reviewed_at is None


@pytest.mark.parametrize("target", ["neither", "both"])
def test_a_flag_points_to_exactly_one_message_or_plan(db, target):
    user = _add_user(db, "asker@example.com")
    message, plan = _add_message(db, user), _add_plan(db, user)
    ids = {"neither": {}, "both": {"message_id": message.id, "plan_id": plan.id}}[target]

    db.add(AiFlag(user_id=user.id, source="athlete", reason="not_right", **ids))
    with pytest.raises(IntegrityError):
        db.flush()


def test_a_flag_cannot_point_to_another_athletes_message(db):
    owner = _add_user(db, "owner@example.com")
    other = _add_user(db, "other@example.com")
    message = _add_message(db, owner)

    db.add(AiFlag(user_id=other.id, message_id=message.id, source="athlete", reason="not_right"))
    with pytest.raises(IntegrityError):
        db.flush()


def test_a_flag_cannot_point_to_another_athletes_plan(db):
    owner = _add_user(db, "owner@example.com")
    other = _add_user(db, "other@example.com")
    plan = _add_plan(db, owner)

    db.add(AiFlag(user_id=other.id, plan_id=plan.id, source="athlete", reason="not_right"))
    with pytest.raises(IntegrityError):
        db.flush()


def test_deleting_a_flagged_message_deletes_its_flag(db):
    user = _add_user(db, "asker@example.com")
    message = _add_message(db, user)
    db.add(AiFlag(user_id=user.id, message_id=message.id, source="guardrail", reason="symptom"))
    db.commit()

    db.delete(message)
    db.commit()

    assert db.scalar(select(func.count()).select_from(AiFlag)) == 0
