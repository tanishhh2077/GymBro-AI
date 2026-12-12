"""Splits: the time for each kilometre (runs, rides) or each 100 m (swims)."""

from collections.abc import Sequence
from dataclasses import dataclass

from app.metrics.streams import (
    Lap,
    Samples,
    check_samples,
    check_sport,
    distance_points,
    heart_rate,
    round_half_up,
    time_weighted_mean,
    timed_values,
)


@dataclass(frozen=True, slots=True)
class Split:
    """One split. The last one is usually shorter than a full split and is marked partial."""

    index: int  # 1 for the first kilometre (or 100 m), 2 for the second, ...
    distance_m: float  # metres covered in this split
    elapsed_s: float  # seconds the split took, stops included
    pace_s: float  # seconds per km, or per 100 m for swims (see pace_unit)
    pace_unit: str  # "s/km" or "s/100m"
    avg_hr: int | None  # average heart rate in bpm during the split, weighted by time
    partial: bool  # True for a final split shorter than a full one


def split_length_m(sport: str) -> float:
    """Length of one split in metres: 100 m for swims, 1 km for everything else."""
    return 100.0 if sport == "swim" else 1000.0


def compute_splits(samples: Samples, sport: str, laps: Sequence[Lap] | None = None) -> list[Split]:
    """Split the activity into kilometres (or 100 m for swims).

    The moment a boundary (1,000 m, 2,000 m, ...) is passed is found by
    straight-line interpolation between the two distance readings around it.
    A final shorter split is included, with ``partial=True``, when the
    activity does not end exactly on a boundary. Returns ``[]`` without
    distance data.
    """
    check_sport(sport)
    t = check_samples(samples)
    points = distance_points(samples, laps)
    if len(points) < 2:
        return []
    length = split_length_m(sport)
    unit = "s/100m" if sport == "swim" else "s/km"
    hr = heart_rate(samples)

    def make(index: int, start_t: float, end_t: float, distance: float, partial: bool) -> Split:
        elapsed = end_t - start_t
        avg = time_weighted_mean(timed_values(t, hr, start_t, end_t)) if hr else None
        return Split(
            index=index,
            distance_m=round(distance, 1),
            elapsed_s=round(elapsed, 1),
            pace_s=round(elapsed * length / distance, 1),
            pace_unit=unit,
            avg_hr=None if avg is None else round_half_up(avg),
            partial=partial,
        )

    splits = []
    start_t, start_d = points[0]
    end_d = points[-1][1]
    index = int(start_d // length) + 1
    seg = 0
    while index * length <= end_d:
        boundary = index * length
        while points[seg][1] < boundary:
            seg += 1
        (ta, da), (tb, db) = points[seg - 1], points[seg]  # da < boundary <= db
        cross_t = ta + (boundary - da) / (db - da) * (tb - ta)
        splits.append(make(index, start_t, cross_t, boundary - start_d, partial=False))
        start_t, start_d = cross_t, boundary
        index += 1
    if end_d > start_d:
        splits.append(make(index, start_t, points[-1][0], end_d - start_d, partial=True))
    return splits
