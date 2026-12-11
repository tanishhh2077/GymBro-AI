"""Tests for GET /training-log: 12 weeks of load, fitness and fatigue, flags and the review.

Activities are stored directly with the numbers the importer would compute
(load, splits, heart-rate drift), so each expected value can be worked out by
hand. The log ends on Sunday Nov 29, 2026 unless a test says otherwise, so its
12 weeks are Mon Sep 7 to Sun Nov 29.
"""

import datetime as dt

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update

from app.importer import update_daily_trends
from app.main import app
from app.models import Activity, CoachMessage, DailyMetric, User

PASSWORD = "correct horse battery"
END = dt.date(2026, 11, 29)


def _sign_up(client, email="sam@example.com"):
    res = client.post("/auth/register", json={"email": email, "password": PASSWORD})
    assert res.status_code == 201
    return client


@pytest.fixture
def athlete(client):
    return _sign_up(client)


def _user_id(db, email="sam@example.com"):
    return db.scalar(select(User.id).where(User.email == email))


def _log(client, end=END):
    res = client.get("/training-log", params={"end": end.isoformat()})
    assert res.status_code == 200, res.text
    return res.json()


def _splits(*paces, hr=130):
    return [
        {"distance_m": 1000.0, "elapsed_s": p, "pace_s": p, "avg_hr": hr, "partial": False}
        for p in paces
    ]


def _add(db, user_id, day, load=50.0, sport="run", splits=(), avg_hr=None, hr_drift=None):
    splits = list(splits)
    activity = Activity(
        user_id=user_id,
        sport=sport,
        name="Session",
        started_at=dt.datetime.combine(day, dt.time(8), tzinfo=dt.UTC),
        elapsed_s=round(sum(s["elapsed_s"] for s in splits)) or 3600,
        distance_m=sum(s["distance_m"] for s in splits) or None,
        avg_hr=avg_hr,
        training_load=load,
        metrics={"splits": splits, "hr_drift": hr_drift},
        source_format="gpx",
        source_filename="session.gpx",
    )
    db.add(activity)
    db.commit()
    return activity.id


def _set_max_hr(db, user_id, max_hr=200):
    db.execute(update(User).where(User.id == user_id).values(max_hr=max_hr))
    db.commit()


def _of_kind(log, kind):
    return [flag for flag in log["flags"] if flag["kind"] == kind]


def _check(log, kind):
    [check] = [c for c in log["checks"] if c["kind"] == kind]
    return check


# --- access ---------------------------------------------------------------------------------------


def test_the_training_log_needs_sign_in(client):
    assert client.get("/training-log").status_code == 401


def test_an_athlete_without_data_gets_12_empty_weeks(athlete):
    log = _log(athlete)

    assert (log["start"], log["end"]) == ("2026-09-07", "2026-11-29")
    assert [w["week_start"] for w in log["weeks"]][:2] == ["2026-09-07", "2026-09-14"]
    assert len(log["weeks"]) == 12 and len(log["days"]) == 84
    assert all(w["load"] == 0 and w["cap"] is None for w in log["weeks"])
    assert all(d["fitness"] is None for d in log["days"])
    assert log["flags"] == []
    assert log["review"] is None
    assert {c["kind"]: c["status"] for c in log["checks"]} == {
        "load_spike": "not_enough_data",
        "hr_drift": "not_enough_data",
        "fast_start": "not_enough_data",
        "plateau": "not_enough_data",
        "missed_recovery": "clear",
    }


def test_the_end_date_defaults_to_today_in_utc(athlete):
    res = athlete.get("/training-log")

    assert res.json()["end"] == dt.datetime.now(dt.UTC).date().isoformat()


def test_a_mid_week_end_gives_a_partial_last_week(athlete):
    log = _log(athlete, end=dt.date(2026, 11, 25))  # a Wednesday

    assert log["start"] == "2026-09-07"
    assert log["weeks"][-1]["week_start"] == "2026-11-23"
    assert log["days"][-1]["date"] == "2026-11-25"


def test_a_bad_end_date_is_refused(athlete):
    assert athlete.get("/training-log", params={"end": "29/11/2026"}).status_code == 422


def test_another_athletes_data_is_never_shown(athlete, db):
    other = _sign_up(TestClient(app), email="alex@example.com")
    other_id = _user_id(db, "alex@example.com")
    for k in range(12):
        _add(db, other_id, END - dt.timedelta(days=k), load=500.0)
    update_daily_trends(db, other_id)
    db.add(CoachMessage(user_id=other_id, kind="review", role="coach", content="Alex's week"))
    db.commit()

    log = _log(athlete)

    assert all(w["load"] == 0 for w in log["weeks"])
    assert all(d["load"] is None for d in log["days"])
    assert log["flags"] == [] and log["review"] is None
    assert _log(other)["weeks"][-1]["load"] == 3500.0


# --- weekly load, cap and the load-spike flag -----------------------------------------------------


def test_weekly_load_cap_and_spike(athlete, db):
    user_id = _user_id(db)
    mondays = [END - dt.timedelta(days=6, weeks=k) for k in range(5, -1, -1)]  # Oct 19 .. Nov 23
    ids = [_add(db, user_id, m, load=100.0) for m in mondays[:-1]]
    big = _add(db, user_id, mondays[-1], load=200.0)
    update_daily_trends(db, user_id)

    log = _log(athlete)

    weeks = {w["week_start"]: w for w in log["weeks"]}
    assert weeks["2026-10-19"]["cap"] is None  # no full week before it
    assert (weeks["2026-10-26"]["cap"], weeks["2026-10-26"]["load_spike"]) == (100.0, None)
    assert weeks["2026-11-16"]["load_spike"] is False  # 100 against 110
    assert weeks["2026-11-23"] == {
        "week_start": "2026-11-23",
        "load": 200.0,
        "cap": 110.0,  # 110 % of the 4 weeks before, 100 each
        "average_weekly_load": 100.0,
        "weeks_used": 4,
        "load_spike": True,
        "activity_count": 1,
        "rest_days": 6,
    }
    assert log["next_week"] == {
        "week_start": "2026-11-30",
        "cap": 137.5,  # (100 + 100 + 100 + 200) / 4 * 1.1
        "average_weekly_load": 125.0,
        "weeks_used": 4,
        "planned_load": None,
    }
    [spike] = _of_kind(log, "load_spike")
    assert spike["week_start"] == "2026-11-23" and spike["day"] is None
    assert spike["values"] == {"load": 200.0, "cap": 110.0, "over_cap_pct": 81.8, "weeks_used": 4}
    assert spike["activity_ids"] == [big]
    assert "200" in spike["message"] and "110" in spike["message"]
    assert _check(log, "load_spike")["status"] == "flagged"
    assert ids  # the earlier weeks' activities exist but raise no flag


def test_history_starting_with_recovery_data_on_monday_makes_week_1_full(athlete, db):
    user_id = _user_id(db)
    monday = dt.date(2026, 11, 16)
    for k in range(14):
        db.add(DailyMetric(user_id=user_id, date=monday + dt.timedelta(days=k), resting_hr=50))
    db.commit()
    _add(db, user_id, monday + dt.timedelta(days=1), load=70.0)  # first workout on Tuesday
    update_daily_trends(db, user_id)

    log = _log(athlete)

    week = {w["week_start"]: w for w in log["weeks"]}["2026-11-23"]
    assert (week["cap"], week["weeks_used"]) == (70.0, 1)
    days = {d["date"]: d for d in log["days"]}
    assert days["2026-11-16"]["fitness"] == 0.0
    assert days["2026-11-15"]["fitness"] is None


# --- daily fitness, fatigue and form --------------------------------------------------------------


def test_days_come_from_daily_metrics_and_continue_as_rest_days_to_the_end(athlete, db):
    user_id = _user_id(db)
    _add(db, user_id, dt.date(2026, 11, 27), load=70.0)
    update_daily_trends(db, user_id)

    days = {d["date"]: d for d in _log(athlete)["days"]}

    assert days["2026-11-26"] == {
        "date": "2026-11-26",
        "load": None,
        "fitness": None,
        "fatigue": None,
        "form": None,
    }
    assert days["2026-11-27"] == {
        "date": "2026-11-27",
        "load": 70.0,
        "fitness": 1.7,
        "fatigue": 10.0,
        "form": -8.3,
    }
    # After the last activity: 1.627 and 8.571, then 1.588 and 7.347.
    assert days["2026-11-29"] == {
        "date": "2026-11-29",
        "load": 0.0,
        "fitness": 1.6,
        "fatigue": 7.3,
        "form": -5.7,
    }


def test_stored_fitness_and_fatigue_are_what_the_log_shows(athlete, db):
    user_id = _user_id(db)
    _add(db, user_id, dt.date(2026, 11, 27), load=70.0)
    update_daily_trends(db, user_id)
    db.execute(
        update(DailyMetric)
        .where(DailyMetric.date == dt.date(2026, 11, 27))
        .values(fitness=50.0, fatigue=60.0)
    )
    db.commit()

    days = {d["date"]: d for d in _log(athlete)["days"]}

    assert (days["2026-11-27"]["fitness"], days["2026-11-27"]["form"]) == (50.0, -10.0)


# --- heart-rate drift and fast start --------------------------------------------------------------


DRIFT = {
    "drift_pct": 7.5,
    "first_half_speed_ms": 2.9,
    "second_half_speed_ms": 2.9,
    "first_half_hr": 129.0,
    "second_half_hr": 139.5,
    "flagged": True,
}


def test_heart_rate_drift_flags_come_from_the_stored_drift(athlete, db):
    user_id = _user_id(db)
    drifted = _add(db, user_id, dt.date(2026, 11, 22), splits=_splits(*[345] * 14), hr_drift=DRIFT)
    _add(db, user_id, dt.date(2026, 11, 24), hr_drift=DRIFT | {"drift_pct": 2.0, "flagged": False})
    update_daily_trends(db, user_id)

    log = _log(athlete)

    [flag] = _of_kind(log, "hr_drift")
    assert flag["day"] == "2026-11-22" and flag["week_start"] == "2026-11-16"
    assert flag["sport"] == "run"
    assert flag["values"] == DRIFT
    assert (flag["activity_id"], flag["activity_ids"]) == (drifted, [drifted])
    assert "7.5" in flag["message"]
    # This week (Nov 23-29) has a measured session without drift.
    assert _check(log, "hr_drift")["status"] == "clear"


def test_a_fast_start_on_a_long_run_is_flagged(athlete, db):
    user_id = _user_id(db)
    _set_max_hr(db, user_id)
    easy = [
        _add(db, user_id, dt.date(2026, 11, d), splits=_splits(*[330] * 6), avg_hr=130)
        for d in (24, 25, 26)
    ]
    long_run = _add(
        db,
        user_id,
        END,
        splits=_splits(*[300] * 4, *[330] * 4, *[360] * 4),
        avg_hr=150,
    )
    update_daily_trends(db, user_id)

    log = _log(athlete)

    [flag] = _of_kind(log, "fast_start")
    assert flag["day"] == "2026-11-29" and flag["activity_id"] == long_run
    assert flag["activity_ids"] == [long_run, *easy]
    assert flag["values"] == {
        "first_third_pace_s": 300.0,
        "middle_third_pace_s": 330.0,
        "last_third_pace_s": 360.0,
        "easy_pace_s": 330.0,
        "faster_than_easy_pct": 9.1,
        "slower_than_first_pct": 20.0,
    }
    assert _check(log, "fast_start")["status"] == "flagged"


# --- plateau --------------------------------------------------------------------------------------


def _ride_at(efficiency, hr=130):
    """Fifteen 1 km splits at the pace that gives ``efficiency`` metres per heartbeat."""
    pace = 1000 * 60 / (efficiency * hr)
    return _splits(*[pace] * 15, hr=hr)


def test_a_plateau_after_a_rise_is_flagged_for_the_sport(athlete, db):
    user_id = _user_id(db)
    _set_max_hr(db, user_id)
    weekly = [4.00, 4.00, 4.10, 4.10, 4.10, 4.10, 4.12, 4.12]  # weeks from Oct 5 to Nov 23
    first_monday = dt.date(2026, 10, 5)
    for k, efficiency in enumerate(weekly):
        for weekday in (1, 5):
            day = first_monday + dt.timedelta(weeks=k, days=weekday)
            _add(db, user_id, day, sport="ride", splits=_ride_at(efficiency), avg_hr=130)
    update_daily_trends(db, user_id)

    log = _log(athlete)

    plateaus = _of_kind(log, "plateau")
    # Nov 22: flat after +1.2 %; Nov 29: +0.5 % after +2.5 %. Nov 15 has no 4 weeks before.
    assert [(f["week_start"], f["day"], f["sport"]) for f in plateaus] == [
        ("2026-11-16", "2026-11-22", "ride"),
        ("2026-11-23", "2026-11-29", "ride"),
    ]
    assert plateaus[-1]["values"] == {
        "sessions": 8,
        "first_half_efficiency": 4.1,
        "second_half_efficiency": 4.12,
        "change_pct": 0.5,
        "previous_change_pct": 2.5,
    }
    assert len(plateaus[-1]["activity_ids"]) == 16
    assert _check(log, "plateau")["status"] == "flagged"


# --- missed recovery ------------------------------------------------------------------------------


def test_ten_days_in_a_row_without_rest_is_flagged(athlete, db):
    user_id = _user_id(db)
    ids = [_add(db, user_id, END - dt.timedelta(days=k), load=30.0) for k in range(9, -1, -1)]
    update_daily_trends(db, user_id)

    log = _log(athlete)

    [flag] = _of_kind(log, "missed_recovery")
    assert (flag["week_start"], flag["day"]) == ("2026-11-23", "2026-11-29")
    assert flag["values"] == {
        "reason": "no_rest_day",
        "days_without_rest": 10,
        "since": "2026-11-20",
    }
    assert flag["activity_ids"] == ids
    assert _check(log, "missed_recovery")["status"] == "flagged"


def test_nine_days_in_a_row_is_not_flagged(athlete, db):
    user_id = _user_id(db)
    for k in range(9):
        _add(db, user_id, END - dt.timedelta(days=k), load=30.0)
    update_daily_trends(db, user_id)

    log = _log(athlete)

    assert _of_kind(log, "missed_recovery") == []
    assert _check(log, "missed_recovery") == {
        "kind": "missed_recovery",
        "status": "clear",
        "message": "0 rest days this week.",
    }


def test_low_hrv_with_a_raised_resting_heart_rate_is_flagged(athlete, db):
    user_id = _user_id(db)
    for k in range(60):
        day = END - dt.timedelta(days=k)
        poor = day >= dt.date(2026, 11, 23)
        db.add(
            DailyMetric(
                user_id=user_id,
                date=day,
                hrv_ms=48.0 if poor else 60.0,
                resting_hr=56 if poor else 50,
            )
        )
    db.commit()

    log = _log(athlete)

    # Poor from Nov 28: 6 of the 7 recent days are low. HRV (6 * 48 + 60) / 7 = 49.7,
    # 82.9 % of 60; resting heart rate (6 * 56 + 50) / 7 = 55.1, up 5.1 bpm.
    [flag] = _of_kind(log, "missed_recovery")
    assert (flag["week_start"], flag["day"]) == ("2026-11-23", "2026-11-28")
    assert flag["values"] == {
        "reason": "low_hrv",
        "hrv_7d_ms": 49.7,
        "hrv_baseline_ms": 60.0,
        "hrv_pct_of_baseline": 82.9,
        "resting_hr_7d": 55.1,
        "resting_hr_baseline": 50.0,
        "resting_hr_rise_bpm": 5.1,
        "poor_days": 2,
    }
    assert flag["activity_ids"] == []


# --- weekly review --------------------------------------------------------------------------------


def test_the_newest_weekly_review_up_to_the_end_date_is_included(athlete, db):
    user_id = _user_id(db)

    def message(kind, content, when):
        db.add(
            CoachMessage(
                user_id=user_id,
                kind=kind,
                role="coach",
                content=content,
                data_used=[{"tool": "get_training_load"}],
                created_at=dt.datetime.combine(when, dt.time(20), tzinfo=dt.UTC),
            )
        )
        db.commit()

    message("review", "Week of Nov 16", dt.date(2026, 11, 22))
    message("review", "Week of Nov 23", dt.date(2026, 11, 29))
    message("chat", "A chat answer", dt.date(2026, 11, 29))
    message("review", "Written after the end date", dt.date(2026, 11, 30))

    review = _log(athlete)["review"]

    assert review["content"] == "Week of Nov 23"
    assert review["data_used"] == [{"tool": "get_training_load"}]
    assert review["created_at"].startswith("2026-11-29T20:00:00")
    assert review["feedback"] is None


def test_a_week_over_a_cap_from_fewer_than_4_weeks_is_not_a_spike(athlete, db):
    # With 1-3 full weeks the cap is their plain average, which only holds the plan
    # steady; normal growth above it is not a spike.
    user_id = _user_id(db)
    for monday in (dt.date(2026, 11, 9), dt.date(2026, 11, 16)):
        _add(db, user_id, monday, load=100.0)
    _add(db, user_id, dt.date(2026, 11, 23), load=150.0)
    update_daily_trends(db, user_id)

    log = _log(athlete)

    week = log["weeks"][-1]
    assert (week["cap"], week["weeks_used"], week["load_spike"]) == (100.0, 2, None)
    assert _of_kind(log, "load_spike") == []
    assert _check(log, "load_spike")["status"] == "not_enough_data"
