"""The signed-in athlete's own account: profile, data export and account deletion."""

import json
from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.main import app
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

PASSWORD = "correct horse battery"
COOKIE = "vega_session"
THIS_YEAR = datetime.now(UTC).year
NEXT_MONTH = (datetime.now(UTC).date() + timedelta(days=30)).isoformat()


def _sign_up(client, email="sam@example.com", **extra):
    res = client.post("/auth/register", json={"email": email, "password": PASSWORD, **extra})
    assert res.status_code == 201, res.text
    return client


@pytest.fixture
def athlete(client):
    """The test client, signed in as sam@example.com."""
    return _sign_up(client)


def _messages(res) -> list[str]:
    assert res.status_code == 422, res.text
    return [error["msg"] for error in res.json()["detail"]]


# --- the profile ---------------------------------------------------------------


def test_the_user_shown_after_sign_in_includes_the_profile_and_role(client):
    credentials = {"email": "sam@example.com", "password": PASSWORD}
    registered = client.post("/auth/register", json={**credentials, "display_name": "Sam Rivera"})
    me = client.get("/auth/me")
    signed_in = client.post("/auth/login", json=credentials)

    expected = {
        "email": "sam@example.com",
        "display_name": "Sam Rivera",
        "sex": None,
        "birth_year": None,
        "max_hr": None,
        "role": "athlete",
    }
    for res in [registered, me, signed_in]:
        assert res.status_code in (200, 201)
        assert {key: res.json()[key] for key in expected} == expected
        assert set(res.json()) == {"id", *expected}


def test_editing_the_profile_changes_only_the_fields_sent(athlete):
    athlete.patch("/me", json={"display_name": "Sam Rivera", "max_hr": 190})

    res = athlete.patch("/me", json={"sex": "female", "birth_year": 1991})

    assert res.status_code == 200
    profile = res.json()
    assert (profile["display_name"], profile["sex"], profile["birth_year"], profile["max_hr"]) == (
        "Sam Rivera",
        "female",
        1991,
        190,
    )
    assert athlete.get("/auth/me").json() == profile


def test_sending_null_clears_a_profile_field(athlete):
    athlete.patch(
        "/me", json={"display_name": "Sam", "sex": "male", "birth_year": 1990, "max_hr": 185}
    )

    res = athlete.patch(
        "/me", json={"display_name": None, "sex": None, "birth_year": None, "max_hr": None}
    )

    assert res.status_code == 200
    assert [res.json()[key] for key in ["display_name", "sex", "birth_year", "max_hr"]] == [
        None
    ] * 4


def test_the_profile_cannot_change_the_role_or_email(athlete):
    res = athlete.patch("/me", json={"role": "admin", "email": "admin@example.com", "max_hr": 190})

    assert res.status_code == 200
    assert (res.json()["role"], res.json()["email"]) == ("athlete", "sam@example.com")


def test_registering_with_a_role_still_makes_an_athlete(client, db):
    _sign_up(client, role="admin")

    assert client.get("/auth/me").json()["role"] == "athlete"
    assert db.scalar(select(User.role)) == "athlete"


@pytest.mark.parametrize(
    ("changes", "message"),
    [
        ({"display_name": ""}, "Enter a display name of 1 to 120 characters"),
        ({"display_name": "​\t"}, "Enter a display name of 1 to 120 characters"),
        ({"display_name": "x" * 121}, "Enter a display name of 1 to 120 characters"),
        ({"birth_year": 1899}, f"Enter a birth year from 1900 to {THIS_YEAR - 13}"),
        ({"birth_year": THIS_YEAR - 12}, f"Enter a birth year from 1900 to {THIS_YEAR - 13}"),
        ({"max_hr": 99}, "Enter a max heart rate from 100 to 230"),
        ({"max_hr": 231}, "Enter a max heart rate from 100 to 230"),
    ],
)
def test_an_invalid_profile_is_refused_with_a_short_message(athlete, changes, message):
    assert _messages(athlete.patch("/me", json=changes)) == [message]


@pytest.mark.parametrize("changes", [{"sex": "other"}, {"sex": "F"}, {"max_hr": "fast"}])
def test_a_profile_with_an_unknown_value_is_refused(athlete, changes):
    assert athlete.patch("/me", json=changes).status_code == 422


@pytest.mark.parametrize(
    "changes",
    [
        {"display_name": "x" * 120},
        {"display_name": "x" * 120 + "‍"},  # 120 characters once cleaned
        {"birth_year": 1900},
        {"birth_year": THIS_YEAR - 13},
        {"max_hr": 100},
        {"max_hr": 230},
        {"sex": "female"},
        {"sex": "male"},
    ],
)
def test_profile_values_at_the_limits_are_accepted(athlete, changes):
    assert athlete.patch("/me", json=changes).status_code == 200


def test_the_display_name_is_cleaned(athlete):
    res = athlete.patch("/me", json={"display_name": " ‮Sam​ Rivera\x00\n"})

    assert res.json()["display_name"] == "Sam Rivera"


def test_the_display_name_given_at_registration_is_cleaned(client):
    _sign_up(client, display_name="﻿Sam\nRivera\x07 ")

    assert client.get("/auth/me").json()["display_name"] == "Sam Rivera"


def test_registration_refuses_a_display_name_that_is_empty_once_cleaned(client):
    res = client.post(
        "/auth/register",
        json={"email": "sam@example.com", "password": PASSWORD, "display_name": "​"},
    )

    assert _messages(res) == ["Enter a display name of 1 to 120 characters"]


# --- data for the export and deletion tests ---------------------------------------------


def _add_one_of_everything(client: TestClient, db: Session, marker: str) -> int:
    """Give the signed-in athlete a row in every table, with ``marker`` in its text.

    Goals and the profile go through the API; the tables that have no endpoint yet
    (plans, coach messages, flags, daily metrics) are filled directly. Returns the
    athlete's user id.
    """
    client.patch("/me", json={"display_name": f"{marker} name", "max_hr": 190})
    res = client.post(
        "/goals",
        json={
            "sport": "run",
            "name": f"{marker} 10K",
            "event_date": NEXT_MONTH,
            "days_per_week": 3,
            "available_days": ["mon", "wed", "sat"],
            "notes": f"{marker} notes",
        },
    )
    assert res.status_code == 201, res.text
    user_id = client.get("/auth/me").json()["id"]

    activity = Activity(
        user_id=user_id,
        sport="run",
        name=f"{marker} long run",
        started_at=datetime(2026, 11, 29, 8, 0, tzinfo=UTC),
        elapsed_s=5400,
        distance_m=16000.0,
        training_load=115.0,
        metrics={"splits": [{"km": 1, "elapsed_s": 330}], "load_method": "heart_rate"},
        source_format="gpx",
        source_filename=f"{marker}.gpx",
        file_sha256=marker.lower().ljust(64, "0"),
    )
    db.add(activity)
    db.flush()
    plan = Plan(
        user_id=user_id,
        week_start=date(2026, 11, 30),
        planned_load=360,
        load_cap=398,
        source="coach",
        summary=f"{marker} plan summary",
        checks=[{"name": "load_cap", "passed": True, "detail": "360 of 398"}],
    )
    message = CoachMessage(
        user_id=user_id,
        kind="chat",
        role="coach",
        content=f"{marker} answer",
        data_used=[{"tool": "get_activities", "result": [activity.id]}],
    )
    db.add_all(
        [
            ActivityStream(
                activity_id=activity.id,
                samples={"t": [0, 1, 2], "hr": [121, 122, 124]},
                laps=[{"lap": 1, "name": f"{marker} lap"}],
            ),
            DailyMetric(user_id=user_id, date=date(2026, 11, 29), resting_hr=52, hrv_ms=61.5),
            plan,
            message,
        ]
    )
    db.flush()
    db.add_all(
        [
            PlannedWorkout(
                plan_id=plan.id,
                date=date(2026, 11, 30),
                sport="run",
                intensity="easy",
                title=f"{marker} easy run",
                planned_load=60,
                completed_activity_id=activity.id,
            ),
            AiFlag(
                user_id=user_id,
                message_id=message.id,
                source="athlete",
                reason="not_right",
                comment=f"{marker} comment",
            ),
        ]
    )
    db.commit()
    return user_id


def _rows_by_table(db: Session, user_id: int | None = None) -> dict[str, int]:
    """How many rows each table has, all of them or only those of one athlete."""

    def count(model, *joins_and_filters):
        query = select(func.count()).select_from(model)
        for item in joins_and_filters:
            query = query.join(item) if isinstance(item, type) else query.where(item)
        return db.scalar(query)

    if user_id is None:
        models = [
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
        return {model.__tablename__: count(model) for model in models}
    return {
        "users": count(User, User.id == user_id),
        "sessions": count(UserSession, UserSession.user_id == user_id),
        "goals": count(Goal, Goal.user_id == user_id),
        "activities": count(Activity, Activity.user_id == user_id),
        "activity_streams": count(ActivityStream, Activity, Activity.user_id == user_id),
        "daily_metrics": count(DailyMetric, DailyMetric.user_id == user_id),
        "plans": count(Plan, Plan.user_id == user_id),
        "planned_workouts": count(PlannedWorkout, Plan, Plan.user_id == user_id),
        "coach_messages": count(CoachMessage, CoachMessage.user_id == user_id),
        "ai_flags": count(AiFlag, AiFlag.user_id == user_id),
    }


@pytest.fixture
def two_athletes(client, db):
    """Sam (marker ALPHA) on ``client`` and Alex (marker BRAVO) on a second client,
    each with a row in every table. Returns (sam, sam_id, alex, alex_id)."""
    sam = _sign_up(client, email="alpha@example.com")
    sam_id = _add_one_of_everything(sam, db, "ALPHA")
    alex = _sign_up(TestClient(app), email="bravo@example.com")
    alex_id = _add_one_of_everything(alex, db, "BRAVO")
    return sam, sam_id, alex, alex_id


# --- exporting all of the athlete's data --------------------------------------------------


def test_the_export_is_a_json_file_download_named_with_todays_date(athlete):
    res = athlete.get("/me/export")

    assert res.status_code == 200
    assert res.headers["content-type"].startswith("application/json")
    today = datetime.now(UTC).date().isoformat()
    assert res.headers["content-disposition"] == f'attachment; filename="vega-export-{today}.json"'
    assert res.headers["cache-control"] == "no-store"
    assert res.json()["app"] == "Vega"


def test_the_export_of_a_new_athlete_has_the_profile_and_empty_lists(athlete):
    data = athlete.get("/me/export").json()

    assert data["profile"]["email"] == "sam@example.com"
    for key in ["goals", "activities", "daily_metrics", "plans", "coach_messages", "ai_flags"]:
        assert data[key] == []


def test_the_export_has_every_kind_of_data_the_athlete_owns(two_athletes):
    sam, sam_id, _, _ = two_athletes

    data = sam.get("/me/export").json()

    assert data["profile"]["id"] == sam_id
    assert data["profile"]["display_name"] == "ALPHA name"
    assert data["profile"]["max_hr"] == 190
    assert data["profile"]["role"] == "athlete"
    [goal] = data["goals"]
    assert (goal["name"], goal["notes"], goal["is_main"]) == ("ALPHA 10K", "ALPHA notes", True)
    assert goal["available_days"] == ["mon", "wed", "sat"]
    [activity] = data["activities"]
    assert activity["name"] == "ALPHA long run"
    assert activity["metrics"]["load_method"] == "heart_rate"
    assert activity["stream"]["samples"] == {"t": [0, 1, 2], "hr": [121, 122, 124]}
    assert activity["stream"]["laps"] == [{"lap": 1, "name": "ALPHA lap"}]
    [day] = data["daily_metrics"]
    assert (day["date"], day["resting_hr"], day["hrv_ms"]) == ("2026-11-29", 52, 61.5)
    [plan] = data["plans"]
    assert plan["summary"] == "ALPHA plan summary"
    assert plan["checks"] == [{"name": "load_cap", "passed": True, "detail": "360 of 398"}]
    [workout] = plan["workouts"]
    assert (workout["title"], workout["completed_activity_id"]) == (
        "ALPHA easy run",
        activity["id"],
    )
    [message] = data["coach_messages"]
    assert message["content"] == "ALPHA answer"
    assert message["data_used"] == [{"tool": "get_activities", "result": [activity["id"]]}]
    [flag] = data["ai_flags"]
    assert (flag["comment"], flag["message_id"]) == ("ALPHA comment", message["id"])


def test_the_export_lists_every_activity_oldest_first(two_athletes, db, monkeypatch):
    sam, sam_id, _, _ = two_athletes
    # Read one activity from the database at a time, so the export needs several fetches.
    monkeypatch.setattr("app.export.ACTIVITIES_PER_FETCH", 1)
    for day, name in [(30, "ALPHA newest"), (1, "ALPHA oldest, no stream")]:
        db.add(
            Activity(
                user_id=sam_id,
                sport="ride",
                name=name,
                started_at=datetime(2026, 11, day, 8, 0, tzinfo=UTC),
                elapsed_s=3600,
                source_format="tcx",
                source_filename=f"{name}.tcx",
            )
        )
    db.commit()

    res = sam.get("/me/export")

    activities = res.json()["activities"]  # also checks that the document is valid JSON
    assert [a["name"] for a in activities] == [
        "ALPHA oldest, no stream",
        "ALPHA long run",
        "ALPHA newest",
    ]
    assert [a["stream"] is None for a in activities] == [True, False, True]


def test_the_export_never_contains_another_athletes_data(two_athletes):
    sam, _, alex, _ = two_athletes

    sams_export = sam.get("/me/export").text
    alexs_export = alex.get("/me/export").text

    assert "ALPHA" in sams_export
    assert "BRAVO" not in sams_export
    assert "bravo@example.com" not in sams_export
    assert "BRAVO" in alexs_export
    assert "ALPHA" not in alexs_export


def test_the_export_has_no_password_hash_or_session(two_athletes, db):
    sam, _, _, _ = two_athletes

    res = sam.get("/me/export")

    assert res.status_code == 200
    text = res.text
    assert "$argon2" not in text
    assert "password" not in text
    for token_hash in db.scalars(select(UserSession.token_hash)):
        assert token_hash not in text
    assert "sessions" not in json.loads(text)


def test_the_exported_rows_do_not_repeat_the_user_id(two_athletes):
    sam, _, _, _ = two_athletes

    data = sam.get("/me/export").json()

    rows = [*data["goals"], *data["activities"], *data["daily_metrics"], *data["plans"]]
    rows += [*data["coach_messages"], *data["ai_flags"]]
    assert all("user_id" not in row for row in rows)


def test_exporting_changes_nothing(two_athletes, db):
    sam, _, _, _ = two_athletes
    before = _rows_by_table(db)

    assert sam.get("/me/export").status_code == 200

    assert _rows_by_table(db) == before


# --- deleting the account --------------------------------------------------------------


def _delete_account(client, password=PASSWORD):
    return client.request("DELETE", "/me", json={"password": password})


def test_deleting_the_account_needs_the_right_password(two_athletes, db):
    sam, sam_id, _, _ = two_athletes
    before = _rows_by_table(db)

    res = _delete_account(sam, password="not my password")

    assert res.status_code == 403
    assert res.json() == {"detail": "Wrong password"}
    assert _rows_by_table(db) == before
    assert sam.get("/auth/me").status_code == 200


def test_deleting_the_account_needs_a_password_in_the_body(athlete):
    assert athlete.delete("/me").status_code == 422
    assert athlete.request("DELETE", "/me", json={}).status_code == 422
    assert athlete.get("/auth/me").status_code == 200


def test_deleting_the_account_removes_all_of_the_athletes_rows_and_no_one_elses(two_athletes, db):
    sam, sam_id, _, alex_id = two_athletes
    assert all(_rows_by_table(db, sam_id).values())  # Sam has a row in every table
    alexs_rows = _rows_by_table(db, alex_id)

    res = _delete_account(sam)

    assert res.status_code == 204
    assert set(_rows_by_table(db, sam_id).values()) == {0}
    assert _rows_by_table(db, alex_id) == alexs_rows
    # Nothing is left over that belongs to no one: every row in the database is Alex's.
    assert _rows_by_table(db) == alexs_rows


def test_deleting_the_account_signs_out_and_clears_the_cookie(athlete):
    token = athlete.cookies[COOKIE]

    res = _delete_account(athlete)

    assert res.status_code == 204
    assert COOKIE not in athlete.cookies
    assert athlete.get("/auth/me").status_code == 401
    # A copy of the cookie kept elsewhere no longer works either.
    athlete.cookies.set(COOKIE, token)
    assert athlete.get("/auth/me").status_code == 401


def test_the_email_can_register_again_after_the_account_is_deleted(athlete):
    _delete_account(athlete)

    assert _sign_up(athlete).get("/goals").json() == []
