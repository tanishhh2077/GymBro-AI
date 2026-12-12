"""Goals and events (mock-up 01): add, list, edit, make main and delete a goal."""

from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.main import app
from app.models import Goal

PASSWORD = "correct horse battery"
TODAY = date(2026, 12, 5)

SPRING_10K = {
    "sport": "run",
    "name": "Spring 10K",
    "event_date": "2027-03-21",
    "target": "Under 50:00",
    "days_per_week": 5,
    "available_days": ["mon", "tue", "thu", "sat", "sun"],
    "notes": "Prefer the long run on Sundays; pool only on Wednesdays.",
}
SPRINT_TRI = {
    "sport": "triathlon",
    "name": "Sprint triathlon",
    "event_date": "2027-06-13",
    "target": "Finish comfortably",
    "days_per_week": 3,
    "available_days": ["mon", "wed", "sat"],
}


@pytest.fixture(autouse=True)
def fixed_today(monkeypatch):
    """Every test in this file runs on Sat Dec 5, 2026 (in UTC)."""
    monkeypatch.setattr("app.routers.goals.today_utc", lambda: TODAY)


def _sign_up(client, email="sam@example.com"):
    res = client.post("/auth/register", json={"email": email, "password": PASSWORD})
    assert res.status_code == 201
    return client


@pytest.fixture
def athlete(client):
    """The test client, signed in as sam@example.com."""
    return _sign_up(client)


def _add(client, **changes) -> dict:
    res = client.post("/goals", json={**SPRING_10K, **changes})
    assert res.status_code == 201, res.text
    return res.json()


def _messages(res) -> list[str]:
    assert res.status_code == 422, res.text
    return [error["msg"] for error in res.json()["detail"]]


def _main_names(client) -> list[str]:
    return [goal["name"] for goal in client.get("/goals").json() if goal["is_main"]]


# --- adding a goal -------------------------------------------------------------


def test_adding_a_goal_returns_it(athlete):
    res = athlete.post("/goals", json=SPRING_10K)

    assert res.status_code == 201
    goal = res.json()
    assert isinstance(goal["id"], int)
    assert {key: goal[key] for key in SPRING_10K} == SPRING_10K
    assert goal["created_at"]


def test_the_first_goal_becomes_the_main_goal_and_later_ones_do_not(athlete):
    first = _add(athlete)
    second = _add(athlete, **SPRINT_TRI)

    assert first["is_main"] is True
    assert second["is_main"] is False


def test_a_new_goal_can_be_added_as_the_main_goal(athlete):
    _add(athlete)

    added = _add(athlete, **SPRINT_TRI, is_main=True)

    assert added["is_main"] is True
    assert _main_names(athlete) == ["Sprint triathlon"]


def test_a_goal_needs_no_event_date_target_or_notes(athlete):
    goal = _add(athlete, sport="general", name="Stay fit", event_date=None, target=None, notes=None)

    assert (goal["event_date"], goal["target"], goal["notes"]) == (None, None, None)


def test_the_weekdays_are_stored_in_weekday_order(athlete):
    goal = _add(athlete, days_per_week=3, available_days=["sun", "mon", "wed"])

    assert goal["available_days"] == ["mon", "wed", "sun"]


# --- listing goals -------------------------------------------------------------


def test_goals_are_listed_main_first_then_by_event_date(athlete):
    _add(athlete, name="Autumn half", event_date="2027-10-10")
    _add(athlete, name="Stay fit", event_date=None)
    _add(athlete, name="Winter 5K", event_date="2027-01-17")
    _add(athlete, name="Spring 10K", event_date="2027-03-21")

    listed = athlete.get("/goals").json()

    # The first goal added is the main goal; goals without a date come last.
    assert [goal["name"] for goal in listed] == [
        "Autumn half",
        "Winter 5K",
        "Spring 10K",
        "Stay fit",
    ]


def test_an_athlete_sees_only_their_own_goals(athlete):
    other = _sign_up(TestClient(app), email="alex@example.com")
    _add(other, name="Alex's marathon")

    assert athlete.get("/goals").json() == []


# --- what a goal may contain ---------------------------------------------------------


@pytest.mark.parametrize(
    ("changes", "message"),
    [
        ({"name": ""}, "Enter a name of 1 to 120 characters"),
        ({"name": " \t​ "}, "Enter a name of 1 to 120 characters"),
        ({"name": "x" * 121}, "Enter a name of 1 to 120 characters"),
        ({"event_date": "2026-12-04"}, "The event date is in the past"),
        ({"target": "x" * 121}, "The target can be at most 120 characters"),
        ({"days_per_week": 0}, "Choose 1 to 7 days a week"),
        ({"days_per_week": 8}, "Choose 1 to 7 days a week"),
        ({"available_days": []}, "Choose at least one weekday"),
        ({"available_days": ["mon", "mon", "tue"], "days_per_week": 2}, "Choose each weekday once"),
        (
            {"days_per_week": 4, "available_days": ["mon", "wed", "sat"]},
            "Choose at least 4 weekdays",
        ),
        ({"notes": "x" * 1001}, "Notes can be at most 1,000 characters"),
    ],
)
def test_an_invalid_goal_is_refused_with_a_short_message(athlete, db, changes, message):
    res = athlete.post("/goals", json={**SPRING_10K, **changes})

    assert _messages(res) == [message]
    assert db.scalar(select(func.count()).select_from(Goal)) == 0


@pytest.mark.parametrize(
    "changes",
    [
        {"sport": "rowing"},
        {"available_days": ["funday"]},
        {"name": None},
        {"days_per_week": None},
        {"available_days": None},
    ],
)
def test_a_goal_with_an_unknown_value_or_a_missing_field_is_refused(athlete, changes):
    assert athlete.post("/goals", json={**SPRING_10K, **changes}).status_code == 422


@pytest.mark.parametrize("field", ["sport", "name", "days_per_week", "available_days"])
def test_a_goal_needs_its_required_fields(athlete, field):
    body = {key: value for key, value in SPRING_10K.items() if key != field}

    assert athlete.post("/goals", json=body).status_code == 422


@pytest.mark.parametrize(
    "changes",
    [
        {"name": "x" * 120},
        {"name": "x" * 120 + "​"},  # 120 characters once the zero-width space is removed
        {"event_date": TODAY.isoformat()},  # an event today is not in the past
        {"target": "x" * 120},
        {"notes": "x" * 1000},
        {"days_per_week": 1, "available_days": ["sat"]},
        {"days_per_week": 7, "available_days": ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]},
        {
            "days_per_week": 2,
            "available_days": ["mon", "wed", "fri", "sun"],
        },  # more days than needed
    ],
)
def test_values_at_the_limits_are_accepted(athlete, changes):
    assert athlete.post("/goals", json={**SPRING_10K, **changes}).status_code == 201


def test_control_and_format_characters_are_removed_from_the_text(athlete):
    goal = _add(
        athlete,
        # U+202E reverses the text that follows it on screen; U+200B is invisible.
        name="‮Spring​ 10K\x00 ",
        target="  under\t50:00‍",
        notes="﻿Long run on Sundays.\r\nPool on Wednesdays.\x07\n\n",
    )

    assert goal["name"] == "Spring 10K"
    assert goal["target"] == "under 50:00"
    assert goal["notes"] == "Long run on Sundays.\nPool on Wednesdays."


def test_line_breaks_in_the_name_become_spaces(athlete):
    assert _add(athlete, name="Spring\n10K")["name"] == "Spring 10K"


def test_an_empty_target_or_note_is_stored_as_no_value(athlete):
    goal = _add(athlete, target="   ", notes="​\n")

    assert (goal["target"], goal["notes"]) == (None, None)


# --- editing a goal -------------------------------------------------------------


def test_editing_changes_only_the_fields_sent(athlete):
    goal = _add(athlete)

    res = athlete.patch(f"/goals/{goal['id']}", json={"target": "Under 48:00"})

    assert res.status_code == 200
    assert res.json() == {**goal, "target": "Under 48:00"}
    assert athlete.get("/goals").json() == [res.json()]


def test_editing_can_clear_the_date_target_and_notes(athlete):
    goal = _add(athlete)

    res = athlete.patch(
        f"/goals/{goal['id']}", json={"event_date": None, "target": None, "notes": None}
    )

    assert res.status_code == 200
    assert (res.json()["event_date"], res.json()["target"], res.json()["notes"]) == (
        None,
        None,
        None,
    )


@pytest.mark.parametrize("field", ["sport", "name", "days_per_week", "available_days", "is_main"])
def test_editing_cannot_clear_a_required_field(athlete, field):
    goal = _add(athlete)

    assert athlete.patch(f"/goals/{goal['id']}", json={field: None}).status_code == 422
    assert athlete.get("/goals").json() == [goal]


def test_editing_checks_and_cleans_like_adding(athlete):
    goal = _add(athlete)

    assert _messages(athlete.patch(f"/goals/{goal['id']}", json={"name": "​"})) == [
        "Enter a name of 1 to 120 characters"
    ]
    res = athlete.patch(f"/goals/{goal['id']}", json={"name": " Spring‮ 10K "})
    assert res.json()["name"] == "Spring 10K"


def test_editing_cannot_move_the_event_into_the_past(athlete):
    goal = _add(athlete)

    res = athlete.patch(f"/goals/{goal['id']}", json={"event_date": "2026-12-04"})

    assert _messages(res) == ["The event date is in the past"]


def test_a_goal_whose_event_has_passed_can_still_be_edited(athlete, monkeypatch):
    goal = _add(athlete, event_date="2026-12-06")
    monkeypatch.setattr("app.routers.goals.today_utc", lambda: date(2026, 12, 20))

    renamed = athlete.patch(f"/goals/{goal['id']}", json={"name": "Spring 10K (done)"})
    same_date = athlete.patch(f"/goals/{goal['id']}", json={"event_date": "2026-12-06"})
    other_past_date = athlete.patch(f"/goals/{goal['id']}", json={"event_date": "2026-12-07"})

    assert renamed.status_code == 200
    assert same_date.status_code == 200
    assert _messages(other_past_date) == ["The event date is in the past"]


def test_editing_the_days_per_week_is_checked_against_the_saved_weekdays(athlete):
    goal = _add(athlete, days_per_week=3, available_days=["mon", "wed", "sat"])

    too_many = athlete.patch(f"/goals/{goal['id']}", json={"days_per_week": 4})
    fewer_days = athlete.patch(f"/goals/{goal['id']}", json={"available_days": ["mon", "wed"]})
    both = athlete.patch(
        f"/goals/{goal['id']}",
        json={"days_per_week": 4, "available_days": ["sun", "mon", "wed", "sat"]},
    )

    assert _messages(too_many) == ["Choose at least 4 weekdays"]
    assert _messages(fewer_days) == ["Choose at least 3 weekdays"]
    assert both.status_code == 200
    assert both.json()["available_days"] == ["mon", "wed", "sat", "sun"]


# --- the main goal ---------------------------------------------------------------


def test_making_a_goal_main_ends_the_previous_main_goal(athlete):
    first = _add(athlete)
    second = _add(athlete, **SPRINT_TRI)

    res = athlete.patch(f"/goals/{second['id']}", json={"is_main": True})

    assert res.status_code == 200
    assert res.json()["is_main"] is True
    assert _main_names(athlete) == ["Sprint triathlon"]

    # And back again: the goal with the lower id becomes main this time, which
    # needs the old main goal unset in the database before the new one is set.
    res = athlete.patch(f"/goals/{first['id']}", json={"is_main": True})

    assert res.status_code == 200
    assert _main_names(athlete) == ["Spring 10K"]


def test_making_the_main_goal_main_again_changes_nothing(athlete):
    goal = _add(athlete)

    res = athlete.patch(f"/goals/{goal['id']}", json={"is_main": True})

    assert res.status_code == 200
    assert _main_names(athlete) == ["Spring 10K"]


def test_the_main_goal_cannot_simply_be_unset(athlete):
    goal = _add(athlete)

    res = athlete.patch(f"/goals/{goal['id']}", json={"is_main": False})

    assert _messages(res) == ["Make another goal the main goal instead"]
    assert _main_names(athlete) == ["Spring 10K"]


def test_is_main_false_on_another_goal_changes_nothing(athlete):
    _add(athlete)
    second = _add(athlete, **SPRINT_TRI)

    res = athlete.patch(f"/goals/{second['id']}", json={"is_main": False, "target": "Sub 1:30"})

    assert res.status_code == 200
    assert _main_names(athlete) == ["Spring 10K"]


def test_another_athletes_main_goal_is_not_touched(athlete):
    other = _sign_up(TestClient(app), email="alex@example.com")
    _add(other, name="Alex's marathon")
    _add(athlete)
    second = _add(athlete, **SPRINT_TRI)

    athlete.patch(f"/goals/{second['id']}", json={"is_main": True})

    assert _main_names(other) == ["Alex's marathon"]


# --- deleting a goal -------------------------------------------------------------


def test_deleting_a_goal_removes_it(athlete):
    goal = _add(athlete)

    res = athlete.delete(f"/goals/{goal['id']}")

    assert res.status_code == 204
    assert athlete.get("/goals").json() == []


def test_deleting_another_goal_keeps_the_main_goal(athlete):
    _add(athlete)
    second = _add(athlete, **SPRINT_TRI)

    athlete.delete(f"/goals/{second['id']}")

    assert _main_names(athlete) == ["Spring 10K"]


def test_deleting_the_main_goal_promotes_the_nearest_upcoming_event(athlete):
    main = _add(athlete, name="Main", event_date="2027-03-21")
    _add(athlete, name="Later", event_date="2027-06-13")
    _add(athlete, name="Sooner", event_date="2027-01-17")
    _add(athlete, name="No date", event_date=None)

    athlete.delete(f"/goals/{main['id']}")

    assert _main_names(athlete) == ["Sooner"]


def test_an_event_today_counts_as_upcoming(athlete):
    main = _add(athlete, name="Main")
    _add(athlete, name="Today", event_date=TODAY.isoformat())
    _add(athlete, name="No date", event_date=None)

    athlete.delete(f"/goals/{main['id']}")

    assert _main_names(athlete) == ["Today"]


def test_a_goal_whose_event_has_passed_is_not_promoted(athlete, monkeypatch):
    main = _add(athlete, name="Main", event_date="2027-03-21")
    _add(athlete, name="Over", event_date="2026-12-10")
    _add(athlete, name="Older, no date", event_date=None)
    _add(athlete, name="Newer, no date", event_date=None)
    monkeypatch.setattr("app.routers.goals.today_utc", lambda: date(2026, 12, 20))

    athlete.delete(f"/goals/{main['id']}")

    # No upcoming event: the most recently added goal without a date becomes main.
    assert _main_names(athlete) == ["Newer, no date"]


def test_with_only_past_events_left_there_is_no_main_goal(athlete, monkeypatch):
    main = _add(athlete, name="Main", event_date="2027-03-21")
    _add(athlete, name="Over", event_date="2026-12-10")
    monkeypatch.setattr("app.routers.goals.today_utc", lambda: date(2026, 12, 20))

    athlete.delete(f"/goals/{main['id']}")

    assert _main_names(athlete) == []
    # The next goal added becomes the main goal, as the first one did.
    assert _add(athlete, name="New", event_date="2027-04-01")["is_main"] is True


def test_deleting_the_main_goal_does_not_promote_another_athletes_goal(athlete):
    other = _sign_up(TestClient(app), email="alex@example.com")
    _add(other, name="Alex's marathon")
    _add(other, name="Alex's 5K", event_date="2026-12-12")
    main = _add(athlete)

    athlete.delete(f"/goals/{main['id']}")

    assert _main_names(other) == ["Alex's marathon"]


# --- another athlete's goal ------------------------------------------------------


def test_another_athletes_goal_cannot_be_edited_or_deleted(athlete):
    other = _sign_up(TestClient(app), email="alex@example.com")
    theirs = _add(other, name="Alex's marathon")

    assert athlete.patch(f"/goals/{theirs['id']}", json={"name": "Mine now"}).status_code == 404
    assert athlete.patch(f"/goals/{theirs['id']}", json={"is_main": True}).status_code == 404
    assert athlete.delete(f"/goals/{theirs['id']}").status_code == 404
    assert other.get("/goals").json() == [theirs]


def test_a_goal_that_does_not_exist_is_not_found(athlete):
    assert athlete.patch("/goals/999", json={"name": "x"}).status_code == 404
    assert athlete.delete("/goals/999").status_code == 404
