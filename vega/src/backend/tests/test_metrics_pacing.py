"""Tests for the fast-start flag: long runs, easy pace and the pace of each third.

The athlete's maximum heart rate is 200 in every test, so an easy run (average
heart rate under 70 % of maximum) is one under 140 bpm.
"""

import datetime as dt

import pytest

from app.metrics import (
    EasyPace,
    FastStart,
    SessionRecord,
    check_fast_start,
    easy_pace,
    is_long_run,
    third_paces,
)

SUNDAY = dt.date(2026, 11, 29)
MAX_HR = 200


def _splits(*paces, km_each=1.0):
    """Full kilometre splits at the given paces in seconds per kilometre."""
    return [
        {"distance_m": 1000 * km_each, "elapsed_s": p * km_each, "pace_s": p, "partial": False}
        for p in paces
    ]


def _run(activity_id, day, paces, avg_hr=130, sport="run"):
    splits = _splits(*paces)
    return SessionRecord(
        activity_id=activity_id,
        day=day,
        sport=sport,
        elapsed_s=sum(s["elapsed_s"] for s in splits),
        distance_m=sum(s["distance_m"] for s in splits),
        avg_hr=avg_hr,
        splits=splits,
    )


def _easy_runs(pace=330.0, days_before=(3, 5, 10)):
    """Three easy 6 km runs (130 bpm) in the 28 days before SUNDAY."""
    return [
        _run(100 + i, SUNDAY - dt.timedelta(days=d), [pace] * 6) for i, d in enumerate(days_before)
    ]


def _long_run(first, middle, last, activity_id=1):
    """A 12 km run: 4 km at each of the three paces (at least 3,600 s for these tests)."""
    return _run(activity_id, SUNDAY, [first] * 4 + [middle] * 4 + [last] * 4, avg_hr=140)


def test_thirds_follow_the_distance_even_when_splits_do_not_line_up():
    # 1,500 m: a 1 km split at 300 s/km, then a partial 500 m at 360 s/km (180 s).
    # Each third is 500 m: 150 s, 150 s and 180 s.
    splits = _splits(300) + [
        {"distance_m": 500.0, "elapsed_s": 180.0, "pace_s": 360.0, "partial": True}
    ]

    assert third_paces(splits) == (300.0, 300.0, 360.0)
    assert third_paces([]) is None


def test_easy_pace_is_the_median_of_easy_runs_in_the_28_days_before():
    runs = _easy_runs(days_before=(3, 5, 10)) + [
        _run(200, SUNDAY - dt.timedelta(days=4), [340] * 6),  # easy too, slower
        _run(201, SUNDAY - dt.timedelta(days=6), [280] * 6, avg_hr=140),  # 70 %: not easy
        _run(202, SUNDAY - dt.timedelta(days=29), [400] * 6),  # too long ago
        _run(203, SUNDAY, [400] * 6),  # the same day: not before
        _run(204, SUNDAY - dt.timedelta(days=2), [100] * 6, sport="ride"),
    ]

    assert easy_pace(runs, SUNDAY, MAX_HR) == EasyPace(
        pace_s_per_km=330.0,
        activity_ids=(102, 101, 200, 100),  # oldest first
    )


def test_easy_pace_needs_three_easy_runs_and_a_maximum_heart_rate():
    assert easy_pace(_easy_runs(days_before=(3, 5)), SUNDAY, MAX_HR) is None
    assert easy_pace(_easy_runs(), SUNDAY, None) is None


def test_a_long_run_is_at_least_an_hour_and_the_longest_run_of_the_last_7_days():
    long_run = _long_run(330, 330, 330)  # 12 km, 66 min
    longer_earlier = _run(2, SUNDAY - dt.timedelta(days=6), [330] * 13)
    longer_but_a_week_ago = _run(3, SUNDAY - dt.timedelta(days=7), [330] * 13)
    just_under_an_hour = _run(4, SUNDAY, [299.9] * 12)  # 3,598.8 s

    assert is_long_run(long_run, [long_run]) is True
    assert is_long_run(long_run, [long_run, longer_earlier]) is False
    assert is_long_run(long_run, [long_run, longer_but_a_week_ago]) is True
    assert is_long_run(just_under_an_hour, [just_under_an_hour]) is False


def test_a_fast_start_is_flagged_with_the_numbers_behind_it():
    run = _long_run(300, 330, 360)

    result = check_fast_start(run, [run, *_easy_runs()], MAX_HR)

    assert result == FastStart(
        activity_id=1,
        day=SUNDAY,
        first_third_pace_s=300.0,
        middle_third_pace_s=330.0,
        last_third_pace_s=360.0,
        easy_pace_s=330.0,
        faster_than_easy_pct=9.1,  # (330 - 300) / 330
        slower_than_first_pct=20.0,  # (360 - 300) / 300
        easy_run_ids=(102, 101, 100),
        flagged=True,
    )


def test_exactly_5_percent_on_both_counts_is_flagged():
    # Easy pace 320: a first third at 304 is 5.0 % faster, a last third at 319.2 is
    # 5.0 % slower than 304.
    run = _long_run(304, 312, 319.2)

    result = check_fast_start(run, [run, *_easy_runs(pace=320)], MAX_HR)

    assert (result.faster_than_easy_pct, result.slower_than_first_pct) == (5.0, 5.0)
    assert result.flagged is True


@pytest.mark.parametrize(
    ("paces", "why"),
    [((304.4, 330, 360), "first third only 4.9 % faster"), ((300, 310, 314.7), "4.9 % fade")],
)
def test_just_under_5_percent_on_either_count_is_not_flagged(paces, why):
    run = _long_run(*paces)

    result = check_fast_start(run, [run, *_easy_runs(pace=320)], MAX_HR)

    assert result.flagged is False, why


def test_no_check_without_a_long_run_or_an_easy_pace():
    short = _run(1, SUNDAY, [300] * 4 + [330] * 4 + [355] * 3)  # 11 km in 3,585 s
    run = _long_run(300, 330, 360)

    assert check_fast_start(short, [short, *_easy_runs()], MAX_HR) is None
    assert check_fast_start(run, [run, *_easy_runs(days_before=(3, 5))], MAX_HR) is None
    assert check_fast_start(run, [run, *_easy_runs()], None) is None
