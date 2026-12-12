"""Shared types and helpers for the activity file parsers.

Each format module (fit.py, gpx.py, tcx.py) only extracts raw values from its file. It
then hands them to ``build_activity``, which applies the rules that are the same for
every format: timing, missing channels, computed distance, warnings and the title.
"""

import math
import unicodedata
from dataclasses import dataclass
from datetime import UTC, datetime
from itertools import pairwise
from typing import Any


class ParseError(ValueError):
    """The uploaded file cannot be read. ``str(error)`` is a short message for the athlete."""


@dataclass(frozen=True)
class ParsedActivity:
    """One recorded activity, in the same shape whatever the file format.

    - ``sport``: "run", "ride", "swim", "strength" or "other".
    - ``name``: cleaned title from the file (untrusted text, at most 200 characters).
    - ``started_at``: time of the first track point, timezone-aware UTC.
    - ``source_format``: "fit", "gpx" or "tcx".
    - ``samples``: channel name -> list of readings, all lists the same length.
      ``"t"`` (seconds since ``started_at``, non-decreasing) is always present.
      Optional channels, left out entirely when the file has none of them:
      ``"distance"`` (cumulative m), ``"lat"``, ``"lon"`` (degrees), ``"altitude"`` (m),
      ``"hr"`` (beats per minute), ``"cadence"`` (per minute, as the device recorded it),
      ``"speed"`` (m/s), ``"power"`` (W). A single missing reading is ``None``.
    - ``laps``: ``None`` when the file has no laps, otherwise dicts with ``"start_t"``
      (s since ``started_at``), ``"elapsed_s"`` (s), ``"distance_m"`` (m) and, for swims
      when the file records it, ``"strokes"``. Rests are kept as laps with distance 0.
      A FIT pool swim with lengths but no laps gets one lap per length.
    - ``warnings``: short notes for the import screen, such as "No heart rate in file".
    """

    sport: str
    name: str
    started_at: datetime
    source_format: str
    samples: dict[str, list[float | None]]
    laps: list[dict] | None
    warnings: list[str]


# Optional sample channels, in the order they appear in ``ParsedActivity.samples``.
CHANNELS = ("distance", "lat", "lon", "altitude", "hr", "cadence", "speed", "power")

# Title used when the file has none, by sport.
DEFAULT_NAMES = {
    "run": "Run",
    "ride": "Ride",
    "swim": "Swim",
    "strength": "Strength",
    "other": "Activity",
}

EARTH_RADIUS_M = 6_371_000.0

MAX_NAME_LENGTH = 200

# Unicode categories removed from titles: Cc are control characters (BEL, ESC, DEL, C1
# controls) and Cf are invisible format characters (zero-width spaces, text-direction
# overrides) that can hide or reorder text.
_HIDDEN_CATEGORIES = {"Cc", "Cf"}


def to_float(value: Any) -> float | None:
    """Read a number from text or a number; ``None`` when missing, invalid, NaN or infinite."""
    if value is None:
        return None
    try:
        number = float(value.strip() if isinstance(value, str) else value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def parse_time(text: str | None) -> datetime | None:
    """Read an ISO 8601 time such as "2026-11-29T07:00:00Z" as UTC.

    A time without a zone is taken as UTC (GPX and TCX both store UTC). Returns ``None``
    when the text is missing or not a time.
    """
    if not text:
        return None
    try:
        moment = datetime.fromisoformat(text.strip())
        if moment.tzinfo is None:
            return moment.replace(tzinfo=UTC)
        return moment.astimezone(UTC)
    except (ValueError, OverflowError):
        # OverflowError: a valid time that falls outside years 1-9999 once moved to UTC.
        return None


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in metres between two points given in degrees."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = phi2 - phi1
    d_lambda = math.radians(lon2 - lon1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(min(1.0, a)))


def distance_from_positions(
    lats: list[float | None], lons: list[float | None]
) -> list[float | None]:
    """Cumulative distance in metres, summed point to point with the haversine formula.

    Used when a file has GPS positions but no distance readings. Distance starts at 0 at
    the first point with a position. A point without a position gets ``None``; the gap is
    then counted on the next point that has one.
    """
    distances: list[float | None] = []
    total = 0.0
    previous: tuple[float, float] | None = None
    for lat, lon in zip(lats, lons, strict=True):
        if lat is None or lon is None:
            distances.append(None)
            continue
        if previous is not None:
            total += haversine_m(previous[0], previous[1], lat, lon)
        previous = (lat, lon)
        distances.append(total)
    return distances


def build_activity(
    *,
    source_format: str,
    sport: str,
    name: str | None,
    points: list[dict[str, Any]],
    laps: list[dict[str, Any]] | None,
    warnings: list[str],
) -> ParsedActivity:
    """Turn the raw values read from one file into a ``ParsedActivity``.

    ``points`` holds one dict per track point: ``"time"`` (aware datetime or ``None``)
    plus any of ``CHANNELS`` (float or ``None``). ``laps`` holds dicts with ``"start"``
    (datetime or ``None``), ``"elapsed_s"``, ``"distance_m"`` and optionally ``"strokes"``.

    Odd input is handled, not rejected, where the data is still usable:

    - Points without a time cannot be placed on the time axis, so they are dropped
      (with a warning). A file with no timed points at all, such as a planned route, is
      rejected.
    - Points out of time order (a device clock jump, files merged by hand) are sorted by
      time, keeping the file order for equal times (with a warning).
    - A position outside -90..90 latitude or -180..180 longitude is treated as missing.
    """
    warnings = list(warnings)
    timed = [p for p in points if p.get("time") is not None]
    if not timed:
        raise ParseError("No recorded track points in file")
    if len(timed) < len(points):
        warnings.append("Some track points had no time and were skipped")
    if any(later["time"] < earlier["time"] for earlier, later in pairwise(timed)):
        timed.sort(key=lambda p: p["time"])
        warnings.append("Some track points were out of order and have been sorted")
    points = [_with_valid_position(p) for p in timed]

    started_at = points[0]["time"]
    samples: dict[str, list[float | None]] = {
        "t": [(p["time"] - started_at).total_seconds() for p in points]
    }
    for channel in CHANNELS:
        values = [p.get(channel) for p in points]
        if any(v is not None for v in values):
            samples[channel] = values

    if "distance" not in samples and "lat" in samples and "lon" in samples:
        samples["distance"] = distance_from_positions(samples["lat"], samples["lon"])

    if "hr" not in samples:
        warnings.append("No heart rate in file")

    return ParsedActivity(
        sport=sport,
        name=clean_name(name) or DEFAULT_NAMES[sport],
        started_at=started_at,
        source_format=source_format,
        samples=samples,
        laps=_relative_laps(laps, started_at),
        warnings=warnings,
    )


def clean_name(raw: str | None) -> str:
    """Make an activity title from the file safe to store, show and quote to the coach.

    The title is untrusted: it later reaches an AI prompt (marked as data there). This
    removes control and invisible format characters, turns every run of whitespace
    (including newlines) into one space, and keeps at most 200 characters. Returns ""
    when nothing is left, so the caller can use a default title.
    """
    if not raw:
        return ""
    kept = (
        " " if char.isspace() else char
        for char in raw
        if char.isspace() or unicodedata.category(char) not in _HIDDEN_CATEGORIES
    )
    collapsed = " ".join("".join(kept).split())
    return collapsed[:MAX_NAME_LENGTH].rstrip()


def _with_valid_position(point: dict[str, Any]) -> dict[str, Any]:
    """Return ``point`` with lat/lon set to ``None`` unless both are present and possible."""
    lat, lon = point.get("lat"), point.get("lon")
    if lat is not None and lon is not None and -90 <= lat <= 90 and -180 <= lon <= 180:
        return point
    return {**point, "lat": None, "lon": None}


def _relative_laps(laps: list[dict[str, Any]] | None, started_at: datetime) -> list[dict] | None:
    """Express each lap's start as seconds since ``started_at`` (the first track point).

    Devices often open the first lap a moment before the first point is recorded. Such a
    lap starts at 0 rather than at a negative time, so every ``start_t`` is >= 0.
    """
    if not laps:
        return None
    result = []
    for lap in laps:
        start = lap.get("start")
        entry = {
            "start_t": max(0.0, (start - started_at).total_seconds()) if start else None,
            "elapsed_s": lap.get("elapsed_s"),
            "distance_m": lap.get("distance_m"),
        }
        if lap.get("strokes") is not None:
            entry["strokes"] = lap["strokes"]
        result.append(entry)
    return result
