"""POST and GET /activities/{id}/insight, on the in-memory database with the mock coach.

The trend tests load the real sample athletes through the import endpoint, so drift,
fast start, plateau and the week's load come from production code, never from a copy.
"""

import datetime as dt
import uuid

import pytest
from sqlalchemy import select

from app.coach import MockCoach, get_coach
from app.coach.insight import round_half_up
from app.coach.mock_responses import respond
from app.main import app
from app.models import Activity, AiFlag, CoachMessage
from tests.insight_fixtures import output_json

PASSWORD = "correct horse battery"


@pytest.fixture
def coach(client):
    """The mock coach the routes get; tests may set ``coach._steps``."""
    mock = MockCoach(responder=respond)
    app.dependency_overrides[get_coach] = lambda: mock
    return mock


def _sign_up(client, email):
    res = client.post("/auth/register", json={"email": email, "password": PASSWORD})
    assert res.status_code == 201, res.text
    return res.json()["id"]


@pytest.fixture
def athlete(client, coach):
    return _sign_up(client, "sam@example.com")


def _add(db, user_id, started_at, **fields):
    activity = Activity(
        user_id=user_id,
        sport=fields.pop("sport", "run"),
        name=fields.pop("name", "Run"),
        started_at=started_at,
        elapsed_s=fields.pop("elapsed_s", 3300),
        moving_s=fields.pop("moving_s", 3300),
        distance_m=fields.pop("distance_m", 10_000),
        avg_hr=fields.pop("avg_hr", 145),
        training_load=fields.pop("training_load", 80),
        source_format="gpx",
        source_filename="run.gpx",
        file_sha256=uuid.uuid4().hex,
        **fields,
    )
    db.add(activity)
    db.commit()
    return activity.id


T = dt.datetime(2026, 10, 14, 12, 0, tzinfo=dt.UTC)  # a Wednesday


def _post(client, activity_id):
    return client.post(f"/activities/{activity_id}/insight")


def _facts(res):
    return res.json()["data_used"][0]["facts"]


# ----------------------------------------------------------------------- routes


def test_another_athletes_activity_is_404_and_not_counted(client, db, coach):
    owner = _sign_up(client, "owner@example.com")
    theirs = _add(db, owner, T)
    client.cookies.clear()
    _sign_up(client, "other@example.com")
    assert _post(client, theirs).status_code == 404
    assert client.get(f"/activities/{theirs}/insight").status_code == 404
    assert coach.requests == []


def test_post_and_get(client, db, athlete, coach):
    activity = _add(db, athlete, T)
    assert client.get(f"/activities/{activity}/insight").json()["code"] == "no_insight"

    first = _post(client, activity)
    assert first.status_code == 201, first.text
    body = first.json()
    assert set(body) == {"id", "insight", "data_used", "created_at"}
    assert body["insight"]["headline"] == "Session summary"
    assert len(body["data_used"]) == 1 and body["data_used"][0]["source"] == "insight_facts"

    second = _post(client, activity).json()
    got = client.get(f"/activities/{activity}/insight").json()
    assert got["id"] == second["id"] != body["id"]
    assert got["insight"] == second["insight"]  # content round-trips through JSON
    assert len(db.scalars(select(CoachMessage)).all()) == 2  # the old one is kept


def test_unavailable_is_502_and_stores_nothing(client, db, athlete, coach):
    activity = _add(db, athlete, T)
    bad = output_json(("Pace 9:99", ["baseline.sessions"]), headline="200 bpm")
    coach._steps = iter([bad, bad])
    res = _post(client, activity)
    assert res.status_code == 502 and res.json()["code"] == "coach_bad_output"
    assert db.scalars(select(CoachMessage)).all() == []
    assert db.scalars(select(AiFlag)).all() == []


def test_a_dropped_observation_opens_a_guardrail_flag(client, db, athlete, coach):
    activity = _add(db, athlete, T)
    coach._steps = iter(
        [
            output_json(
                ("activity.avg_hr: 145 bpm", ["activity.avg_hr"]),
                ("HR was 200 bpm", ["activity.avg_hr"]),
            )
        ]
    )
    res = _post(client, activity)
    assert res.status_code == 201
    flags = db.scalars(select(AiFlag)).all()
    assert [(f.source, f.reason, f.message_id) for f in flags] == [
        ("guardrail", "insight_dropped_observation", res.json()["id"])
    ]


def test_no_flag_when_nothing_is_dropped(client, db, athlete, coach):
    assert _post(client, _add(db, athlete, T)).status_code == 201
    assert db.scalars(select(AiFlag)).all() == []


def test_rate_limit_counts_every_attempt(client, db, athlete, coach):
    activity = _add(db, athlete, T)
    bad = output_json(("x", ["baseline.sessions"]), headline="200 bpm")
    coach._steps = iter([bad, bad] * 5)  # the first 5 POSTs end unavailable
    codes = [_post(client, activity).status_code for _ in range(10)]
    assert codes == [502] * 5 + [201] * 5
    calls = len(coach.requests)
    res = _post(client, activity)
    assert res.status_code == 429 and res.json()["code"] == "rate_limited"
    assert len(coach.requests) == calls


# --------------------------------------------------------------- facts and week


def test_utc_week_and_later_sessions(client, db, athlete, coach):
    sunday = _add(db, athlete, dt.datetime(2026, 10, 18, 23, 30, tzinfo=dt.UTC), training_load=50)
    _add(db, athlete, dt.datetime(2026, 10, 12, 8, tzinfo=dt.UTC), training_load=30)  # Monday
    _add(db, athlete, dt.datetime(2026, 10, 19, 0, 30, tzinfo=dt.UTC), training_load=99)  # next
    assert _facts(_post(client, sunday))["week.load"] == "80"

    monday = db.scalar(select(Activity).where(Activity.training_load == 30)).id
    assert _facts(_post(client, monday))["week.load"] == "80"  # includes Sunday's session


def test_zones(client, db, athlete, coach):
    zones = [{"zone": z, "seconds": s} for z, s in enumerate([600, 1200, 900, 300, 0], start=1)]
    with_zones = _add(db, athlete, T, metrics={"hr_zones": zones})
    facts = _facts(_post(client, with_zones))
    assert [facts[f"activity.zone{z}_pct"] for z in range(1, 6)] == [
        "20%",
        "40%",
        "30%",
        "10%",
        "0%",
    ]
    without = _add(db, athlete, T + dt.timedelta(hours=2), metrics={"hr_zones": None})
    assert not [k for k in _facts(_post(client, without)) if "zone" in k]


def test_another_athletes_data_is_not_used(client, db, coach):
    other = _sign_up(client, "other@example.com")
    for days in (1, 2, 3, 4):
        _add(db, other, T - dt.timedelta(days=days), training_load=500)
    client.cookies.clear()
    me = _sign_up(client, "me@example.com")
    facts = _facts(_post(client, _add(db, me, T)))
    assert facts["week.load"] == "80" and facts["baseline.sessions"] == "0"


# ------------------------------------------------------------- sample athletes


def _load_sample(client, key):
    res = client.post("/activities/import-sample", json={"athlete": key})
    assert res.status_code == 200, res.text


def _activities(db, user_id):
    db.expire_all()
    query = select(Activity).where(Activity.user_id == user_id).order_by(Activity.started_at)
    return db.scalars(query).all()


def _log(client, end):
    return client.get("/training-log", params={"end": end.isoformat()}).json()


def _sunday(activity):
    day = activity.started_at.date()
    return day + dt.timedelta(days=6 - day.weekday())


def test_drift_comes_from_storage(client, db, athlete, coach):
    _load_sample(client, "a")
    activities = _activities(db, athlete)
    drifted = next(
        a for a in activities if ((a.metrics or {}).get("hr_drift") or {}).get("flagged")
    )
    facts = _facts(_post(client, drifted.id))
    assert facts["activity.hr_drift"] == "flagged"
    expected = round_half_up(drifted.metrics["hr_drift"]["drift_pct"], 1)
    assert facts["activity.hr_drift_pct"] == f"{expected}%"
    intervals = next(a for a in activities if "Intervals" in a.name)
    assert not [k for k in _facts(_post(client, intervals.id)) if "hr_drift" in k]


def test_fast_start_comes_from_the_training_log(client, db, athlete, coach):
    _load_sample(client, "a")
    activities = _activities(db, athlete)
    last = activities[-1]
    flagged = {
        f["activity_id"] for f in _log(client, _sunday(last))["flags"] if f["kind"] == "fast_start"
    }
    assert flagged
    long_runs = [a for a in activities if "long" in a.name.lower()][-4:]
    for run in long_runs:
        facts = _facts(_post(client, run.id))
        assert ("activity.fast_start" in facts) is (run.id in flagged)
        assert ("activity.first_third_pace" in facts) is (run.id in flagged)


def test_week_matches_the_training_log(client, db, athlete, coach):
    _load_sample(client, "b")
    activities = _activities(db, athlete)
    weeks = _log(client, _sunday(activities[-1]))["weeks"]
    spike = next(w for w in weeks if w["load_spike"])
    monday = dt.date.fromisoformat(spike["week_start"])
    activity = next(
        a for a in activities if monday <= a.started_at.date() < monday + dt.timedelta(7)
    )
    facts = _facts(_post(client, activity.id))
    assert facts["week.load"] == str(int(round_half_up(spike["load"])))
    assert facts["week.cap"] == str(int(round_half_up(spike["cap"])))
    assert facts["week.load_spike"] == "yes"


def test_plateau_comes_from_the_training_log(client, db, athlete, coach):
    _load_sample(client, "c")
    activities = _activities(db, athlete)
    flags = _log(client, _sunday(activities[-1]))["flags"]
    plateau = next(f for f in flags if f["kind"] == "plateau")
    monday = dt.date.fromisoformat(plateau["week_start"])
    in_week = [a for a in activities if monday <= a.started_at.date() < monday + dt.timedelta(7)]
    same_sport = next(a for a in in_week if a.sport == plateau["sport"])
    assert _facts(_post(client, same_sport.id)).get("flag.plateau") == "flagged"
    other = next((a for a in in_week if a.sport != plateau["sport"]), None)
    if other is not None:
        assert "flag.plateau" not in _facts(_post(client, other.id))
