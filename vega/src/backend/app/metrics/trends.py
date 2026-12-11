"""Trends over many days: fitness, fatigue and form, and the weekly load cap.

All functions take ``daily_loads``: a mapping from a date to the total
training load of that day (the sum of its activities' loads). A day that is
not in the mapping had no training and counts as load 0. The earliest date
in the mapping is where the athlete's history starts; to mark an earlier
start of tracking, include that day with load 0.
"""

import datetime as dt
from collections.abc import Mapping
from dataclasses import dataclass

FITNESS_DAYS = 42
"""Time constant of fitness: a long, slow average of daily load (about six weeks)."""

FATIGUE_DAYS = 7
"""Time constant of fatigue: a short, fast average of daily load (about one week)."""

CAP_WEEKS = 4
"""Number of full weeks (Monday to Sunday) the weekly cap is based on."""

CAP_INCREASE = 1.10
"""With 4 full weeks of history, next week may be at most 110 % of their average."""

DailyLoads = Mapping[dt.date, float]


@dataclass(frozen=True, slots=True)
class DayTrend:
    """Fitness, fatigue and form at the end of one day, shown to one decimal."""

    day: dt.date
    load: float  # total training load of the day (0 on a rest day)
    fitness: float  # long-term average of daily load: what the athlete is used to
    fatigue: float  # short-term average of daily load: how tired they are now
    form: float  # fitness minus fatigue; negative means tired, positive means fresh


@dataclass(frozen=True, slots=True)
class LoadCap:
    """The highest training load the plan may give the athlete in one week."""

    week_start: dt.date  # Monday of the week the cap applies to
    cap: float | None  # the cap; None when there is no full week of history
    average_weekly_load: float | None  # average load of the full weeks used
    weeks_used: int  # full weeks of history behind the average, 0 to 4


def fitness_fatigue(daily_loads: DailyLoads, end: dt.date | None = None) -> list[DayTrend]:
    """Fitness, fatigue and form for every day from the first load to ``end``.

    Both are exponentially weighted averages of daily load that start at 0:
    every day, ``fitness += (load - fitness) / 42`` and
    ``fatigue += (load - fatigue) / 7``. Each day closes a share of the gap
    between the average and that day's load, like a thermostat moving a room
    toward the set temperature: fatigue moves fast, fitness slowly.
    ``end`` defaults to the last day with a load; days after the last load
    count as rest days. Values are rounded to one decimal, and form is the
    difference of the rounded values, so the three shown numbers always agree.
    """
    if not daily_loads:
        return []
    day = min(daily_loads)
    last = end if end is not None else max(daily_loads)
    fitness = fatigue = 0.0
    series = []
    while day <= last:
        load = float(daily_loads.get(day, 0.0))
        fitness += (load - fitness) / FITNESS_DAYS
        fatigue += (load - fatigue) / FATIGUE_DAYS
        fit, fat = round(fitness, 1), round(fatigue, 1)
        form = round(fit - fat, 1)
        series.append(DayTrend(day=day, load=load, fitness=fit, fatigue=fat, form=form))
        day += dt.timedelta(days=1)
    return series


def weekly_load(daily_loads: DailyLoads, week_start: dt.date) -> float:
    """Total load of the seven days starting on ``week_start``."""
    days = (week_start + dt.timedelta(days=i) for i in range(7))
    return round(sum(daily_loads.get(d, 0.0) for d in days), 1)


def weekly_load_cap(daily_loads: DailyLoads, week_start: dt.date) -> LoadCap:
    """The cap on next week's planned load, from the full weeks before it.

    The weeks used are the 4 Monday-to-Sunday weeks just before ``week_start``,
    keeping only those that lie entirely on or after the first day of the
    athlete's history (a week in which tracking started on a Wednesday is not
    a full week). A week without training inside the history counts as 0.

    - 4 full weeks: cap = 110 % of their average weekly load.
    - 1 to 3 full weeks: cap = their average, with no increase. With little
      history the average may not show what the athlete can handle, so the
      plan may hold the load steady but not raise it yet.
    - No full week: cap = None. There is nothing to base a cap on, and the
      plan must fall back to its own conservative starting week.

    Raises ValueError if ``week_start`` is not a Monday.
    """
    if week_start.weekday() != 0:
        raise ValueError(f"week_start must be a Monday, got {week_start:%A %Y-%m-%d}")
    history_start = min(daily_loads) if daily_loads else None
    mondays = [week_start - dt.timedelta(weeks=k) for k in range(CAP_WEEKS, 0, -1)]
    full = [m for m in mondays if history_start is not None and m >= history_start]
    if not full:
        return LoadCap(week_start=week_start, cap=None, average_weekly_load=None, weeks_used=0)
    average = sum(weekly_load(daily_loads, m) for m in full) / len(full)
    increase = CAP_INCREASE if len(full) == CAP_WEEKS else 1.0
    return LoadCap(
        week_start=week_start,
        cap=round(average * increase, 1),
        average_weekly_load=round(average, 1),
        weeks_used=len(full),
    )


def is_load_spike(daily_loads: DailyLoads, week_start: dt.date) -> bool | None:
    """Whether the week starting on ``week_start`` went over its own weekly cap.

    The cap is the one ``weekly_load_cap`` gives for that week, from the weeks
    before it. Returns None when that week has no cap (no full week before it).
    """
    cap = weekly_load_cap(daily_loads, week_start).cap
    if cap is None:
        return None
    return weekly_load(daily_loads, week_start) > cap
