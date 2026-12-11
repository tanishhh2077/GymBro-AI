"""The fast-start flag: a long run that starts faster than easy pace and then fades.

Starting a long run too fast is like spending most of a day's budget before
lunch: the athlete runs out of energy and the last part of the run is much
slower. The check compares the pace of each third of the run's distance with
the athlete's own easy pace, taken from their recent runs. It is computed when
it is needed (for example by the training log), from stored splits.
"""

import datetime as dt
import statistics
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from app.metrics.history import SessionRecord

LONG_RUN_MIN_S = 60 * 60
"""A long run lasts at least 60 minutes (elapsed time)..."""

LONG_RUN_WINDOW_DAYS = 7
"""...and is the athlete's longest run (by distance) in the 7 days ending on its day.

So an hour of intervals in a week that also has a longer Sunday run is not a
long run, and neither is a second, shorter long run a few days after the first.
"""

EASY_HR_PCT = 70
"""An easy run has an average heart rate below 70 % of maximum (zones 1 and 2)."""

EASY_WINDOW_DAYS = 28
"""Easy pace comes from the easy runs in the 28 days before the long run's day."""

EASY_MIN_RUNS = 3
"""Fewer easy runs than this is too little data for an easy pace."""

FAST_START_PCT = 5.0
"""Both parts of the flag use 5 %, inclusive, compared to one decimal.

The first third must be at least 5 % faster than easy pace, and the last third
at least 5 % slower than the first third.
"""


@dataclass(frozen=True, slots=True)
class EasyPace:
    """The athlete's easy pace and the runs it came from."""

    pace_s_per_km: float  # median pace of the easy runs, elapsed time / distance
    activity_ids: tuple[int, ...]  # the easy runs used, oldest first


@dataclass(frozen=True, slots=True)
class FastStart:
    """How one long run was paced, third by third, against the athlete's easy pace."""

    activity_id: int
    day: dt.date
    first_third_pace_s: float  # seconds per km over the first third of the distance
    middle_third_pace_s: float
    last_third_pace_s: float
    easy_pace_s: float  # seconds per km (see EasyPace)
    faster_than_easy_pct: float  # (easy - first) / easy * 100; positive means faster
    slower_than_first_pct: float  # (last - first) / first * 100; positive means slower
    easy_run_ids: tuple[int, ...]
    flagged: bool


def third_paces(splits: Sequence[Mapping[str, Any]]) -> tuple[float, float, float] | None:
    """Pace in seconds per km of each third of the distance, from the stored splits.

    Inside one split the pace is taken as even, so a third that ends part-way
    through a split gets that share of the split's time. Returns None without
    distance.
    """
    total = sum(float(split["distance_m"]) for split in splits)
    if total <= 0:
        return None
    third = total / 3
    times = [_time_at(splits, third * k) for k in range(4)]
    return tuple(round((b - a) / third * 1000, 1) for a, b in zip(times, times[1:], strict=False))


def _time_at(splits: Sequence[Mapping[str, Any]], distance: float) -> float:
    """Seconds from the start until ``distance`` metres, with even pace inside each split."""
    covered = elapsed = 0.0
    for split in splits:
        length, seconds = float(split["distance_m"]), float(split["elapsed_s"])
        if length > 0 and covered + length >= distance:
            return elapsed + (distance - covered) / length * seconds
        covered += length
        elapsed += seconds
    return elapsed


def _pace(session: SessionRecord) -> float | None:
    if not session.distance_m:
        return None
    return session.elapsed_s / session.distance_m * 1000


def is_long_run(run: SessionRecord, history: Sequence[SessionRecord]) -> bool:
    """Whether ``run`` is a long run (see ``LONG_RUN_MIN_S`` and ``LONG_RUN_WINDOW_DAYS``).

    ``history`` holds the athlete's other sessions (it may include ``run``). A
    run as long as another in the window still counts.
    """
    if run.sport != "run" or not run.distance_m or run.elapsed_s < LONG_RUN_MIN_S:
        return False
    first_day = run.day - dt.timedelta(days=LONG_RUN_WINDOW_DAYS - 1)
    return all(
        (other.distance_m or 0.0) <= run.distance_m
        for other in history
        if other.sport == "run"
        and other.activity_id != run.activity_id
        and first_day <= other.day <= run.day
    )


def easy_pace(
    history: Sequence[SessionRecord], day: dt.date, max_hr: float | None
) -> EasyPace | None:
    """The median pace of the easy runs in the ``EASY_WINDOW_DAYS`` days before ``day``.

    An easy run has distance, heart rate, and an average heart rate below
    ``EASY_HR_PCT`` % of ``max_hr``. Runs on ``day`` itself are left out. Returns
    None without a maximum heart rate or with fewer than ``EASY_MIN_RUNS`` easy runs.
    """
    if max_hr is None:
        return None
    first_day = day - dt.timedelta(days=EASY_WINDOW_DAYS)
    easy = sorted(
        (
            session
            for session in history
            if session.sport == "run"
            and first_day <= session.day < day
            and session.avg_hr is not None
            and session.avg_hr * 100 < max_hr * EASY_HR_PCT
            and _pace(session) is not None
        ),
        key=lambda session: (session.day, session.activity_id),
    )
    if len(easy) < EASY_MIN_RUNS:
        return None
    pace = statistics.median(_pace(session) for session in easy)
    return EasyPace(pace_s_per_km=round(pace, 1), activity_ids=tuple(s.activity_id for s in easy))


def check_fast_start(
    run: SessionRecord, history: Sequence[SessionRecord], max_hr: float | None
) -> FastStart | None:
    """The fast-start check of one run, or None when it does not apply.

    It applies to a long run (``is_long_run``) when the athlete has an easy pace
    (``easy_pace``) and the run has splits. Flagged when the first third is at
    least ``FAST_START_PCT`` % faster than easy pace and the last third at least
    ``FAST_START_PCT`` % slower than the first third.
    """
    if not is_long_run(run, history):
        return None
    easy = easy_pace(history, run.day, max_hr)
    thirds = third_paces(run.splits)
    if easy is None or thirds is None:
        return None
    first, middle, last = thirds
    faster = round((easy.pace_s_per_km - first) / easy.pace_s_per_km * 100, 1)
    slower = round((last - first) / first * 100, 1)
    return FastStart(
        activity_id=run.activity_id,
        day=run.day,
        first_third_pace_s=first,
        middle_third_pace_s=middle,
        last_third_pace_s=last,
        easy_pace_s=easy.pace_s_per_km,
        faster_than_easy_pct=faster,
        slower_than_first_pct=slower,
        easy_run_ids=easy.activity_ids,
        flagged=faster >= FAST_START_PCT and slower >= FAST_START_PCT,
    )
