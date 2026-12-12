"""Tests for fitness, fatigue and form, the weekly load cap and the load-spike flag."""

import datetime as dt

import pytest

from app.metrics import (
    DayTrend,
    LoadCap,
    fitness_fatigue,
    is_load_spike,
    weekly_load,
    weekly_load_cap,
)

D0 = dt.date(2026, 11, 2)


def _day(n):
    return D0 + dt.timedelta(days=n)


def test_fitness_and_fatigue_move_toward_each_days_load_and_rest_days_count_as_zero():
    # fitness += (load - fitness) / 42, fatigue += (load - fatigue) / 7, from 0:
    # day 0, load 70: fitness 1.667, fatigue 10.0
    # day 1, rest:    fitness 1.627, fatigue 8.571
    # day 2, load 70: fitness 3.255, fatigue 17.347
    # Shown to one decimal; form is fitness minus fatigue as shown.
    series = fitness_fatigue({_day(0): 70.0, _day(2): 70.0})

    assert series == [
        DayTrend(day=_day(0), load=70.0, fitness=1.7, fatigue=10.0, form=-8.3),
        DayTrend(day=_day(1), load=0.0, fitness=1.6, fatigue=8.6, form=-7.0),
        DayTrend(day=_day(2), load=70.0, fitness=3.3, fatigue=17.3, form=-14.0),
    ]


def test_the_series_runs_on_to_the_end_date_with_no_load():
    series = fitness_fatigue({_day(0): 42.0}, end=_day(2))

    assert [(d.day, d.load) for d in series] == [(_day(0), 42.0), (_day(1), 0.0), (_day(2), 0.0)]
    assert series[0].fitness == 1.0  # 42 / 42
    assert series[0].fatigue == 6.0  # 42 / 7


def test_no_series_without_loads_or_with_an_end_before_the_first_day():
    assert fitness_fatigue({}) == []
    assert fitness_fatigue({_day(5): 50.0}, end=_day(4)) == []


# Weekly loads from the training-log mock-up, for the 12 weeks starting Monday
# Sep 7, 2026: 100 on each Monday and the rest on the Sunday.
MOCKUP_WEEKS = [280, 300, 315, 250, 320, 335, 350, 270, 340, 345, 350, 412]
FIRST_MONDAY = dt.date(2026, 9, 7)


def _mockup_loads():
    loads = {}
    for week, total in enumerate(MOCKUP_WEEKS):
        monday = FIRST_MONDAY + dt.timedelta(weeks=week)
        loads[monday] = 100.0
        loads[monday + dt.timedelta(days=6)] = total - 100.0
    return loads


def test_weekly_load_adds_up_monday_to_sunday():
    assert weekly_load(_mockup_loads(), dt.date(2026, 11, 23)) == 412.0


def test_cap_is_110_percent_of_the_last_four_full_weeks():
    # Weeks of Nov 2, 9, 16 and 23: (340 + 345 + 350 + 412) / 4 = 361.75; 1.1 * 361.75 = 397.9.
    cap = weekly_load_cap(_mockup_loads(), dt.date(2026, 11, 30))

    assert cap == LoadCap(
        week_start=dt.date(2026, 11, 30), cap=397.9, average_weekly_load=361.8, weeks_used=4
    )


def test_a_week_without_training_inside_the_history_counts_as_zero():
    # History starts Monday Nov 2. Weeks: 300, nothing, 300, 400: average 250, cap 275.
    loads = {
        dt.date(2026, 11, 2): 300.0,
        dt.date(2026, 11, 16): 300.0,
        dt.date(2026, 11, 23): 400.0,
    }

    assert weekly_load_cap(loads, dt.date(2026, 11, 30)).cap == 275.0


def test_with_fewer_than_four_full_weeks_the_cap_is_the_average_with_no_increase():
    # History starts Monday Nov 16: two full weeks, 350 and 412, average 381.
    loads = {d: v for d, v in _mockup_loads().items() if d >= dt.date(2026, 11, 16)}

    cap = weekly_load_cap(loads, dt.date(2026, 11, 30))

    assert cap == LoadCap(
        week_start=dt.date(2026, 11, 30), cap=381.0, average_weekly_load=381.0, weeks_used=2
    )


def test_a_week_in_which_history_started_midweek_is_not_a_full_week():
    # History starts Wednesday Nov 18, so only the week of Nov 23 (412) is full.
    loads = {
        dt.date(2026, 11, 18): 100.0,
        dt.date(2026, 11, 22): 250.0,
        dt.date(2026, 11, 24): 100.0,
        dt.date(2026, 11, 29): 312.0,
    }

    cap = weekly_load_cap(loads, dt.date(2026, 11, 30))

    assert (cap.cap, cap.weeks_used) == (412.0, 1)


def test_no_cap_without_a_full_week_of_history():
    loads = {dt.date(2026, 11, 25): 80.0}

    assert weekly_load_cap(loads, dt.date(2026, 11, 30)) == LoadCap(
        week_start=dt.date(2026, 11, 30), cap=None, average_weekly_load=None, weeks_used=0
    )
    assert weekly_load_cap({}, dt.date(2026, 11, 30)).cap is None


def test_the_cap_is_for_a_week_starting_on_a_monday():
    with pytest.raises(ValueError):
        weekly_load_cap(_mockup_loads(), dt.date(2026, 12, 1))


def test_a_week_above_its_cap_is_a_load_spike():
    # Week of Nov 23: 412. Cap from Oct 26 to Nov 22: 1.1 * (270 + 340 + 345 + 350) / 4 = 358.9.
    assert is_load_spike(_mockup_loads(), dt.date(2026, 11, 23)) is True


def test_a_week_under_its_cap_is_not_a_load_spike():
    # Week of Nov 16: 350. Cap from Oct 19 to Nov 15: 1.1 * (350 + 270 + 340 + 345) / 4 = 358.9.
    assert is_load_spike(_mockup_loads(), dt.date(2026, 11, 16)) is False


def test_no_spike_verdict_without_history_for_a_cap():
    assert is_load_spike(_mockup_loads(), FIRST_MONDAY) is None
