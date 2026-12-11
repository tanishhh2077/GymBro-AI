"""The per-second stream of an activity, made ready for charts and the map.

Two things happen to the stored samples before they leave the server:

- Downsampling: a long activity has tens of thousands of samples; a chart
  needs about a thousand. Whole samples are picked at even steps, so every
  channel keeps the same indexes (the heart rate at index 10 belongs to the
  time at index 10).
- Privacy: an activity usually starts and ends at home or at work. The GPS
  position (lat and lon) of every sample within the first and the last 200 m
  of distance is removed, so the map never shows those places. A session of
  400 m or less has no GPS left at all.
"""

import bisect
from collections.abc import Sequence
from typing import Any

from app.metrics.streams import Lap, Samples, check_samples, distance_points

MAX_POINTS = 1000
"""At most this many samples go to the browser."""

HIDDEN_END_M = 200.0
"""GPS is removed within this many metres of the start and of the end of the distance."""


def downsample_indexes(count: int, limit: int = MAX_POINTS) -> list[int]:
    """Indexes of at most ``limit`` samples out of ``count``, evenly spread.

    The first and the last sample are always kept, so a chart still starts
    and ends where the activity did.
    """
    if count <= limit:
        return list(range(count))
    return [round(k * (count - 1) / (limit - 1)) for k in range(limit)]


def distance_by_sample(samples: Samples, laps: Sequence[Lap] | None = None) -> list[float | None]:
    """Cumulative distance in metres at every sample, to one decimal.

    The distance is the one the metrics engine uses (``streams.distance_points``),
    interpolated in a straight line between known points. A sample before the
    first known distance or after the last one gets None.
    """
    t = check_samples(samples)
    points = distance_points(samples, laps)
    if not points:
        return [None] * len(t)
    times = [p[0] for p in points]
    result: list[float | None] = []
    for ti in t:
        i = bisect.bisect_right(times, ti) - 1
        if i < 0 or (i == len(points) - 1 and ti > times[-1]):
            result.append(None)
        elif i == len(points) - 1 or times[i + 1] == times[i]:
            result.append(round(points[i][1], 1))
        else:
            (ta, da), (tb, db) = points[i], points[i + 1]
            result.append(round(da + (ti - ta) / (tb - ta) * (db - da), 1))
    return result


def gps_visible(distance: Sequence[float | None], total_m: float) -> list[bool]:
    """Whether each sample's GPS position may be shown.

    Shown only when its distance is more than ``HIDDEN_END_M`` from the start
    and from ``total_m``. A sample exactly 200 m from either end, or one with an
    unknown distance, is hidden.
    """
    low, high = HIDDEN_END_M, total_m - HIDDEN_END_M
    return [d is not None and low < d < high for d in distance]


def chart_stream(
    samples: Samples, laps: Sequence[Lap] | None, limit: int = MAX_POINTS
) -> dict[str, list[Any]]:
    """The samples for charts and the map: at most ``limit`` of them, ends of the route hidden.

    Returns the same channels as the stored samples, all with the same length,
    plus ``"distance"`` (cumulative metres, see ``distance_by_sample``) when the
    activity has any distance. In ``"lat"`` and ``"lon"`` a hidden position is None.
    """
    t = check_samples(samples)
    distance = distance_by_sample(samples, laps)
    known = [d for d in distance if d is not None]
    channels: dict[str, Sequence[Any]] = dict(samples)
    if known:
        channels["distance"] = distance
    if "lat" in channels or "lon" in channels:
        visible = gps_visible(distance, max(known) if known else 0.0)
        for name in ("lat", "lon"):
            if name in channels:
                channels[name] = [
                    v if shown else None for v, shown in zip(channels[name], visible, strict=True)
                ]
    indexes = downsample_indexes(len(t), limit)
    return {name: [values[i] for i in indexes] for name, values in channels.items()}
