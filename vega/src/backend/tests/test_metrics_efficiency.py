"""Tests for zone-2 efficiency and the plateau flag.

Zone-2 efficiency is metres per heartbeat: speed (m/s) / heart rate (bpm) * 60.
A kilometre in 300 s at 130 bpm: 1000/300/130*60 = 1.5385 m per beat. The
maximum heart rate is 200, so zone 2 is 120 bpm (included) to 140 bpm (not
included).
"""

import datetime as dt

import pytest

from app.metrics import (
    Plateau,
    SessionRecord,
    Zone2Effort,
    check_plateau,
    zone2_effort,
)

SUNDAY = dt.date(2026, 11, 29)
MAX_HR = 200


def _split(hr, pace=300.0, partial=False):
    return {
        "distance_m": 1000.0,
        "elapsed_s": pace,
        "pace_s": pace,
        "avg_hr": hr,
        "partial": partial,
    }


def _session(splits, sport="run", activity_id=1):
    return SessionRecord(
        activity_id=activity_id,
        day=SUNDAY,
        sport=sport,
        elapsed_s=sum(s["elapsed_s"] for s in splits),
        distance_m=sum(s["distance_m"] for s in splits),
        avg_hr=130,
        splits=splits,
    )


def test_efficiency_is_metres_per_heartbeat_in_zone_2():
    effort = zone2_effort(_session([_split(130)] * 10), MAX_HR)

    assert effort == Zone2Effort(
        activity_id=1, day=SUNDAY, sport="run", efficiency=1.5385, zone2_s=3000.0
    )


def test_only_splits_in_zone_2_count_and_its_lower_edge_is_included():
    # Five splits at 120 bpm (60 %, zone 2) and five at 140 (70 %, zone 3).
    effort = zone2_effort(_session([_split(120)] * 5 + [_split(140)] * 5), MAX_HR)

    assert effort.efficiency == pytest.approx(1.6667)  # 1000/300/120*60
    assert effort.zone2_s == 1500.0


@pytest.mark.parametrize(("zone2_splits", "counted"), [(3, False), (4, True)])
def test_a_session_needs_20_minutes_in_zone_2(zone2_splits, counted):
    splits = [_split(130)] * zone2_splits + [_split(150)] * 6  # 300 s each

    assert (zone2_effort(_session(splits), MAX_HR) is not None) is counted


def test_no_efficiency_for_unsteady_sessions_other_sports_or_missing_heart_rate():
    unsteady = [_split(130, pace=300)] * 5 + [_split(130, pace=340)] * 5  # 6.3 % from 320
    steady = [_split(130)] * 10

    assert zone2_effort(_session(unsteady), MAX_HR) is None
    assert zone2_effort(_session(steady, sport="swim"), MAX_HR) is None
    assert zone2_effort(_session(steady), None) is None
    assert zone2_effort(_session([_split(None)] * 10), MAX_HR) is None


def _efforts(*weeks, sport="ride"):
    """Two sessions a week (Tuesday and Saturday) at the given efficiencies.

    ``weeks`` run oldest first and the last one ends on SUNDAY.
    """
    efforts = []
    last_monday = SUNDAY - dt.timedelta(days=6)
    for k, values in enumerate(weeks):
        monday = last_monday - dt.timedelta(weeks=len(weeks) - 1 - k)
        for value, weekday in zip(values, (1, 5), strict=False):
            day = monday + dt.timedelta(days=weekday)
            efforts.append(Zone2Effort(len(efforts) + 1, day, sport, value, 3600.0))
    return efforts


RISING = ([1.00, 1.00], [1.00, 1.00], [1.02, 1.02], [1.02, 1.02])  # +2.0 % in 4 weeks


def test_a_plateau_is_flat_efficiency_after_a_rise():
    efforts = _efforts(*RISING, [1.03, 1.03], [1.03, 1.03], [1.035, 1.035], [1.035, 1.035])

    result = check_plateau(efforts, "ride", SUNDAY)

    assert result == Plateau(
        sport="ride",
        day=SUNDAY,
        sessions=8,
        first_half_efficiency=1.03,
        second_half_efficiency=1.035,
        change_pct=0.5,  # 0.005 / 1.03
        previous_change_pct=2.0,
        activity_ids=tuple(range(1, 17)),
        plateau=True,
    )


def test_still_rising_is_not_a_plateau():
    efforts = _efforts(*RISING, [1.03, 1.03], [1.03, 1.03], [1.05, 1.05], [1.05, 1.05])

    result = check_plateau(efforts, "ride", SUNDAY)

    assert (result.change_pct, result.plateau) == (1.9, False)


def test_flat_without_a_rise_before_is_not_a_plateau():
    flat = ([1.00, 1.00],) * 8

    result = check_plateau(_efforts(*flat), "ride", SUNDAY)

    assert (result.change_pct, result.previous_change_pct, result.plateau) == (0.0, 0.0, False)


@pytest.mark.parametrize(("second_half", "plateau"), [(1.01, True), (1.011, False)])
def test_flat_means_within_1_percent_inclusive(second_half, plateau):
    current = ([1.00, 1.00], [1.00, 1.00], [second_half] * 2, [second_half] * 2)
    before = ([0.97, 0.97], [0.97, 0.97], [0.99, 0.99], [0.99, 0.99])  # +2.1 %

    result = check_plateau(_efforts(*before, *current), "ride", SUNDAY)

    assert result.plateau is plateau


def test_a_rise_of_exactly_1_percent_before_is_not_enough():
    before = ([1.00, 1.00], [1.00, 1.00], [1.01, 1.01], [1.01, 1.01])
    current = ([1.01, 1.01],) * 4

    result = check_plateau(_efforts(*before, *current), "ride", SUNDAY)

    assert (result.previous_change_pct, result.plateau) == (1.0, False)


@pytest.mark.parametrize(("week_3", "measured"), [([1.035], False), ([1.035, 1.035], True)])
def test_the_four_weeks_need_6_sessions(week_3, measured):
    # 3 sessions in the first two weeks of the window, then 2 or 3 in the last two.
    current = ([1.03, 1.03], [1.03], week_3, [1.035])

    result = check_plateau(_efforts(*RISING, *current), "ride", SUNDAY)

    assert (result is not None) is measured


def test_each_half_of_the_window_needs_2_sessions():
    # 6 sessions, but only 1 in the first two weeks.
    current = ([], [1.03], [1.03, 1.03], [1.03, 1.03])
    efforts = _efforts(*RISING, *current) + [Zone2Effort(99, SUNDAY, "ride", 1.03, 3600.0)]

    assert check_plateau(efforts, "ride", SUNDAY) is None


def test_without_four_earlier_weeks_there_is_no_rise_to_compare_with():
    efforts = _efforts([1.03, 1.03], [1.03, 1.03], [1.035, 1.035], [1.035, 1.035])

    result = check_plateau(efforts, "ride", SUNDAY)

    assert (result.previous_change_pct, result.plateau) == (None, False)


def test_other_sports_are_left_out():
    efforts = _efforts(*RISING, *([1.03, 1.03],) * 4, sport="run")

    assert check_plateau(efforts, "ride", SUNDAY) is None
