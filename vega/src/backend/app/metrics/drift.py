"""Heart-rate drift, and the rule for a steady session.

Heart-rate drift (also called aerobic decoupling) is how much the heart has to
work harder for the same speed as a session goes on. Efficiency here is speed
divided by heart rate, like the distance a car covers per litre of fuel: if
the second half of a run covers less ground per heartbeat than the first, the
athlete's aerobic base is struggling with that session's length or heat. The
drift is computed when an activity is imported (it needs the per-second
samples) and stored in ``activities.metrics["hr_drift"]``.
"""

import statistics
from collections.abc import Sequence
from dataclasses import dataclass

from app.metrics.splits import compute_splits
from app.metrics.streams import (
    Lap,
    Samples,
    check_samples,
    check_sport,
    distance_points,
    heart_rate,
    time_weighted_mean,
    timed_values,
)

STEADY_SPREAD_PCT = 5.0
"""A steady session keeps every full split within this many % of its median split pace.

The pace of a split is its seconds per kilometre, stops included. Intervals,
tempo runs with a warm-up, and runs that start fast and fade all have splits
further than 5 % from the median, so they are not steady. A run at an even easy
pace stays within about 2 %.
"""

DRIFT_MIN_S = 45 * 60
"""Drift is measured only on sessions that last at least 45 minutes (elapsed time).

Drift takes time to show; on a shorter session the difference between the
halves is mostly the heart rate still rising at the start.
"""

DRIFT_FLAG_PCT = 5.0
"""Drift over 5 % (as shown, to one decimal) is flagged; exactly 5.0 % is not."""

DRIFT_SPORTS = ("run", "ride")
"""Swims are left out: pool pace includes rests at the wall and wrist heart rate
under water is unreliable. Strength and other sessions have no pace."""


@dataclass(frozen=True, slots=True)
class HrDrift:
    """Heart-rate drift of one steady session, comparing the two halves of its distance."""

    drift_pct: float  # % less ground per heartbeat in the second half; negative means less work
    first_half_speed_ms: float  # average speed in the first half of the distance, m/s
    second_half_speed_ms: float
    first_half_hr: float  # average heart rate in bpm, weighted by time
    second_half_hr: float
    flagged: bool  # drift_pct over DRIFT_FLAG_PCT


def pace_spread_pct(paces: Sequence[float]) -> float | None:
    """The largest gap, in % of the median, between one split's pace and the median pace.

    ``paces`` are the paces of the full splits (partial last split left out).
    Returns None when there are no paces. Rounded to one decimal.
    """
    if not paces:
        return None
    median = statistics.median(paces)
    return round(max(abs(p - median) for p in paces) / median * 100, 1)


def is_steady(paces: Sequence[float]) -> bool:
    """Whether a session's full splits are all within ``STEADY_SPREAD_PCT`` of their median.

    Needs at least two full splits: one split says nothing about how even the
    pacing was.
    """
    if len(paces) < 2:
        return False
    spread = pace_spread_pct(paces)
    return spread is not None and spread <= STEADY_SPREAD_PCT


def heart_rate_drift(
    samples: Samples, sport: str, laps: Sequence[Lap] | None = None
) -> HrDrift | None:
    """Heart-rate drift of a steady run or ride of 45 minutes or more.

    The distance is cut in two equal halves; the moment the halfway distance is
    passed is found by straight-line interpolation (as for splits). For each
    half, efficiency is its average speed (distance / elapsed time) divided by
    its average heart rate (weighted by time, dropouts skipped). Drift is
    ``(first - second) / first * 100``: positive when the second half covered
    less ground per heartbeat.

    Returns None when drift does not apply: another sport, shorter than
    ``DRIFT_MIN_S``, no heart rate or distance, or not steady (see ``is_steady``).
    """
    check_sport(sport)
    t = check_samples(samples)
    if sport not in DRIFT_SPORTS or not t or t[-1] - t[0] < DRIFT_MIN_S:
        return None
    hr = heart_rate(samples)
    points = distance_points(samples, laps)
    if hr is None or len(points) < 2:
        return None
    paces = [split.pace_s for split in compute_splits(samples, sport, laps) if not split.partial]
    if not is_steady(paces):
        return None

    (start_t, start_d), (end_t, end_d) = points[0], points[-1]
    half_d = (start_d + end_d) / 2
    half_t = _time_at(points, half_d)
    first_hr = time_weighted_mean(timed_values(t, hr, start_t, half_t))
    second_hr = time_weighted_mean(timed_values(t, hr, half_t, end_t))
    if first_hr is None or second_hr is None or half_t <= start_t or end_t <= half_t:
        return None
    first_speed = (half_d - start_d) / (half_t - start_t)
    second_speed = (end_d - half_d) / (end_t - half_t)
    first_eff, second_eff = first_speed / first_hr, second_speed / second_hr
    drift = round((first_eff - second_eff) / first_eff * 100, 1)
    return HrDrift(
        drift_pct=drift,
        first_half_speed_ms=round(first_speed, 2),
        second_half_speed_ms=round(second_speed, 2),
        first_half_hr=round(first_hr, 1),
        second_half_hr=round(second_hr, 1),
        flagged=drift > DRIFT_FLAG_PCT,
    )


def _time_at(points: Sequence[tuple[float, float]], distance: float) -> float:
    """The moment ``distance`` is first reached, interpolated between two known points."""
    for (ta, da), (tb, db) in zip(points, points[1:], strict=False):
        if db >= distance:
            if db == da:
                return ta
            return ta + (distance - da) / (db - da) * (tb - ta)
    return points[-1][0]
