"""Accounts, coach messages and plans for the feedback and review-queue tests.

Nothing generates coach messages or plans yet (the coach module is on another
branch), so these helpers add them straight to the test database. All names and
texts are invented.
"""

from datetime import UTC, date, datetime

from sqlalchemy.orm import Session

from app.models import Activity, CoachMessage, Plan, PlannedWorkout

PASSWORD = "correct horse battery"
ADMIN_EMAIL = "admin@example.com"
ADMIN_PASSWORD = "admin password 1"


def sign_up(client, email: str, display_name: str | None = None) -> int:
    """Register an athlete through the API, which signs ``client`` in. Returns the user id."""
    res = client.post(
        "/auth/register",
        json={"email": email, "password": PASSWORD, "display_name": display_name},
    )
    assert res.status_code == 201, res.text
    return res.json()["id"]


def sign_in(client, email: str, password: str) -> None:
    res = client.post("/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text


def at(day: int, hour: int = 9, minute: int = 0) -> datetime:
    """A time in December 2026, so tests can order messages and flags explicitly."""
    return datetime(2026, 12, day, hour, minute, tzinfo=UTC)


def add_message(
    db: Session,
    user_id: int,
    content: str,
    *,
    kind: str = "chat",
    role: str = "coach",
    created_at: datetime | None = None,
    **fields,
) -> CoachMessage:
    """One coach_messages row: by default a coach's chat answer."""
    message = CoachMessage(
        user_id=user_id,
        kind=kind,
        role=role,
        content=content,
        created_at=created_at or at(1),
        **fields,
    )
    db.add(message)
    db.commit()
    return message


def add_activity(db: Session, user_id: int, name: str = "Sunday long run") -> Activity:
    activity = Activity(
        user_id=user_id,
        sport="run",
        name=name,
        started_at=at(1, 8),
        elapsed_s=5400,
        source_format="gpx",
        source_filename="long_run.gpx",
    )
    db.add(activity)
    db.commit()
    return activity


def add_plan(db: Session, user_id: int, summary: str = "Build toward the spring 10K") -> Plan:
    """A plan for the week of Mon 7 Dec 2026 with a rest day and an easy run."""
    plan = Plan(
        user_id=user_id,
        week_start=date(2026, 12, 7),
        planned_load=350,
        load_cap=398,
        source="coach",
        summary=summary,
        checks=[{"name": "load_cap", "passed": True, "detail": "350 of 398"}],
    )
    db.add(plan)
    db.flush()
    db.add_all(
        [
            PlannedWorkout(
                plan_id=plan.id,
                date=date(2026, 12, 8),
                sport="run",
                intensity="easy",
                title="Easy run, 40 min",
                reason="Keeps the week under the cap",
                planned_load=32,
            ),
            PlannedWorkout(
                plan_id=plan.id,
                date=date(2026, 12, 7),
                intensity="rest",
                title="Rest",
                planned_load=0,
            ),
        ]
    )
    db.commit()
    return plan
