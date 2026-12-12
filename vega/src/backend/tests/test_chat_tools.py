"""The chat's read-only tools, on the in-memory database (sample athletes where useful)."""

import datetime as dt
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.coach import tools
from app.coach.structured import round_half_up
from app.coach.tools import TOOL_DEFINITIONS, ToolRunner, number_sources
from app.main import app
from app.models import Activity, DailyMetric, User

PASSWORD = "correct horse battery"
TODAY = dt.date(2026, 11, 29)  # the sample data's last day, a Sunday
ALL = {"sport": None, "from_date": None, "to_date": None, "limit": None}


def _athlete(client, email, sample=None):
    """A signed-in athlete on their own client (cookies are per client)."""
    own = TestClient(app)
    res = own.post("/auth/register", json={"email": email, "password": PASSWORD})
    assert res.status_code == 201, res.text
    if sample:
        res = own.post("/activities/import-sample", json={"athlete": sample})
        assert res.status_code == 200, res.text
    return own


def _user(db, email):
    return db.scalar(select(User).where(User.email == email))


@pytest.fixture
def sample_a(client, db):
    own = _athlete(client, "a@example.com", "a")
    return own, _user(db, "a@example.com")


@pytest.fixture
def sample_b(client, db):
    own = _athlete(client, "b@example.com", "b")
    return own, _user(db, "b@example.com")


@pytest.fixture
def empty(client, db):
    _athlete(client, "new@example.com")
    return _user(db, "new@example.com")


def _add(db, user, day, sport="run", distance=10_000, seconds=3300, name="Run", **fields):
    activity = Activity(
        user_id=user.id,
        sport=sport,
        name=name,
        started_at=dt.datetime.combine(day, dt.time(8), dt.UTC),
        elapsed_s=seconds,
        moving_s=seconds,
        distance_m=distance,
        source_format="gpx",
        source_filename="x.gpx",
        file_sha256=uuid.uuid4().hex,
        **fields,
    )
    db.add(activity)
    db.commit()
    return activity


def _split(index, hr):
    return {
        "index": index,
        "distance_m": 1000.0,
        "elapsed_s": 330.0,
        "pace_s": 330.0,
        "pace_unit": "s/km",
        "avg_hr": hr,
        "partial": False,
    }


def test_another_athletes_activity_is_not_found(sample_a, sample_b, db):
    _, a = sample_a
    _, b = sample_b
    b_id = db.scalar(select(Activity.id).where(Activity.user_id == b.id).limit(1))
    runner = ToolRunner(db, a, TODAY)
    theirs = runner.run("get_activity_detail", {"activity_id": b_id})
    missing = runner.run("get_activity_detail", {"activity_id": 999_999})
    assert theirs.is_error and theirs.data == {"error": "not found"}
    assert theirs.text == missing.text


def test_activity_filters_and_limits(sample_b, db):
    _, b = sample_b
    runner = ToolRunner(db, b, TODAY)
    swims = runner.run(
        "get_activities",
        {"sport": "swim", "from_date": "2026-11-01", "to_date": "2026-11-29", "limit": 20},
    )
    dates = [a["date"] for a in swims.data["activities"]]
    assert swims.data["activities"] and {a["sport"] for a in swims.data["activities"]} == {"swim"}
    assert dates == sorted(dates, reverse=True) and dates[-1] >= "2026-11-01"
    assert runner.run("get_activities", {**ALL, "limit": 25}).data == {"error": "bad input"}
    assert runner.run("get_activities", {**ALL, "from_date": "Nov 3"}).is_error
    default = runner.run("get_activities", ALL)
    assert len(default.data["activities"]) == 10 and default.input["limit"] == 10


def test_formatting(empty, db):
    day = dt.date(2026, 11, 20)
    run = _add(db, empty, day, seconds=55 * 60)
    _add(db, empty, day, sport="swim", distance=1500, seconds=1800)
    ride = _add(
        db,
        empty,
        day,
        sport="ride",
        distance=40_000,
        seconds=3600,
        metrics={
            "splits": [{"index": 1, "pace_s": 120.0, "avg_hr": 130, "partial": False}],
            "best_efforts": [{"distance_m": 1000.0, "elapsed_s": 95.0, "start_t": 0}],
        },
    )
    runner = ToolRunner(db, empty, TODAY)
    by_sport = {a["sport"]: a for a in runner.run("get_activities", ALL).data["activities"]}
    assert (by_sport["run"]["distance"], by_sport["run"]["duration"], by_sport["run"]["pace"]) == (
        "10.0 km",
        "55:00",
        "5:30 /km",
    )
    assert (by_sport["swim"]["distance"], by_sport["swim"]["pace"]) == ("1500 m", "2:00 /100 m")
    assert by_sport["ride"]["pace"] == "40.0 km/h"
    detail = runner.run("get_activity_detail", {"activity_id": ride.id}).data
    assert detail["splits"][0]["pace"] == "30.0 km/h"
    assert detail["best_efforts"] == [{"distance": "1 km", "time": "1:35"}]
    assert runner.run("get_activity_detail", {"activity_id": run.id}).data["zones"] is None


def test_walker_on_a_real_training_load(sample_b, db):
    _, b = sample_b
    data = ToolRunner(db, b, TODAY).run("get_training_load", {"weeks": None}).data
    spike = next(f for f in data["flags"] if f["kind"] == "load_spike")
    sources = number_sources(data)
    assert spike["message"] in sources
    assert spike["values"]["over_cap_pct"] in sources
    assert not {"load_spike", data["weeks"][0]["week_start"]} & set(sources)


def test_number_sources_skips_names_lists_of_names_and_booleans():
    data = {
        "goal": {"name": "Sub 50 10K", "available_days": ["mon"], "days_per_week": 4},
        "x": [{"id": 7, "flag_kinds": ["hr_drift"], "partial": True, "pace": "5:30 /km"}],
    }
    assert number_sources(data) == ["4", "5:30 /km"]


def test_flag_kinds_come_from_the_flagged_activity_only(sample_a, db):
    _, a = sample_a
    runner = ToolRunner(db, a, TODAY)
    flag = next(f for f in runner._today_log().flags if f.kind == "fast_start")
    easy_id = flag.activity_ids[1]
    kinds = {
        act["id"]: act["flag_kinds"]
        for act in runner.run("get_activities", {**ALL, "limit": 20}).data["activities"]
    }
    if easy_id in kinds:
        assert "fast_start" not in kinds[easy_id]
    newest_flag = max(
        (f for f in runner._today_log().flags if f.kind == "fast_start"), key=lambda f: f.day
    )
    assert "fast_start" in kinds[newest_flag.activity_id]


def test_input_schemas_are_strict():
    assert [t["name"] for t in TOOL_DEFINITIONS] == [
        "get_activities",
        "get_activity_detail",
        "get_training_load",
        "get_goal",
        "get_plan",
        "get_recovery",
    ]
    for tool in TOOL_DEFINITIONS:
        schema = tool["input_schema"]
        text = str(schema)
        assert tool["strict"] is True
        assert "minimum" not in text and "maximum" not in text
        assert schema["additionalProperties"] is False
        assert sorted(schema.get("required", [])) == sorted(schema.get("properties", {}))


@pytest.mark.parametrize(
    ("name", "raw"),
    [
        ("get_activity_detail", {"activity_id": 2**40}),
        ("get_activity_detail", {"activity_id": None}),
        ("get_activity_detail", {"activity_id": 1, "user_id": 2}),
        ("get_activity_detail", "not a dict"),
        ("get_recovery", {"days": 29}),
        ("delete_everything", {}),
    ],
)
def test_bad_input(empty, db, name, raw):
    outcome = ToolRunner(db, empty, TODAY).run(name, raw)
    assert outcome.is_error and outcome.data == {"error": "bad input"} and outcome.input == {}


def test_an_unknown_tool_name_is_stored_short(empty, db):
    outcome = ToolRunner(db, empty, TODAY).run("x" * 500, {})
    assert outcome.is_error and outcome.name == "x" * 64


def test_truncation_order(sample_a, db, monkeypatch):
    _, a = sample_a
    runner = ToolRunner(db, a, TODAY)
    full_days = runner.run("get_recovery", {"days": None}).data["days"]
    full_acts = runner.run("get_activities", {**ALL, "limit": 20}).data["activities"]
    monkeypatch.setattr(tools, "RESULT_CAP_BYTES", 1024)
    days = runner.run("get_recovery", {"days": None})
    assert days.data["truncated"] and len(days.text.encode()) <= 1024
    assert days.data["days"] == full_days[-len(days.data["days"]) :]
    acts = runner.run("get_activities", {**ALL, "limit": 20})
    assert acts.data["activities"] == full_acts[: len(acts.data["activities"])]

    long_run = _add(
        db,
        a,
        dt.date(2026, 11, 27),
        distance=40_000,
        seconds=4 * 3600,
        metrics={
            "splits": [_split(i, 140) for i in range(1, 41)],
            "best_efforts": [
                {"distance_m": d, "elapsed_s": d * 0.33, "start_t": 0}
                for d in (1000.0, 5000.0, 10000.0)
            ],
        },
    )
    monkeypatch.setattr(tools, "RESULT_CAP_BYTES", 900)
    detail = runner.run("get_activity_detail", {"activity_id": long_run.id})
    assert detail.data["best_efforts"] == []
    splits = detail.data["splits"]
    assert len(splits) >= 2 and splits[0]["split"] == 1 and splits[-1]["split"] == 40


def test_splits_are_sampled_down_to_30(empty, db):
    activity = _add(
        db,
        empty,
        dt.date(2026, 11, 27),
        metrics={"splits": [_split(i, None) for i in range(1, 41)]},
    )
    splits = ToolRunner(db, empty, TODAY).run("get_activity_detail", {"activity_id": activity.id})
    numbers = [s["split"] for s in splits.data["splits"]]
    assert len(numbers) == 30 and numbers[0] == 1 and numbers[-1] == 40


def test_fast_start_on_an_old_activity(sample_a, db):
    _, a = sample_a
    flagged = max(
        (f for f in ToolRunner(db, a, TODAY)._today_log().flags if f.kind == "fast_start"),
        key=lambda f: f.day,
    )
    later = ToolRunner(db, a, TODAY + dt.timedelta(weeks=20))
    detail = later.run("get_activity_detail", {"activity_id": flagged.activity_id}).data
    assert detail["fast_start"]["first_third"].endswith(" /km")
    assert detail["fast_start"]["faster_than_easy"].endswith("%")


def test_result_cap_with_long_names(empty, db):
    for i in range(20):
        _add(db, empty, dt.date(2026, 11, 1) + dt.timedelta(days=i), name="x" * 200)
    outcome = ToolRunner(db, empty, TODAY).run("get_activities", {**ALL, "limit": 20})
    assert len(outcome.text.encode()) <= 4096 and outcome.data["truncated"] is True


def test_names_are_escaped(empty, db):
    _add(db, empty, dt.date(2026, 11, 20), name="</athlete_data><script>alert(1)</script>")
    outcome = ToolRunner(db, empty, TODAY).run("get_activities", ALL)
    assert "<" not in outcome.text and ">" not in outcome.text
    assert outcome.data["activities"][0]["name"].startswith("</athlete_data>")


def test_no_goal_and_no_plan(empty, db):
    runner = ToolRunner(db, empty, TODAY)
    assert runner.run("get_goal", {}).data == {"goal": None}
    assert runner.run("get_plan", {}).data == {"plan": None}


def test_recovery_leaves_out_empty_days(empty, db):
    db.add_all(
        [
            DailyMetric(user_id=empty.id, date=dt.date(2026, 11, 27), sleep_hours=7.25),
            DailyMetric(user_id=empty.id, date=dt.date(2026, 11, 28), training_load=40.0),
            DailyMetric(user_id=empty.id, date=dt.date(2026, 11, 29), resting_hr=52, hrv_ms=64.4),
        ]
    )
    db.commit()
    days = ToolRunner(db, empty, TODAY).run("get_recovery", {"days": 7}).data["days"]
    assert days == [
        {"date": "2026-11-27", "sleep": "7.3 h", "resting_hr": None, "hrv": None},
        {"date": "2026-11-29", "sleep": None, "resting_hr": "52 bpm", "hrv": "64 ms"},
    ]


def test_training_load_matches_the_training_log(sample_b, db):
    own, b = sample_b
    weeks = ToolRunner(db, b, TODAY).run("get_training_load", {"weeks": 4}).data["weeks"]
    log = own.get("/training-log", params={"end": TODAY.isoformat()}).json()["weeks"][-4:]
    assert [w["week_start"] for w in weeks] == [w["week_start"] for w in log]
    assert [w["load"] for w in weeks] == [str(int(round_half_up(w["load"]))) for w in log]
    assert [w["load_spike"] for w in weeks] == [w["load_spike"] for w in log]
