"""POST /plans and GET /plans/current, on the in-memory database with the mock coach."""

import datetime as dt
import uuid

import pytest
from sqlalchemy import select

from app.coach import CoachUnavailable, MockCoach, get_coach
from app.coach.mock_responses import respond
from app.main import app
from app.models import Activity, AiFlag, Plan, PlannedWorkout
from app.routers import goals as goals_router
from tests.test_plan import OVER

PASSWORD = "correct horse battery"
THURSDAY = dt.date(2026, 12, 3)
NEXT_MONDAY = dt.date(2026, 12, 7)


@pytest.fixture
def coach(client):
    mock = MockCoach(responder=respond)
    app.dependency_overrides[get_coach] = lambda: mock
    return mock


@pytest.fixture
def today(monkeypatch):
    """A settable fake today, patched through the goals module as the router reads it."""
    state = {"today": THURSDAY}
    monkeypatch.setattr(goals_router, "today_utc", lambda: state["today"])
    return state


def _sign_up(client, email):
    res = client.post("/auth/register", json={"email": email, "password": PASSWORD})
    assert res.status_code == 201, res.text
    return res.json()["id"]


def _goal(client, **fields):
    body = {
        "sport": "run",
        "name": "City 10K",
        "days_per_week": 4,
        "available_days": ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
        "is_main": True,
    }
    body.update(fields)
    res = client.post("/goals", json=body)
    assert res.status_code == 201, res.text
    return res.json()


@pytest.fixture
def athlete(client, coach, today):
    user_id = _sign_up(client, "sam@example.com")
    _goal(client)
    return user_id


def _add_activity(db, user_id, day, load, minutes=60):
    db.add(
        Activity(
            user_id=user_id,
            sport="run",
            name="Run",
            started_at=dt.datetime.combine(day, dt.time(8), dt.UTC),
            elapsed_s=minutes * 60,
            moving_s=minutes * 60,
            distance_m=10_000,
            training_load=load,
            source_format="gpx",
            source_filename="run.gpx",
            file_sha256=uuid.uuid4().hex,
        )
    )
    db.commit()


def test_no_goal_is_409_and_not_counted(client, coach, today):
    _sign_up(client, "sam@example.com")
    res = client.post("/plans")
    assert res.status_code == 409 and res.json()["code"] == "no_goal"
    assert coach.requests == []
    _goal(client)
    for _ in range(10):
        assert client.post("/plans").status_code == 201


def test_post(client, db, athlete, coach):
    res = client.post("/plans")
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["week_start"] == NEXT_MONDAY.isoformat()
    assert (body["source"], body["fallback_reason"]) == ("coach", None)
    dates = [w["date"] for w in body["workouts"]]
    assert dates == [(NEXT_MONDAY + dt.timedelta(days=i)).isoformat() for i in range(7)]
    assert all("duration_min" in w for w in body["workouts"])
    assert body["planned_load"] == round(sum(w["planned_load"] for w in body["workouts"]), 1)
    assert body["planned_load"] <= body["load_cap"]
    assert len(body["checks"]) == 9 and all(c["passed"] for c in body["checks"])
    stored = db.scalar(select(Plan))
    assert stored.checks == body["checks"]
    assert len(db.scalars(select(PlannedWorkout)).all()) == 7
    assert db.scalars(select(AiFlag)).all() == []


def test_on_a_monday_the_plan_is_for_the_following_week(client, athlete, today):
    today["today"] = NEXT_MONDAY
    assert client.post("/plans").json()["week_start"] == "2026-12-14"


def test_get_current(client, db, athlete, today):
    assert client.get("/plans/current").json()["code"] == "no_plan"
    next_week = client.post("/plans").json()
    assert client.get("/plans/current").json()["id"] == next_week["id"]
    newer = client.post("/plans").json()
    assert client.get("/plans/current").json()["id"] == newer["id"]

    today["today"] = NEXT_MONDAY + dt.timedelta(days=2)  # into the planned week
    week_after = client.post("/plans").json()
    assert week_after["week_start"] == "2026-12-14"
    assert client.get("/plans/current").json()["id"] == newer["id"]  # the week we're in
    got = client.get("/plans/current", params={"week_start": "2026-12-14"}).json()
    assert got["id"] == week_after["id"]
    assert got["fallback_reason"] is None

    bad = client.get("/plans/current", params={"week_start": "2026-12-15"})
    assert bad.status_code == 422 and bad.json()["code"] == "bad_week_start"

    today["today"] = dt.date(2026, 12, 28)  # only past weeks are left
    assert client.get("/plans/current").status_code == 404


def test_another_athletes_plans_and_loads(client, db, coach, today):
    other = _sign_up(client, "other@example.com")
    _goal(client)
    for k in range(1, 6):
        _add_activity(db, other, NEXT_MONDAY - dt.timedelta(weeks=k), load=900)
    theirs = client.post("/plans").json()
    client.cookies.clear()
    _sign_up(client, "me@example.com")
    _goal(client, days_per_week=3)
    assert client.get("/plans/current").status_code == 404
    mine = client.post("/plans").json()
    assert mine["load_cap"] == 180  # starting week: their loads don't count
    assert mine["id"] != theirs["id"]
    assert client.get("/plans/current").json()["id"] == mine["id"]


def test_fallback_after_failed_checks_opens_a_flag(client, db, athlete, coach):
    coach._steps = iter([OVER, OVER])
    body = client.post("/plans").json()
    assert (body["source"], body["fallback_reason"]) == ("fallback", "checks_failed")
    assert body["planned_load"] <= body["load_cap"]
    flags = db.scalars(select(AiFlag)).all()
    assert [(f.source, f.reason, f.plan_id) for f in flags] == [
        ("guardrail", "plan_fallback", body["id"])
    ]


def test_coach_off_gives_a_rules_plan_without_a_flag(client, db, athlete, coach):
    coach._steps = iter([CoachUnavailable("down")])
    res = client.post("/plans")
    assert res.status_code == 201
    assert (res.json()["source"], res.json()["fallback_reason"]) == ("fallback", "coach_offline")
    assert db.scalars(select(AiFlag)).all() == []


def test_bad_then_unavailable_opens_a_flag(client, db, athlete, coach):
    coach._steps = iter([OVER, CoachUnavailable("down")])
    body = client.post("/plans").json()
    assert body["fallback_reason"] == "coach_offline"
    assert len(db.scalars(select(AiFlag)).all()) == 1


def test_rate_limit(client, athlete, coach):
    codes = [client.post("/plans").status_code for _ in range(11)]
    assert codes == [201] * 10 + [429]
    calls = len(coach.requests)
    res = client.post("/plans")
    assert res.json()["code"] == "rate_limited" and "Retry-After" in res.headers
    assert len(coach.requests) == calls


def test_cap_uses_history_up_to_today(client, db, athlete):
    user_id = athlete
    for k in range(1, 6):
        _add_activity(db, user_id, NEXT_MONDAY - dt.timedelta(weeks=k), load=200)
    _add_activity(db, user_id, THURSDAY + dt.timedelta(days=1), load=5000)  # after "today"
    body = client.post("/plans").json()
    # 4 full weeks before next Monday: 200, 200, 200 and this week's 200 (Monday Nov 30).
    assert body["load_cap"] == 220.0


def test_sample_athlete_cap_matches_the_training_log(client, athlete, today):
    res = client.post("/activities/import-sample", json={"athlete": "b"})
    assert res.status_code == 200, res.text
    today["today"] = dt.date(2026, 11, 29)
    log = client.get("/training-log", params={"end": "2026-11-29"}).json()
    body = client.post("/plans").json()
    assert body["week_start"] == log["next_week"]["week_start"]
    assert body["load_cap"] == max(log["next_week"]["cap"], 25)
    assert body["source"] == "coach"


def test_longest_recent_session_sets_the_session_limit(client, db, athlete):
    _add_activity(db, athlete, THURSDAY - dt.timedelta(days=1), load=50, minutes=100)
    _add_activity(db, athlete, THURSDAY - dt.timedelta(days=40), load=50, minutes=200)  # too old
    checks = {c["name"]: c["detail"] for c in client.post("/plans").json()["checks"]}
    assert checks["max_session"].endswith("at most 150")
