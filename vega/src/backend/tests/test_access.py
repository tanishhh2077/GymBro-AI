"""Access control: who may call each endpoint, and whose rows the endpoint reaches.

The spec's acceptance criterion for accounts and roles says that athlete A gets 404
on athlete B's goals, activities, plans, insights and messages. This file starts with
the goals and account (/me) endpoints; each new resource adds its rows to the lists
below. tests/test_activities.py covers the activity endpoints.
"""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.main import app
from app.models import Goal, User, UserSession

A_PASSWORD = "athlete a password"
B_PASSWORD = "athlete b password"
NEXT_MONTH = (datetime.now(UTC).date() + timedelta(days=30)).isoformat()
GOAL = {
    "sport": "run",
    "name": "Spring 10K",
    "event_date": NEXT_MONTH,
    "days_per_week": 3,
    "available_days": ["mon", "wed", "sat"],
}

# Every endpoint added for goals and the account: (method, path, JSON body).
ENDPOINTS = [
    ("GET", "/goals", None),
    ("POST", "/goals", GOAL),
    ("PATCH", "/goals/{goal_id}", {"name": "Taken over"}),
    ("DELETE", "/goals/{goal_id}", None),
    ("PATCH", "/me", {"display_name": "Taken over"}),
    ("GET", "/me/export", None),
    ("DELETE", "/me", {"password": B_PASSWORD}),
]

# The endpoints that take the id of a row.
ROW_ENDPOINTS = [
    ("PATCH", "/goals/{goal_id}", {"name": "Taken over"}),
    ("PATCH", "/goals/{goal_id}", {"is_main": True}),
    ("DELETE", "/goals/{goal_id}", None),
]


def _sign_up(client, email, password):
    res = client.post(
        "/auth/register", json={"email": email, "password": password, "display_name": email}
    )
    assert res.status_code == 201, res.text
    return client


def _add_goal(client, **changes) -> dict:
    res = client.post("/goals", json={**GOAL, **changes})
    assert res.status_code == 201, res.text
    return res.json()


def _snapshot(db) -> dict:
    """What the endpoints could change: users with their profiles, goals, sessions."""
    db.expire_all()
    return {
        "users": db.execute(select(User.email, User.display_name).order_by(User.id)).all(),
        "goals": db.execute(select(Goal.id, Goal.name, Goal.is_main).order_by(Goal.id)).all(),
        "sessions": db.scalar(select(func.count()).select_from(UserSession)),
    }


@pytest.fixture
def athletes(client):
    """Athlete A on ``client`` with a goal; athlete B on a second client with a goal.

    Returns (a, b, b_goal)."""
    a = _sign_up(client, "a@example.com", A_PASSWORD)
    _add_goal(a, name="A's goal")
    b = _sign_up(TestClient(app), "b@example.com", B_PASSWORD)
    b_goal = _add_goal(b, name="B's goal")
    return a, b, b_goal


@pytest.mark.parametrize(("method", "path", "body"), ENDPOINTS)
def test_every_endpoint_needs_a_session(athletes, db, method, path, body):
    _, _, b_goal = athletes
    stranger = TestClient(app)  # no session cookie
    before = _snapshot(db)

    res = stranger.request(method, path.format(goal_id=b_goal["id"]), json=body)

    assert res.status_code == 401
    assert res.json() == {"detail": "Not signed in"}
    assert _snapshot(db) == before


@pytest.mark.parametrize(("method", "path", "body"), ROW_ENDPOINTS)
def test_another_athletes_row_answers_404_like_a_missing_row(athletes, db, method, path, body):
    a, _, b_goal = athletes
    before = _snapshot(db)

    theirs = a.request(method, path.format(goal_id=b_goal["id"]), json=body)
    missing = a.request(method, path.format(goal_id=b_goal["id"] + 1000), json=body)

    assert theirs.status_code == 404
    # The same answer as for an id that does not exist, so ids cannot be probed.
    assert (theirs.status_code, theirs.json()) == (missing.status_code, missing.json())
    assert _snapshot(db) == before


@pytest.mark.parametrize("path", ["/goals", "/me/export"])
def test_lists_and_exports_show_only_the_athletes_own_rows(athletes, path):
    a, b, _ = athletes

    a_sees = a.get(path).text
    b_sees = b.get(path).text

    assert "A's goal" in a_sees
    assert "B's goal" not in a_sees
    assert "b@example.com" not in a_sees
    assert "B's goal" in b_sees
    assert "A's goal" not in b_sees


def test_editing_the_profile_changes_only_the_signed_in_athlete(athletes, db):
    a, b, _ = athletes

    a.patch("/me", json={"display_name": "New name"})

    assert b.get("/auth/me").json()["display_name"] == "b@example.com"


def test_deleting_an_account_checks_the_signed_in_athletes_password(athletes, db):
    a, b, _ = athletes
    before = _snapshot(db)

    # Athlete A sends athlete B's password: refused, and both accounts remain.
    res = a.request("DELETE", "/me", json={"password": B_PASSWORD})

    assert res.status_code == 403
    assert _snapshot(db) == before
    assert a.get("/auth/me").status_code == 200
    assert b.get("/auth/me").status_code == 200
