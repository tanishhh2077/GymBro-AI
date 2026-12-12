"""Importing activity files, and reading back the signed-in athlete's activities."""

from datetime import date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, update

from app.main import app
from app.models import Activity, ActivityStream, DailyMetric, User
from app.routers import activities as activities_router
from tests.parser_samples import gpx_hr, gpx_point, make_gpx, make_tcx, tcx_lap, tcx_point

PASSWORD = "correct horse battery"


def _sign_up(client, email="sam@example.com"):
    res = client.post("/auth/register", json={"email": email, "password": PASSWORD})
    assert res.status_code == 201
    return client


@pytest.fixture
def athlete(client):
    """The test client, signed in as sam@example.com."""
    return _sign_up(client)


def _run_gpx(start="2026-11-29T08:00:00", *, heart_rate=True, name="Sunday run") -> bytes:
    """Three points 0.0009° of latitude (about 100 m) and 30 s apart, at 140, 150, 160 bpm."""
    base = datetime.fromisoformat(start)
    points = ""
    for i, (lat, bpm) in enumerate([(43.0700, 140), (43.0709, 150), (43.0718, 160)]):
        time = (base + timedelta(seconds=30 * i)).strftime("%Y-%m-%dT%H:%M:%SZ")
        points += gpx_point(time, lat=lat, lon=-89.4, extra=gpx_hr(bpm) if heart_rate else "")
    return make_gpx(points, name=name, sport="running")


def _upload(client, *files: tuple[str, bytes]):
    return client.post(
        "/activities/import",
        files=[("files", (name, data, "application/octet-stream")) for name, data in files],
    )


def _results(res) -> list[dict]:
    assert res.status_code == 200, res.text
    return res.json()["results"]


# --- importing ---------------------------------------------------------------


def test_importing_needs_sign_in(client):
    assert _upload(client, ("run.gpx", _run_gpx())).status_code == 401


def test_sign_in_is_checked_before_the_upload_is_read(client):
    # A broken multipart body would get 400 if the server parsed it; without a
    # session the server must refuse before reading it at all.
    res = client.post(
        "/activities/import",
        content=b"not really multipart",
        headers={"Content-Type": "multipart/form-data; boundary=x"},
    )

    assert res.status_code == 401


def test_an_upload_needs_at_least_one_file(athlete):
    assert athlete.post("/activities/import", data={"note": "no files"}).status_code == 422


def test_a_gpx_file_is_imported_with_its_summary(athlete):
    [result] = _results(_upload(athlete, ("long_run.gpx", _run_gpx())))

    assert result["status"] == "imported"
    activity = result["activity"]
    assert activity["sport"] == "run"
    assert activity["name"] == "Sunday run"
    assert activity["source_format"] == "gpx"
    assert activity["source_filename"] == "long_run.gpx"
    assert activity["elapsed_s"] == 60
    assert activity["distance_m"] == pytest.approx(200.2, abs=0.2)
    assert activity["avg_hr"] == 145  # 140 and 150 for 30 s each; the last reading ends the run
    assert activity["max_hr"] == 160


def test_the_per_second_samples_are_stored(athlete, db):
    _upload(athlete, ("run.gpx", _run_gpx()))

    samples = db.scalar(select(ActivityStream.samples))
    assert samples["t"] == [0, 30, 60]
    assert samples["hr"] == [140, 150, 160]


def test_the_detail_has_splits_and_best_efforts(athlete):
    [result] = _results(_upload(athlete, ("run.gpx", _run_gpx())))

    detail = athlete.get(f"/activities/{result['activity']['id']}").json()

    [split] = detail["metrics"]["splits"]  # 200 m is one partial kilometre
    assert split["partial"] is True
    assert split["elapsed_s"] == 60
    assert detail["metrics"]["best_efforts"] == []  # shorter than 1 km
    assert detail["metrics"]["hr_zones"] is None  # no max heart rate or birth year yet


def test_heart_rate_zones_use_the_athletes_max_heart_rate(athlete, db):
    db.execute(update(User).values(max_hr=200))
    db.commit()

    [result] = _results(_upload(athlete, ("run.gpx", _run_gpx())))

    detail = athlete.get(f"/activities/{result['activity']['id']}").json()
    seconds = {zone["zone"]: zone["seconds"] for zone in detail["metrics"]["hr_zones"]}
    assert seconds == {1: 0, 2: 0, 3: 60, 4: 0, 5: 0}  # 140 and 150 are 70-79 % of 200


def test_training_load_uses_heart_rate_when_max_and_resting_heart_rate_are_known(athlete, db):
    user_id = db.scalar(select(User.id))
    db.execute(update(User).values(max_hr=190))
    db.add(DailyMetric(user_id=user_id, date=date(2026, 11, 28), resting_hr=50))
    db.commit()

    [result] = _results(_upload(athlete, ("run.gpx", _run_gpx())))

    detail = athlete.get(f"/activities/{result['activity']['id']}").json()
    assert detail["metrics"]["load_method"] == "heart_rate"


def test_training_load_is_estimated_from_duration_without_resting_heart_rate(athlete):
    [result] = _results(_upload(athlete, ("run.gpx", _run_gpx())))

    detail = athlete.get(f"/activities/{result['activity']['id']}").json()
    assert detail["metrics"]["load_method"] == "duration"
    assert detail["training_load"] > 0


def test_a_file_without_heart_rate_imports_with_a_warning(athlete):
    [result] = _results(_upload(athlete, ("track.gpx", _run_gpx(heart_rate=False))))

    assert result["status"] == "imported"
    assert "No heart rate in file" in result["warnings"]


def test_the_same_file_twice_is_a_duplicate(athlete, db):
    _upload(athlete, ("run.gpx", _run_gpx()))

    [result] = _results(_upload(athlete, ("copy of run.gpx", _run_gpx())))

    assert result["status"] == "duplicate"
    assert db.scalar(select(func.count()).select_from(Activity)) == 1


def test_two_athletes_can_import_the_same_file(athlete):
    _upload(athlete, ("run.gpx", _run_gpx()))
    other = _sign_up(TestClient(app), email="alex@example.com")

    [result] = _results(_upload(other, ("run.gpx", _run_gpx())))

    assert result["status"] == "imported"


def test_a_bad_file_fails_with_a_message_and_the_others_still_import(athlete):
    results = _results(
        _upload(athlete, ("race_photo.jpg", b"\xff\xd8\xff"), ("run.gpx", _run_gpx()))
    )

    assert [r["status"] for r in results] == ["failed", "imported"]
    assert results[0]["file"] == "race_photo.jpg"
    assert results[0]["message"] == "Not an activity file"


def test_a_file_over_the_size_limit_fails_without_being_stored(athlete, db, monkeypatch):
    monkeypatch.setattr(activities_router, "MAX_FILE_BYTES", 100)

    [result] = _results(_upload(athlete, ("run.gpx", _run_gpx())))

    assert result["status"] == "failed"
    assert result["message"] == "The file is too large"
    assert db.scalar(select(func.count()).select_from(Activity)) == 0


def test_at_most_50_files_per_upload(athlete, db):
    files = [
        (f"run{i}.gpx", _run_gpx(f"2026-11-{1 + i % 28:02d}T08:{i:02d}:00")) for i in range(51)
    ]

    assert _upload(athlete, *files).status_code == 400
    assert db.scalar(select(func.count()).select_from(Activity)) == 0


@pytest.mark.parametrize("sent", ["../../run.gpx", "C:\\Users\\sam\\run.gpx", "runs/run.gpx"])
def test_folders_in_the_file_name_are_dropped(athlete, sent):
    [result] = _results(_upload(athlete, (sent, _run_gpx())))

    assert result["file"] == "run.gpx"
    assert result["activity"]["source_filename"] == "run.gpx"


# --- daily load and trends -----------------------------------------------------


def test_daily_load_adds_up_the_days_activities(athlete, db):
    morning = _results(_upload(athlete, ("am.gpx", _run_gpx("2026-11-29T08:00:00"))))[0]
    evening = _results(_upload(athlete, ("pm.gpx", _run_gpx("2026-11-29T18:00:00"))))[0]
    total = morning["activity"]["training_load"] + evening["activity"]["training_load"]

    day = db.scalar(select(DailyMetric).where(DailyMetric.date == date(2026, 11, 29)))

    assert day.training_load == pytest.approx(total)
    # The first day of history: fitness = load / 42 and fatigue = load / 7.
    assert day.fitness == pytest.approx(round(total / 42, 1))
    assert day.fatigue == pytest.approx(round(total / 7, 1))


def test_importing_keeps_the_days_recovery_data(athlete, db):
    user_id = db.scalar(select(User.id))
    db.add(DailyMetric(user_id=user_id, date=date(2026, 11, 29), resting_hr=48, sleep_hours=7.5))
    db.commit()

    _upload(athlete, ("run.gpx", _run_gpx()))

    db.expire_all()
    day = db.scalar(select(DailyMetric).where(DailyMetric.date == date(2026, 11, 29)))
    assert (day.resting_hr, day.sleep_hours) == (48, 7.5)
    assert day.training_load > 0


# --- reading activities back -------------------------------------------------------


def test_activities_are_listed_newest_first(athlete):
    _upload(athlete, ("older.gpx", _run_gpx("2026-11-22T08:00:00")))
    _upload(athlete, ("newer.gpx", _run_gpx("2026-11-29T08:00:00")))

    listed = athlete.get("/activities").json()

    assert [a["source_filename"] for a in listed] == ["newer.gpx", "older.gpx"]


def test_an_athlete_sees_only_their_own_activities(athlete):
    other = _sign_up(TestClient(app), email="alex@example.com")
    [result] = _results(_upload(other, ("alex.gpx", _run_gpx())))

    assert athlete.get("/activities").json() == []
    assert athlete.get(f"/activities/{result['activity']['id']}").status_code == 404


def test_reading_activities_needs_sign_in(client):
    assert client.get("/activities").status_code == 401
    assert client.get("/activities/1").status_code == 401


# --- heart-rate drift at import --------------------------------------------------------


def _steady_gpx(start="2026-11-29T08:00:00", minutes=45, hrs=(140, 150)) -> bytes:
    """A run north at about 3 m/s, one point every 30 s; hrs[0] bpm in the first half."""
    base = datetime.fromisoformat(start)
    steps = minutes * 2
    points = ""
    for i in range(steps + 1):
        time = (base + timedelta(seconds=30 * i)).strftime("%Y-%m-%dT%H:%M:%SZ")
        bpm = hrs[0] if i < steps / 2 else hrs[1]
        points += gpx_point(time, lat=43.07 + 0.000809 * i, lon=-89.4, extra=gpx_hr(bpm))
    return make_gpx(points, name="Steady run", sport="running")


def test_heart_rate_drift_is_stored_at_import(athlete):
    [result] = _results(_upload(athlete, ("steady.gpx", _steady_gpx())))

    detail = athlete.get(f"/activities/{result['activity']['id']}").json()

    # 1 - 140/150 = 6.7 %, at 89.96 m every 30 s.
    assert detail["metrics"]["hr_drift"] == {
        "drift_pct": 6.7,
        "first_half_speed_ms": 3.0,
        "second_half_speed_ms": 3.0,
        "first_half_hr": 140.0,
        "second_half_hr": 150.0,
        "flagged": True,
    }


def test_a_short_activity_has_no_drift(athlete):
    [result] = _results(_upload(athlete, ("run.gpx", _run_gpx())))

    detail = athlete.get(f"/activities/{result['activity']['id']}").json()

    assert detail["metrics"]["hr_drift"] is None


# --- deleting an activity ---------------------------------------------------------------


def test_deleting_an_activity_removes_it_and_its_stream(athlete, db):
    [result] = _results(_upload(athlete, ("run.gpx", _run_gpx())))
    activity_id = result["activity"]["id"]

    res = athlete.delete(f"/activities/{activity_id}")

    assert res.status_code == 204
    assert res.content == b""
    assert athlete.get(f"/activities/{activity_id}").status_code == 404
    assert db.scalar(select(func.count()).select_from(ActivityStream)) == 0


def test_deleting_an_activity_recomputes_the_daily_trends(athlete, db):
    _upload(athlete, ("sat.gpx", _run_gpx("2026-11-28T08:00:00")))
    [sunday] = _results(_upload(athlete, ("sun.gpx", _run_gpx("2026-11-29T08:00:00"))))

    athlete.delete(f"/activities/{sunday['activity']['id']}")

    db.expire_all()
    days = {row.date: row for row in db.scalars(select(DailyMetric))}
    assert sorted(days) == [date(2026, 11, 28)]


def test_deleting_the_only_activity_clears_the_load_but_keeps_recovery_data(athlete, db):
    user_id = db.scalar(select(User.id))
    db.add(DailyMetric(user_id=user_id, date=date(2026, 11, 29), resting_hr=48))
    db.commit()
    [result] = _results(_upload(athlete, ("run.gpx", _run_gpx())))

    athlete.delete(f"/activities/{result['activity']['id']}")

    db.expire_all()
    [day] = db.scalars(select(DailyMetric)).all()
    assert (day.training_load, day.fitness, day.fatigue) == (None, None, None)
    assert day.resting_hr == 48


def test_another_athletes_activity_cannot_be_deleted(athlete, db):
    other = _sign_up(TestClient(app), email="alex@example.com")
    [result] = _results(_upload(other, ("alex.gpx", _run_gpx())))

    res = athlete.delete(f"/activities/{result['activity']['id']}")

    assert res.status_code == 404
    assert db.scalar(select(func.count()).select_from(Activity)) == 1
    assert db.scalar(select(func.count()).select_from(ActivityStream)) == 1
    assert other.get(f"/activities/{result['activity']['id']}").status_code == 200


def test_deleting_needs_sign_in(client):
    assert client.delete("/activities/1").status_code == 401


# --- the stream for charts and the map ---------------------------------------------------


def test_the_stream_is_downsampled_with_its_channels_aligned(athlete):
    [result] = _results(_upload(athlete, ("steady.gpx", _steady_gpx(minutes=600))))  # 1,201 points

    res = athlete.get(f"/activities/{result['activity']['id']}/stream")

    assert res.status_code == 200
    body = res.json()
    assert body["activity_id"] == result["activity"]["id"]
    assert body["source_points"] == 1201
    samples = body["samples"]
    assert {len(values) for values in samples.values()} == {1000}
    assert {"t", "distance", "lat", "lon", "hr"} <= set(samples)
    assert (samples["t"][0], samples["t"][-1]) == (0, 36000)
    # The heart rate stays with its own time: 140 bpm before half time, 150 after.
    assert all(
        hr == (140 if t < 18000 else 150) for t, hr in zip(samples["t"], samples["hr"], strict=True)
    )
    assert body["laps"] == []  # GPX has no laps


def test_the_stream_hides_gps_within_200_m_of_the_start_and_end(athlete):
    [result] = _results(_upload(athlete, ("steady.gpx", _steady_gpx())))  # about 8.1 km

    samples = athlete.get(f"/activities/{result['activity']['id']}/stream").json()["samples"]

    total = samples["distance"][-1]
    shown = [
        d for d, lat in zip(samples["distance"], samples["lat"], strict=True) if lat is not None
    ]
    assert min(shown) > 200
    assert max(shown) < total - 200
    hidden = [d for d, lat in zip(samples["distance"], samples["lat"], strict=True) if lat is None]
    assert hidden == [d for d in samples["distance"] if d <= 200 or d >= total - 200]
    assert all(
        (lat is None) == (lon is None)
        for lat, lon in zip(samples["lat"], samples["lon"], strict=True)
    )


def test_a_session_shorter_than_400_m_has_no_gps_in_its_stream(athlete):
    [result] = _results(_upload(athlete, ("run.gpx", _run_gpx())))  # 200 m

    samples = athlete.get(f"/activities/{result['activity']['id']}/stream").json()["samples"]

    assert samples["lat"] == [None, None, None]
    assert samples["lon"] == [None, None, None]
    assert samples["hr"] == [140, 150, 160]


def test_the_stream_includes_the_laps(athlete):
    lap = tcx_lap(tcx_point("2026-11-24T18:00:00Z") + tcx_point("2026-11-24T18:01:00Z"))

    [result] = _results(_upload(athlete, ("laps.tcx", make_tcx(lap + lap.replace("18:0", "18:1")))))
    body = athlete.get(f"/activities/{result['activity']['id']}/stream").json()

    assert [lap["elapsed_s"] for lap in body["laps"]] == [60.0, 60.0]
    assert [lap["distance_m"] for lap in body["laps"]] == [200.0, 200.0]


def test_another_athletes_stream_is_404(athlete):
    other = _sign_up(TestClient(app), email="alex@example.com")
    [result] = _results(_upload(other, ("alex.gpx", _run_gpx())))

    assert athlete.get(f"/activities/{result['activity']['id']}/stream").status_code == 404
    assert athlete.get("/activities/999/stream").status_code == 404


def test_the_stream_needs_sign_in(client):
    assert client.get("/activities/1/stream").status_code == 401
