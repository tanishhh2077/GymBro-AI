"""PATCH /planned-workouts/{id}, on the in-memory database with the mock coach's plan
(easy 30-minute runs on the training days, rest on the others)."""

import datetime as dt

import pytest
from sqlalchemy import select

from app.models import Plan
from tests import test_plans_router as plans_tests
from tests.test_plans_router import _goal, _sign_up

# The same fixtures as POST /plans' tests: the mock coach, a fake today (Thu Dec 3) and
# an athlete with a 4-day running goal on any day.
coach = plans_tests.coach
today = plans_tests.today
athlete = plans_tests.athlete


def _plan(client):
    res = client.post("/plans")
    assert res.status_code == 201, res.text
    return res.json()


def _training(plan):
    return [w for w in plan["workouts"] if w["intensity"] != "rest"]


def _rest(plan):
    return [w for w in plan["workouts"] if w["intensity"] == "rest"]


def _patch(client, workout, **body):
    return client.patch(f"/planned-workouts/{workout['id']}", json=body)


def _by_id(plan, workout_id):
    return next(w for w in plan["workouts"] if w["id"] == workout_id)


def _adjacent_training(plan):
    runs = sorted(_training(plan), key=lambda w: w["date"])
    for a, b in zip(runs, runs[1:], strict=False):
        if dt.date.fromisoformat(b["date"]) - dt.date.fromisoformat(a["date"]) == dt.timedelta(1):
            return a, b
    raise AssertionError("the mock plan has no two training days in a row")


def test_done_skip_and_undo_persist_and_never_need_a_confirm(client, athlete):
    plan = _plan(client)
    run = _training(plan)[0]
    res = _patch(client, run, status="done")
    assert res.status_code == 200, res.text
    assert _by_id(res.json(), run["id"])["status"] == "done"
    assert _by_id(client.get("/plans/current").json(), run["id"])["status"] == "done"
    assert _by_id(_patch(client, run, status="skipped").json(), run["id"])["status"] == "skipped"
    assert _by_id(_patch(client, run, status="planned").json(), run["id"])["status"] == "planned"
    assert client.get("/plans/current").json()["checks"] == plan["checks"]


def test_a_rest_day_cannot_be_marked_or_edited(client, athlete):
    rest = _rest(_plan(client))[0]
    for body in ({"status": "done"}, {"duration_min": 40}, {"intensity": "hard"}):
        res = _patch(client, rest, **body)
        assert res.status_code == 422 and res.json()["code"] == "rest_day", body


def test_move_swaps_with_the_other_day_and_keeps_the_first_day(client, athlete):
    plan = _plan(client)
    run, rest = _training(plan)[0], _rest(plan)[0]
    res = _patch(client, run, date=rest["date"])
    assert res.status_code == 200, res.text
    moved = res.json()
    assert (_by_id(moved, run["id"])["date"], _by_id(moved, run["id"])["moved_from"]) == (
        rest["date"],
        run["date"],
    )
    assert (_by_id(moved, rest["id"])["date"], _by_id(moved, rest["id"])["moved_from"]) == (
        run["date"],
        rest["date"],
    )
    assert sorted(w["date"] for w in moved["workouts"]) == sorted(
        w["date"] for w in plan["workouts"]
    )
    assert all(c["passed"] for c in moved["checks"])
    assert moved["planned_load"] == plan["planned_load"]

    # Moved again: still remembers the day it was first planned on.
    other_rest = next(w for w in _rest(moved) if w["id"] != rest["id"])
    again = _patch(client, _by_id(moved, run["id"]), date=other_rest["date"]).json()
    assert _by_id(again, run["id"])["moved_from"] == run["date"]

    # Back home: no "moved from" any more.
    home = _patch(client, _by_id(again, run["id"]), date=run["date"]).json()
    assert _by_id(home, run["id"])["moved_from"] is None


def test_moving_to_the_same_day_changes_nothing(client, athlete):
    plan = _plan(client)
    run = _training(plan)[0]
    res = _patch(client, run, date=run["date"])
    assert res.status_code == 200
    assert _by_id(res.json(), run["id"]) == run


def test_a_day_outside_the_week_is_422(client, athlete):
    plan = _plan(client)
    run = _training(plan)[0]
    week_start = dt.date.fromisoformat(plan["week_start"])
    for day in (week_start - dt.timedelta(days=1), week_start + dt.timedelta(days=7)):
        res = _patch(client, run, date=day.isoformat())
        assert res.status_code == 422 and res.json()["code"] == "outside_week"


def test_a_change_that_breaks_a_check_needs_a_confirm(client, db, athlete):
    plan = _plan(client)
    first, second = _adjacent_training(plan)
    assert _patch(client, first, intensity="hard").status_code == 200

    refused = _patch(client, second, intensity="hard")
    assert refused.status_code == 409
    body = refused.json()
    assert body["code"] == "check_failed"
    assert [w["name"] for w in body["warnings"]] == ["hard_back_to_back"]
    assert body["warnings"][0]["passed"] is False
    assert _by_id(client.get("/plans/current").json(), second["id"])["intensity"] == "easy"

    saved = _patch(client, second, intensity="hard", confirm=True)
    assert saved.status_code == 200, saved.text
    out = saved.json()
    workout = _by_id(out, second["id"])
    assert workout["intensity"] == "hard"
    assert workout["planned_load"] == round(workout["duration_min"] * 2.8, 1)
    assert out["planned_load"] == round(sum(w["planned_load"] for w in out["workouts"]), 1)
    failed = [c["name"] for c in out["checks"] if not c["passed"]]
    assert failed == ["hard_back_to_back"]
    stored = db.scalar(select(Plan).where(Plan.id == out["id"]))
    db.refresh(stored)
    assert stored.checks == out["checks"] and stored.planned_load == out["planned_load"]

    # A check that already fails needs no new confirm for a harmless change.
    third = next(w for w in _training(out) if w["id"] not in (first["id"], second["id"]))
    assert _patch(client, third, duration_min=25).status_code == 200


def test_a_session_too_long_is_refused(client, athlete):
    plan = _plan(client)
    res = _patch(client, _training(plan)[0], duration_min=200)
    assert res.status_code == 409
    assert "max_session" in [w["name"] for w in res.json()["warnings"]]


def test_a_move_onto_a_day_the_goal_does_not_allow_is_refused(client, coach, today):
    _sign_up(client, "pat@example.com")
    _goal(client, available_days=["mon", "tue", "thu", "sat"])
    plan = _plan(client)
    wednesday = next(w for w in plan["workouts"] if dt.date.fromisoformat(w["date"]).weekday() == 2)
    assert wednesday["intensity"] == "rest"
    res = _patch(client, _training(plan)[0], date=wednesday["date"])
    assert res.status_code == 409
    assert [w["name"] for w in res.json()["warnings"]] == ["available_days"]


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"confirm": True},
        {"status": "lost"},
        {"duration_min": 0},
        {"duration_min": 301},
        {"intensity": "rest"},
        {"status": "done", "colour": "red"},
    ],
)
def test_bad_bodies_are_422(client, athlete, body):
    run = _training(_plan(client))[0]
    assert _patch(client, run, **body).status_code == 422


def test_another_athletes_workout_is_404(client, athlete):
    run = _training(_plan(client))[0]
    client.post("/auth/logout")
    _sign_up(client, "mallory@example.com")
    res = _patch(client, run, status="done")
    assert res.status_code == 404
    client.post("/auth/logout")
    assert _patch(client, run, status="done").status_code == 401


def test_with_no_goal_left_a_move_is_409_but_a_status_works(client, athlete):
    plan = _plan(client)
    goal_id = client.get("/goals").json()[0]["id"]
    assert client.delete(f"/goals/{goal_id}").status_code == 204
    run, rest = _training(plan)[0], _rest(plan)[0]
    res = _patch(client, run, date=rest["date"])
    assert res.status_code == 409 and res.json()["code"] == "no_goal"
    assert _patch(client, run, status="done").status_code == 200


def test_the_plan_is_checked_against_its_stored_cap(client, db, athlete):
    plan = _plan(client)
    stored = db.scalar(select(Plan).where(Plan.id == plan["id"]))
    stored.load_cap = plan["planned_load"] + 5  # what the screen showed when it was made
    db.commit()
    res = _patch(client, _training(plan)[0], duration_min=40)  # 8 more load
    assert res.status_code == 409
    assert [w["name"] for w in res.json()["warnings"]] == ["load_cap"]
