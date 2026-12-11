"""Best efforts within one activity, and which of them are new personal records."""

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass

from app.metrics.streams import Lap, Samples, distance_points

BEST_EFFORT_DISTANCES_M = (1000.0, 5000.0, 10000.0)
"""Distances, in metres, that get a best effort by default: 1 km, 5 km and 10 km."""


@dataclass(frozen=True, slots=True)
class BestEffort:
    """The fastest stretch of an activity that covers a given distance."""

    distance_m: float  # the distance, for example 1000.0 for 1 km
    elapsed_s: float  # seconds the fastest stretch took
    start_t: float  # when that stretch began, in seconds since the activity start


@dataclass(frozen=True, slots=True)
class PersonalRecord:
    """A best effort faster than every earlier one at the same distance."""

    distance_m: float
    elapsed_s: float  # the new record
    previous_s: float | None  # the old record; None if this is the first effort
    improvement_s: float | None  # seconds faster than the old record


def best_efforts(
    samples: Samples,
    laps: Sequence[Lap] | None = None,
    distances_m: Iterable[float] = BEST_EFFORT_DISTANCES_M,
) -> list[BestEffort]:
    """Fastest time over each distance within the activity, for the distances it covers.

    Distance between two readings is interpolated in a straight line, so an
    effort can start or end between samples. Returns ``[]`` without distance.
    """
    points = distance_points(samples, laps)
    efforts = []
    for length in distances_m:
        found = _fastest(points, length)
        if found is not None:
            seconds, start_t = found
            efforts.append(
                BestEffort(
                    distance_m=length, elapsed_s=round(seconds, 1), start_t=round(start_t, 1)
                )
            )
    return efforts


def _fastest(points: Sequence[tuple[float, float]], length: float) -> tuple[float, float] | None:
    """``(seconds, start time)`` of the fastest stretch covering ``length`` metres.

    Between readings the distance grows in a straight line, so the fastest
    stretch either ends on a reading or starts on one. The first search tries
    every reading as the end. The second runs the same search on the activity
    played backwards (time and distance negated), where "ends on a reading"
    means "starts on a reading" in the real activity.
    """
    forward = _fastest_ending_on_a_point(points, length)
    mirrored = [(-t, -d) for t, d in reversed(points)]
    backward = _fastest_ending_on_a_point(mirrored, length)
    if backward is not None:
        seconds, mirrored_start = backward
        # The mirrored stretch runs from -end to -start of the real one.
        backward = (seconds, -mirrored_start - seconds)
    candidates = [c for c in (forward, backward) if c is not None]
    return min(candidates, key=lambda c: c[0]) if candidates else None


def _fastest_ending_on_a_point(
    points: Sequence[tuple[float, float]], length: float
) -> tuple[float, float] | None:
    """``(seconds, start time)`` of the fastest stretch of ``length`` metres ending on a point."""
    if not points:
        return None
    best = None
    i = 0
    for t_end, d_end in points:
        target = d_end - length
        if target < points[0][1]:
            continue
        while points[i + 1][1] <= target:
            i += 1
        (ta, da), (tb, db) = points[i], points[i + 1]  # da <= target < db
        t_start = ta + (target - da) / (db - da) * (tb - ta)
        if best is None or t_end - t_start < best[0]:
            best = (t_end - t_start, t_start)
    return best


def new_records(
    efforts: Iterable[BestEffort], previous_best_s: Mapping[float, float]
) -> list[PersonalRecord]:
    """The efforts that beat the athlete's earlier best at the same distance.

    ``previous_best_s`` maps a distance in metres to the fastest earlier time in
    seconds (for the same sport). The first effort at a distance is a record;
    equalling a record is not.
    """
    records = []
    for effort in efforts:
        previous = previous_best_s.get(effort.distance_m)
        if previous is None or effort.elapsed_s < previous:
            improvement = None if previous is None else round(previous - effort.elapsed_s, 1)
            records.append(
                PersonalRecord(
                    distance_m=effort.distance_m,
                    elapsed_s=effort.elapsed_s,
                    previous_s=previous,
                    improvement_s=improvement,
                )
            )
    return records
