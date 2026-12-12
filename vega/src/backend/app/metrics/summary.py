"""The summary numbers of one activity, as stored on the ``activities`` table."""

from collections.abc import Sequence
from dataclasses import dataclass
from itertools import pairwise

from app.metrics.streams import (
    Lap,
    Samples,
    channel,
    check_samples,
    check_sport,
    distance_points,
    heart_rate,
    round_half_up,
    time_weighted_mean,
    timed_values,
)

MOVING_SPEED_MS = {"run": 0.5, "ride": 1.0, "swim": 0.2, "strength": 0.5, "other": 0.5}
"""Slowest speed, in m/s, that still counts as moving, per sport.

0.5 m/s (1.8 km/h) is slower than any walk but faster than the drift of a GPS
watch standing still. On a bike, below 1 m/s (3.6 km/h) the rider has all but
stopped. Swimmers can be slow (0.5 m/s is 3:20 per 100 m), so a swim only
counts as stopped below 0.2 m/s.
"""

ELEVATION_NOISE_M = 3.0
"""Altitude changes smaller than this (in metres) are treated as sensor noise.

A climb counts once the altitude has risen this much above the lowest point
before it; from then on every metre up counts, until the altitude falls this
much below the top of the climb.
"""


@dataclass(frozen=True, slots=True)
class ActivitySummary:
    """Summary of one activity. A number is None when the file lacks the data for it."""

    elapsed_s: int  # seconds from the first sample to the last, pauses included
    moving_s: int | None  # seconds spent moving (stops and pauses left out)
    distance_m: float | None  # total distance in metres
    elevation_gain_m: float | None  # metres climbed, noise below ELEVATION_NOISE_M ignored
    avg_hr: int | None  # average heart rate in bpm, weighted by time
    max_hr: int | None  # highest heart-rate reading in bpm
    avg_cadence: float | None  # average cadence per minute, zero readings left out
    avg_power_w: float | None  # average power in watts, zero readings kept


def summarize(samples: Samples, sport: str, laps: Sequence[Lap] | None = None) -> ActivitySummary:
    """Compute the summary numbers of one activity from its samples (and laps, if any).

    Raises ValueError if the samples break the input contract (see ``streams``)
    or the sport is unknown.
    """
    check_sport(sport)
    t = check_samples(samples)
    elapsed = t[-1] - t[0] if t else 0.0

    points = distance_points(samples, laps)
    moving = moving_time_s(samples, sport, laps)

    hr = heart_rate(samples)
    avg_hr = time_weighted_mean(timed_values(t, hr)) if hr else None
    max_hr = max(v for v in hr if v is not None) if hr else None

    cadence = channel(samples, "cadence")
    if cadence is not None:
        # Zero cadence means coasting or standing; the average is while pedalling or running.
        cadence = [v if v else None for v in cadence]
    power = channel(samples, "power")
    altitude = channel(samples, "altitude")

    return ActivitySummary(
        elapsed_s=round_half_up(elapsed),
        moving_s=None if moving is None else round_half_up(moving),
        distance_m=_round1(points[-1][1]) if points else None,
        elevation_gain_m=_round1(elevation_gain_m(altitude)) if altitude else None,
        avg_hr=None if avg_hr is None else round_half_up(avg_hr),
        max_hr=None if max_hr is None else round_half_up(max_hr),
        avg_cadence=_round1(time_weighted_mean(timed_values(t, cadence))) if cadence else None,
        avg_power_w=_round1(time_weighted_mean(timed_values(t, power))) if power else None,
    )


def moving_time_s(samples: Samples, sport: str, laps: Sequence[Lap] | None = None) -> float | None:
    """Seconds spent moving, or None when the activity has nothing to tell it by.

    - A swim with laps: the time of every lap that covered distance. Pool
      watches record each rest at the wall as a lap with no distance.
    - Otherwise, with a distance (from the distance channel, GPS or laps): the
      time between consecutive known distance readings whose average speed is
      at least ``MOVING_SPEED_MS`` for the sport. Across a dropout this uses
      the readings on either side of it.
    - Otherwise, with a speed channel: the time each speed reading covers when
      it is at least ``MOVING_SPEED_MS``.
    - Otherwise (for example a strength session): None.
    """
    check_sport(sport)
    t = check_samples(samples)
    threshold = MOVING_SPEED_MS[sport]
    if sport == "swim" and laps:
        return float(sum(lap["elapsed_s"] or 0.0 for lap in laps if lap.get("distance_m")))
    points = distance_points(samples, laps)
    if points:
        return sum(
            t1 - t0
            for (t0, d0), (t1, d1) in pairwise(points)
            if t1 > t0 and (d1 - d0) / (t1 - t0) >= threshold
        )
    speed = channel(samples, "speed")
    if speed is not None:
        return sum(seconds for v, seconds in timed_values(t, speed) if v >= threshold)
    return None


def elevation_gain_m(altitude: Sequence[float | None]) -> float:
    """Metres climbed, ignoring wobbles smaller than ``ELEVATION_NOISE_M``.

    Dropouts are skipped. Each climb is counted from the lowest point before
    it to its top, once it has risen at least the noise threshold.
    """
    known = [a for a in altitude if a is not None]
    if not known:
        return 0.0
    gain = 0.0
    low = high = known[0]
    climbing = False
    for a in known[1:]:
        if climbing:
            if a > high:
                gain += a - high
                high = a
            elif a <= high - ELEVATION_NOISE_M:
                climbing, low = False, a
        elif a < low:
            low = a
        elif a >= low + ELEVATION_NOISE_M:
            climbing, high = True, a
            gain += a - low
    return gain


def _round1(x: float | None) -> float | None:
    return None if x is None else round(x, 1)
