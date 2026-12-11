"""Tests for update_daily_trends: which days get load, fitness and fatigue, and which lose them.

The trends cover every day from the start of the athlete's history to their
last activity. The history starts on the earlier of the first activity's day
and the first day with recovery data (sleep, resting heart rate or HRV).
fitness += (load - fitness) / 42 and fatigue += (load - fatigue) / 7, from 0.
"""

import datetime as dt

import pytest
from sqlalchemy import delete, select

from app.importer import daily_loads, update_daily_trends
from app.metrics import weekly_load_cap
from app.models import Activity, DailyMetric, User

NOV = {d: dt.date(2026, 11, d) for d in range(1, 31)}


@pytest.fixture
def user(db):
    user = User(email="sam@example.com")
    db.add(user)
    db.commit()
    return user


def _activity(db, user, day, load):
    activity = Activity(
        user_id=user.id,
        sport="run",
        name="Run",
        started_at=dt.datetime.combine(day, dt.time(8), tzinfo=dt.UTC),
        elapsed_s=3600,
        training_load=load,
        source_format="gpx",
        source_filename="run.gpx",
    )
    db.add(activity)
    db.commit()
    return activity


def _delete(db, activity):
    db.execute(delete(Activity).where(Activity.id == activity.id))
    db.commit()


def _rows(db, user):
    db.expire_all()
    rows = db.scalars(select(DailyMetric).where(DailyMetric.user_id == user.id))
    return {row.date: row for row in rows}


def _loads(row):
    return (row.training_load, row.fitness, row.fatigue)


def test_days_after_the_new_last_activity_are_cleared_and_keep_their_recovery_data(db, user):
    _activity(db, user, NOV[2], 70.0)
    later = _activity(db, user, NOV[4], 70.0)
    db.add(DailyMetric(user_id=user.id, date=NOV[4], resting_hr=48))
    db.commit()
    update_daily_trends(db, user.id)

    _delete(db, later)
    update_daily_trends(db, user.id)

    rows = _rows(db, user)
    assert _loads(rows[NOV[2]]) == (70.0, 1.7, 10.0)
    assert NOV[3] not in rows  # it held nothing but load, so it is gone
    assert _loads(rows[NOV[4]]) == (None, None, None)
    assert rows[NOV[4]].resting_hr == 48


def test_a_day_inside_the_history_that_lost_its_activity_becomes_a_rest_day(db, user):
    _activity(db, user, NOV[2], 70.0)
    middle = _activity(db, user, NOV[3], 70.0)
    _activity(db, user, NOV[4], 70.0)
    update_daily_trends(db, user.id)

    _delete(db, middle)
    update_daily_trends(db, user.id)

    rows = _rows(db, user)
    # Nov 2: 1.67 and 10.0; Nov 3 (rest): 1.63 and 8.57; Nov 4: 3.25 and 17.35.
    assert _loads(rows[NOV[3]]) == (0.0, 1.6, 8.6)
    assert _loads(rows[NOV[4]]) == (70.0, 3.3, 17.3)


def test_deleting_the_only_activity_clears_every_load(db, user):
    only = _activity(db, user, NOV[2], 70.0)
    db.add(DailyMetric(user_id=user.id, date=NOV[2], sleep_hours=7.5))
    db.commit()
    update_daily_trends(db, user.id)

    _delete(db, only)
    update_daily_trends(db, user.id)

    rows = _rows(db, user)
    assert list(rows) == [NOV[2]]
    assert _loads(rows[NOV[2]]) == (None, None, None)
    assert rows[NOV[2]].sleep_hours == 7.5


def test_history_starts_on_the_first_recovery_day_when_it_comes_before_the_first_activity(db, user):
    # Recovery data from Monday Sep 7, the first workout on Tuesday Sep 8.
    monday = dt.date(2026, 9, 7)
    for k in range(10):
        db.add(DailyMetric(user_id=user.id, date=monday + dt.timedelta(days=k), resting_hr=50))
    db.commit()
    _activity(db, user, monday + dt.timedelta(days=1), 70.0)

    update_daily_trends(db, user.id)

    rows = _rows(db, user)
    assert _loads(rows[monday]) == (0.0, 0.0, 0.0)
    assert _loads(rows[monday + dt.timedelta(days=1)]) == (70.0, 1.7, 10.0)
    # The days after the last activity get no load, even with recovery data.
    assert _loads(rows[monday + dt.timedelta(days=2)]) == (None, None, None)
    # So the week of Sep 7 is a full week for the next week's cap.
    cap = weekly_load_cap(daily_loads(db, user.id), monday + dt.timedelta(weeks=1))
    assert (cap.weeks_used, cap.cap) == (1, 70.0)


def test_recovery_days_after_the_first_activity_do_not_move_the_start(db, user):
    _activity(db, user, NOV[2], 70.0)
    db.add(DailyMetric(user_id=user.id, date=NOV[5], hrv_ms=60.0))
    db.commit()

    assert daily_loads(db, user.id) == {NOV[2]: 70.0}


def test_rows_with_only_old_load_do_not_count_as_recovery_data(db, user):
    first = _activity(db, user, NOV[2], 70.0)
    _activity(db, user, NOV[4], 70.0)
    update_daily_trends(db, user.id)  # writes load-only rows for Nov 2 and 3

    _delete(db, first)
    update_daily_trends(db, user.id)

    rows = _rows(db, user)
    assert sorted(rows) == [NOV[4]]
    assert _loads(rows[NOV[4]]) == (70.0, 1.7, 10.0)


def test_another_athletes_rows_are_never_touched(db, user):
    other = User(email="alex@example.com")
    db.add(other)
    db.commit()
    db.add(DailyMetric(user_id=other.id, date=NOV[2], training_load=50.0, fitness=1.2))
    db.commit()
    _activity(db, user, NOV[3], 70.0)

    update_daily_trends(db, user.id)

    rows = _rows(db, other)
    assert _loads(rows[NOV[2]]) == (50.0, 1.2, None)
