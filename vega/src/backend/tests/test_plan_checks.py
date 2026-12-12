"""The weekly plan's limits, checks and rule-based fallback: pure functions, no database."""

import datetime as dt
import itertools
from dataclasses import replace

import pytest

from app.coach.fallback_plan import build_fallback
from app.coach.insight import InsightOutput
from app.coach.plan import PlanOutput
from app.coach.plan_checks import (
    WEEKDAYS,
    GoalInput,
    PlanLimits,
    Workout,
    check_plan,
    loads_up_to,
    next_monday,
    plan_limits,
    session_minutes,
)
from app.coach.structured import api_schema

MONDAY = dt.date(2026, 12, 7)
DATES = tuple(MONDAY + dt.timedelta(days=i) for i in range(7))


def goal(**fields) -> GoalInput:
    values = {"sport": "run", "days_per_week": 4, "available_days": None, "event_date": None}
    values.update(fields)
    return GoalInput(**values)


def weeks_of(load_per_week: float, weeks: int = 4) -> dict[dt.date, float]:
    """``weeks`` full weeks before MONDAY, the whole week's load on its Monday."""
    first = MONDAY - dt.timedelta(weeks=weeks)
    return {first + dt.timedelta(weeks=k): load_per_week for k in range(weeks)}


def limits(**fields) -> PlanLimits:
    base = plan_limits(goal(), weeks_of(300), [60], MONDAY)
    return replace(base, **fields)


def day(i: int, intensity: str = "easy", minutes: int = 40, sport: str | None = "run") -> Workout:
    if intensity == "rest":
        sport, minutes = None, 0
    return Workout(DATES[i], sport, intensity, "t", minutes, "d", "r")


def week(*days: Workout) -> list[Workout]:
    """The given days, and rest on every other date."""
    given = {w.date: w for w in days}
    return [given.get(d) or day(i, "rest") for i, d in enumerate(DATES)]


def result(workouts, lim=None) -> dict[str, tuple[bool, str]]:
    return {c.name: (c.passed, c.detail) for c in check_plan(workouts, lim or limits())}


# ------------------------------------------------------------------------- limits


def test_history_cap():
    lim = plan_limits(goal(), weeks_of(300), [], MONDAY)
    assert (lim.cap, lim.cap_source, lim.cap_note) == (330.0, "history", None)


@pytest.mark.parametrize("loads", [{}, weeks_of(0)])
def test_starting_week(loads):
    lim = plan_limits(goal(days_per_week=3), loads, [], MONDAY)
    assert (lim.cap, lim.cap_source, lim.cap_note) == (180, "starting_week", "starting week")


def test_small_history_cap_is_raised_to_the_floor():
    assert plan_limits(goal(), weeks_of(3), [], MONDAY).cap == 25


@pytest.mark.parametrize(
    ("offset", "note"),
    [(1, "taper"), (9, "taper"), (10, "taper"), (16, "taper"), (17, None), (0, "recovery")],
)
def test_taper_edges(offset, note):
    lim = plan_limits(
        goal(event_date=MONDAY + dt.timedelta(days=offset)), weeks_of(300), [], MONDAY
    )
    assert lim.cap_note == note
    assert lim.cap == (198.0 if note else 330.0)
    assert lim.days_to_event == offset


@pytest.mark.parametrize(("offset", "recovery"), [(-1, True), (-7, True), (-8, False)])
def test_recovery_week(offset, recovery):
    lim = plan_limits(
        goal(event_date=MONDAY + dt.timedelta(days=offset)), weeks_of(300), [], MONDAY
    )
    assert (lim.cap_note == "recovery") is recovery
    assert lim.cap == (198.0 if recovery else 330.0)
    assert (lim.event is None) is (not recovery)


def test_taper_may_go_under_the_floor():
    lim = plan_limits(goal(event_date=MONDAY + dt.timedelta(days=3)), weeks_of(3), [], MONDAY)
    assert lim.cap == 15.0


@pytest.mark.parametrize(
    ("sessions", "expected"), [([10 / 60], 20), ([60], 90), ([90], 135), ([300], 300), ([], 60)]
)
def test_max_session_limit(sessions, expected):
    assert plan_limits(goal(), {}, sessions, MONDAY).max_session_min == expected


def test_available_days():
    lim = plan_limits(goal(available_days=["mon", "wed", "fri"]), {}, [], MONDAY)
    assert lim.allowed_dates == (DATES[0], DATES[2], DATES[4])
    assert lim.max_training_days == 3


def test_week_start_must_be_a_monday():
    with pytest.raises(ValueError):
        plan_limits(goal(), {}, [], MONDAY + dt.timedelta(days=1))


@pytest.mark.parametrize(
    ("moving", "elapsed", "minutes"), [(3300, 3600, 55), (0, 3600, 60), (None, 3600, 60)]
)
def test_session_minutes(moving, elapsed, minutes):
    assert session_minutes(moving, elapsed) == minutes


def test_loads_up_to():
    today = dt.date(2026, 12, 3)
    loads = {today - dt.timedelta(days=1): 1.0, today: 2.0, today + dt.timedelta(days=1): 3.0}
    assert loads_up_to(loads, today) == {today - dt.timedelta(days=1): 1.0, today: 2.0}


@pytest.mark.parametrize(
    ("today", "monday"),
    [
        (dt.date(2026, 12, 3), MONDAY),
        (dt.date(2026, 11, 30), MONDAY),
        (dt.date(2026, 12, 6), MONDAY),
    ],
)
def test_next_monday(today, monday):
    assert next_monday(today) == monday


@pytest.mark.parametrize("model", [PlanOutput, InsightOutput])
def test_api_schema_has_no_unsupported_limits(model):
    text = str(api_schema(model))
    for key in ("maxLength", "maxItems", "'minimum'", "'maximum'"):
        assert key not in text
    assert "additionalProperties" in text


# ------------------------------------------------------------------------- checks


def test_a_good_week_passes_every_check():
    workouts = week(day(0), day(2), day(4, "hard"), day(6, minutes=60))
    checks = check_plan(workouts, limits())
    assert [c.name for c in checks] == [
        "dates",
        "rest_shape",
        "available_days",
        "rest_days",
        "load_cap",
        "hard_back_to_back",
        "long_session",
        "max_session",
        "goal_sport",
    ]
    assert all(c.passed for c in checks), checks
    assert result(workouts)["dates"][1] == "7 days, Mon Dec 7 to Sun Dec 13"


def test_dates():
    six = week(day(0))[:6]
    assert result(six)["dates"][0] is False
    shifted = [replace(w, date=w.date + dt.timedelta(days=1)) for w in week(day(0))]
    assert result(shifted)["dates"][0] is False


@pytest.mark.parametrize(
    "bad",
    [
        Workout(DATES[1], None, "rest", "t", 30, "d", "r"),
        Workout(DATES[1], "run", "rest", "t", 0, "d", "r"),
        Workout(DATES[1], None, "easy", "t", 30, "d", "r"),
        Workout(DATES[1], "run", "easy", "t", 0, "d", "r"),
    ],
)
def test_rest_shape(bad):
    assert result(week(day(0), bad))["rest_shape"][0] is False


def test_available_days_check():
    lim = limits(allowed_dates=(DATES[0], DATES[2]))
    assert result(week(day(0), day(2)), lim)["available_days"] == (True, "trains only on Mon, Wed")
    assert result(week(day(0), day(1)), lim)["available_days"] == (
        False,
        "Tue is not an available day",
    )


def test_rest_days_check():
    lim = limits(max_training_days=2)
    assert result(week(day(0), day(2)), lim)["rest_days"] == (True, "2 training days, at most 2")
    assert result(week(day(0), day(2), day(4)), lim)["rest_days"] == (
        False,
        "3 training days, at most 2",
    )


def test_over_the_cap():
    workouts = [day(i, "hard", 120) for i in range(7)]
    assert result(workouts)["load_cap"] == (False, "2352 of 330")


def test_float_sum_at_the_cap_passes():
    # 3 × 16.8 is 50.400000000000006 in floats.
    workouts = week(day(0, minutes=21), day(2, minutes=21), day(4, minutes=21))
    assert result(workouts, limits(cap=50.4))["load_cap"] == (True, "50.4 of 50.4")


def test_load_cap_detail_names_the_note():
    assert result(week(day(0)), limits(cap_note="taper"))["load_cap"][1] == "32 of 330 (taper)"


def test_hard_back_to_back():
    assert result(week(day(1, "hard"), day(2, "hard")))["hard_back_to_back"] == (
        False,
        "Tue and Wed both hard",
    )
    assert result(week(day(1, "hard"), day(3, "hard")))["hard_back_to_back"][0] is True


def test_long_session():
    four = week(day(0, minutes=30), day(2, minutes=30), day(4, minutes=30), day(6, minutes=90))
    assert result(four)["long_session"] == (False, "longest 90 of 180 min (50%), at most 35%")
    three = week(day(0, minutes=20), day(2, minutes=20), day(4, minutes=60))
    assert result(three)["long_session"] == (True, "not checked with 3 training days")
    edge = week(day(0, minutes=35), day(2, minutes=35), day(4, minutes=30))  # 3 days: unchecked
    assert result(edge)["long_session"][0] is True


def test_long_session_exactly_35_percent_passes():
    # 35 of 100 minutes.
    four = week(day(0, minutes=35), day(2, minutes=22), day(4, minutes=22), day(6, minutes=21))
    assert result(four)["long_session"][0] is True


def test_max_session():
    assert result(week(day(0, minutes=91)), limits(max_session_min=90))["max_session"] == (
        False,
        "longest 91 min, at most 90",
    )


def test_goal_sport():
    run_goal = limits(goal_sport="run")
    two_and_two = week(day(0), day(2), day(4, sport="ride"), day(6, sport="ride"))
    assert result(two_and_two, run_goal)["goal_sport"] == (True, "2 of 4 sessions are runs")
    one_of_four = week(day(0), day(2, sport="ride"), day(4, sport="ride"), day(6, sport="ride"))
    assert result(one_of_four, run_goal)["goal_sport"] == (
        False,
        "1 of 4 sessions are runs, at least 2",
    )
    tri = limits(goal_sport="triathlon")
    assert result(week(day(0, sport="swim")), tri)["goal_sport"][0] is True
    assert result(week(day(0, sport="swim"), day(2, sport="swim")), tri)["goal_sport"][0] is False
    assert result(week(day(0, sport="swim"), day(2, sport="ride")), tri)["goal_sport"][0] is True
    general = limits(goal_sport="general")
    assert result(week(day(0, sport="strength")), general)["goal_sport"][0] is True
    assert result(week(), run_goal)["goal_sport"][0] is True


def test_details_never_contain_workout_text():
    marker = "INJECTED"
    workouts = [
        Workout(
            d,
            "run" if i % 2 == 0 else None,
            "hard" if i % 2 == 0 else "rest",
            marker,
            120 if i % 2 == 0 else 0,
            marker,
            marker,
        )
        for i, d in enumerate(DATES)
    ]
    for check in check_plan(workouts, limits()):
        assert marker not in check.detail


# ----------------------------------------------------------------------- fallback


def _subsets():
    yield None
    for size in range(1, 8):
        yield from (list(c) for c in itertools.combinations(WEEKDAYS, size))


def test_fallback_always_passes():
    checked = 0
    for available in _subsets():
        allowed = 7 if available is None else len(available)
        for days_per_week in range(1, allowed + 1):
            for sport in ("run", "ride", "swim", "triathlon", "general"):
                base = plan_limits(
                    goal(sport=sport, days_per_week=days_per_week, available_days=available),
                    {},
                    [],
                    MONDAY,
                )
                for cap in (15, 15.6, 25, 26, 100, 400, 2000):
                    for max_session in (20, 21, 60, 200, 300):
                        lim = replace(base, cap=cap, max_session_min=max_session)
                        _, workouts = build_fallback(lim)
                        checks = check_plan(workouts, lim)
                        assert all(c.passed for c in checks), (lim, checks)
                        checked += 1
    assert checked > 10_000


def test_fallback_with_a_tiny_cap_is_all_rest():
    _, workouts = build_fallback(limits(cap=15))
    assert all(w.intensity == "rest" for w in workouts)
    summary, _ = build_fallback(limits(cap=15.6))
    assert "15.6" in summary
