"""Shared helpers for reading an activity's per-second samples.

The file parsers hand every activity to the metrics engine in one shape,
``samples: dict[str, list[float | None]]``:

- ``"t"`` (required): seconds since the activity started, never decreasing.
- Optional channels, left out when the file does not have them: ``"distance"``
  (cumulative metres), ``"lat"`` and ``"lon"`` (degrees), ``"altitude"`` (m),
  ``"hr"`` (beats per minute), ``"cadence"`` (per minute), ``"speed"`` (m/s) and
  ``"power"`` (watts). Every channel has one value per entry in ``"t"``.
- Any value except a time may be ``None``: the sensor had no reading then
  (a dropout). Dropouts are skipped; the engine never fills them in.

Laps, when the file has them, are a list of dicts with ``"start_t"`` (s),
``"elapsed_s"``, ``"distance_m"`` and, for swims, ``"strokes"``.

How time is counted: a reading holds from its own time until the next sample,
like a value written on a whiteboard that stays until someone writes the next
one. So in ``t = [0, 10, 40]``, the first reading covers 10 s and the second
covers 30 s; the last reading closes the activity and covers no time. If two
samples are more than ``PAUSE_GAP_S`` apart, the watch was paused or lost the
signal, and that stretch is not credited to any reading.
"""

import bisect
import math
from collections.abc import Iterator, Mapping, Sequence
from itertools import pairwise

Samples = Mapping[str, Sequence[float | None]]
Lap = Mapping[str, float | None]

SPORTS = ("run", "ride", "swim", "strength", "other")

PAUSE_GAP_S = 60.0
"""Samples more than this many seconds apart mean a paused or lost recording.

The gap still counts toward elapsed time, but no heart rate, zone, load or
moving time is credited for it, because nothing was measured during it.
"""

EARTH_RADIUS_M = 6_371_000.0
"""Mean radius of the Earth, used to turn GPS coordinates into metres."""


def check_sport(sport: str) -> None:
    """Raise ValueError unless ``sport`` is one of ``SPORTS``."""
    if sport not in SPORTS:
        raise ValueError(f"unknown sport {sport!r}; expected one of {SPORTS}")


def check_samples(samples: Samples) -> list[float]:
    """Check the input contract and return the time channel as floats.

    Raises ValueError when ``"t"`` is missing, has a ``None``, goes backwards,
    or when another channel has a different length.
    """
    if "t" not in samples:
        raise ValueError("samples need a 't' channel (seconds since the start)")
    t = samples["t"]
    if any(v is None for v in t):
        raise ValueError("every sample needs a time; 't' has a None")
    for name, values in samples.items():
        if len(values) != len(t):
            raise ValueError(f"channel {name!r} has {len(values)} values but 't' has {len(t)}")
    times = [float(v) for v in t if v is not None]
    if any(b < a for a, b in pairwise(times)):
        raise ValueError("'t' must never decrease")
    return times


def channel(samples: Samples, name: str) -> list[float | None] | None:
    """Return a channel's values, or None if it is missing or has no reading at all."""
    values = samples.get(name)
    if values is None or all(v is None for v in values):
        return None
    return [None if v is None else float(v) for v in values]


def heart_rate(samples: Samples) -> list[float | None] | None:
    """Return the heart-rate channel in bpm, with 0 bpm (sensor lost contact) as None."""
    hr = channel(samples, "hr")
    if hr is None:
        return None
    cleaned = [v if v is not None and v > 0 else None for v in hr]
    return None if all(v is None for v in cleaned) else cleaned


def timed_values(
    t: Sequence[float],
    values: Sequence[float | None],
    start: float = -math.inf,
    end: float = math.inf,
) -> Iterator[tuple[float, float]]:
    """Yield ``(value, seconds)`` for each stretch of time a reading covers.

    A reading covers the time until the next sample (see the module docstring).
    Dropouts and stretches longer than ``PAUSE_GAP_S`` are skipped. With
    ``start`` and ``end``, only the part of each stretch inside ``[start, end)``
    counts, which is how a split gets its share of a reading.
    """
    i = max(bisect.bisect_right(t, start) - 1, 0)
    while i < len(t) - 1 and t[i] < end:
        value, t0, t1 = values[i], t[i], t[i + 1]
        if value is not None and t1 - t0 <= PAUSE_GAP_S:
            seconds = min(t1, end) - max(t0, start)
            if seconds > 0:
                yield value, seconds
        i += 1


def time_weighted_mean(pairs: Iterator[tuple[float, float]]) -> float | None:
    """Average of ``(value, seconds)`` pairs, each value weighted by its seconds.

    Returns None when no time is covered (for example a one-sample activity).
    """
    total_s = weighted = 0.0
    for value, seconds in pairs:
        total_s += seconds
        weighted += value * seconds
    return weighted / total_s if total_s > 0 else None


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in metres between two GPS points given in degrees."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(a))


def distance_points(
    samples: Samples, laps: Sequence[Lap] | None = None
) -> list[tuple[float, float]]:
    """Known ``(time s, cumulative distance m)`` points, in time order.

    The distance comes from the first source the activity has:

    1. the ``"distance"`` channel (samples without a reading are skipped);
    2. GPS: the straight-line (great-circle) distance between consecutive known
       fixes, added up, starting at 0 at the first fix;
    3. laps: each lap adds a point at its start and its end, so a pool swim
       without per-second distance still has a distance over time.

    Distance never goes backwards: a reading lower than an earlier one (sensor
    noise) is raised to the highest distance so far. Returns ``[]`` when the
    activity has no distance at all. Between two points, distance is assumed
    to grow at a steady rate (straight-line interpolation).
    """
    t = check_samples(samples)
    points: list[tuple[float, float]] = []
    distance = channel(samples, "distance")
    lat, lon = channel(samples, "lat"), channel(samples, "lon")
    if distance is not None:
        points = [(ti, d) for ti, d in zip(t, distance, strict=True) if d is not None]
    elif lat is not None and lon is not None:
        fixes = [
            (ti, la, lo)
            for ti, la, lo in zip(t, lat, lon, strict=True)
            if la is not None and lo is not None
        ]
        total = 0.0
        for k, (ti, la, lo) in enumerate(fixes):
            if k > 0:
                _, prev_la, prev_lo = fixes[k - 1]
                total += haversine_m(prev_la, prev_lo, la, lo)
            points.append((ti, total))
    elif laps:
        total = 0.0
        for lap in sorted(laps, key=lambda lap: lap["start_t"] or 0.0):
            start = float(lap["start_t"] or 0.0)
            points.append((start, total))
            total += float(lap.get("distance_m") or 0.0)
            points.append((start + float(lap["elapsed_s"] or 0.0), total))

    highest = -math.inf
    monotone = []
    for ti, d in points:
        highest = max(highest, d)
        monotone.append((ti, highest))
    return monotone


def round_half_up(x: float) -> int:
    """Round to the nearest whole number, with .5 going up (152.5 -> 153)."""
    return math.floor(x + 0.5)
