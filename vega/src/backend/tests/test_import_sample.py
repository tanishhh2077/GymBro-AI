"""Loading a synthetic sample athlete into the signed-in athlete's account.

The tests build a tiny sample folder in the same layout as app/sample_data/<key>/
(profile.json, recovery.json and activity files) and point the endpoint at it.
"""

import json
from datetime import date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, update

from app.main import app
from app.models import Activity, DailyMetric, User
from app.routers import samples as samples_router
from tests.parser_samples import gpx_hr, gpx_point, make_gpx

PASSWORD = "correct horse battery"


def _sign_up(client, email="sam@example.com"):
    res = client.post("/auth/register", json={"email": email, "password": PASSWORD})
    assert res.status_code == 201
    return client


@pytest.fixture
def athlete(client):
    return _sign_up(client)


def _run(start: str) -> bytes:
    """Three points about 100 m and 30 s apart, at 140, 150 and 160 bpm."""
    base = datetime.fromisoformat(start)
    points = ""
    for i, (lat, bpm) in enumerate([(43.0700, 140), (43.0709, 150), (43.0718, 160)]):
        time = (base + timedelta(seconds=30 * i)).strftime("%Y-%m-%dT%H:%M:%SZ")
        points += gpx_point(time, lat=lat, lon=-89.4, extra=gpx_hr(bpm))
    return make_gpx(points, name="Easy run", sport="running")


@pytest.fixture
def sample_dir(tmp_path, monkeypatch):
    """Sample athlete "a": recovery from Mon 23 Nov, runs on Tue 24 and Thu 26 Nov 2026."""
    folder = tmp_path / "a"
    folder.mkdir()
    profile = {
        "display_name": "Sam Rivera",
        "email": "sam.rivera@example.com",
        "sex": "female",
        "birth_year": 1996,
        "max_hr": 192,
        "goal": {"name": "City 10K", "sport": "run", "days_per_week": 2},
    }
    recovery = [
        {"date": f"2026-11-{day}", "sleep_hours": 7.5, "resting_hr": 50, "hrv_ms": 70.0}
        for day in (23, 24, 25, 26)
    ]
    (folder / "profile.json").write_text(json.dumps(profile))
    (folder / "recovery.json").write_text(json.dumps(recovery))
    (folder / "truth.json").write_text("{}")  # evaluation data: the endpoint must not read it
    (folder / "2026-11-24_run_easy.gpx").write_bytes(_run("2026-11-24T12:00:00"))
    (folder / "2026-11-26_run_easy.gpx").write_bytes(_run("2026-11-26T12:00:00"))
    monkeypatch.setattr(samples_router, "SAMPLE_DATA_DIR", tmp_path)
    return folder


def _load(client, key="a"):
    return client.post("/activities/import-sample", json={"athlete": key})


def test_loading_a_sample_needs_sign_in(client, sample_dir):
    assert _load(client).status_code == 401


def test_every_activity_file_is_imported_in_date_order(athlete, sample_dir):
    res = _load(athlete)

    assert res.status_code == 200, res.text
    results = res.json()["results"]
    assert [(r["file"], r["status"]) for r in results] == [
        ("2026-11-24_run_easy.gpx", "imported"),
        ("2026-11-26_run_easy.gpx", "imported"),
    ]
    assert res.json()["recovery_days"] == 4


def test_recovery_data_is_loaded_before_the_activities(athlete, sample_dir):
    # Training load uses heart rate only when max and resting heart rate are known on
    # the day, so the first run shows whether recovery.json was loaded first.
    [first, _] = _load(athlete).json()["results"]

    detail = athlete.get(f"/activities/{first['activity']['id']}").json()

    assert detail["metrics"]["load_method"] == "heart_rate"


def test_empty_profile_fields_are_filled_and_the_athletes_own_are_kept(athlete, sample_dir, db):
    db.execute(update(User).values(max_hr=200))
    db.commit()

    _load(athlete)

    db.expire_all()
    user = db.scalar(select(User))
    assert (user.max_hr, user.birth_year, user.sex) == (200, 1996, "female")
    assert user.email == "sam@example.com"  # never the sample's email


def test_the_athletes_own_recovery_data_is_kept(athlete, sample_dir, db):
    user_id = db.scalar(select(User.id))
    db.add(DailyMetric(user_id=user_id, date=date(2026, 11, 23), resting_hr=45))
    db.commit()

    _load(athlete)

    db.expire_all()
    day = db.scalar(select(DailyMetric).where(DailyMetric.date == date(2026, 11, 23)))
    assert (day.resting_hr, day.sleep_hours, day.hrv_ms) == (45, 7.5, 70.0)


def test_daily_load_is_updated_for_the_imported_days(athlete, sample_dir, db):
    _load(athlete)

    day = db.scalar(select(DailyMetric).where(DailyMetric.date == date(2026, 11, 24)))
    assert day.training_load > 0


def test_loading_the_same_sample_twice_adds_nothing(athlete, sample_dir, db):
    _load(athlete)

    res = _load(athlete)

    assert [r["status"] for r in res.json()["results"]] == ["duplicate", "duplicate"]
    assert db.scalar(select(func.count()).select_from(Activity)) == 2
    assert db.scalar(select(func.count()).select_from(DailyMetric)) == 4


def test_the_sample_goes_only_into_the_signed_in_athletes_account(athlete, sample_dir):
    other = _sign_up(TestClient(app), email="alex@example.com")

    _load(athlete)

    assert other.get("/activities").json() == []


def test_a_sample_that_is_not_installed_is_not_found(athlete, sample_dir):
    res = _load(athlete, "b")  # a valid name, but the folder is missing

    assert res.status_code == 404
    assert res.json()["detail"] == "That sample athlete is not available"


@pytest.mark.parametrize("key", ["d", "../a", ""])
def test_only_the_three_sample_names_are_accepted(athlete, sample_dir, key):
    assert _load(athlete, key).status_code == 422


def test_a_day_listed_twice_in_the_recovery_file_is_stored_once(athlete, sample_dir, db):
    rows = [
        {"date": "2026-11-23", "resting_hr": 50},
        {"date": "2026-11-23", "resting_hr": 52, "sleep_hours": 8.0},
    ]
    (sample_dir / "recovery.json").write_text(json.dumps(rows))

    assert _load(athlete).status_code == 200

    day = db.scalar(select(DailyMetric).where(DailyMetric.date == date(2026, 11, 23)))
    assert (day.resting_hr, day.sleep_hours) == (50, 8.0)
