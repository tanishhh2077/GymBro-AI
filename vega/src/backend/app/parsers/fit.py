"""Parser for .fit files (Garmin's binary activity format), using ``fitdecode``.

A FIT file is a list of typed *messages*. This parser reads:

- ``file_id``: the file type; only "activity" files are accepted (not courses or
  planned workouts).
- ``record``: one per track point; time, position (stored as "semicircles", converted
  to degrees), distance, altitude, heart rate, cadence, speed and power.
- ``session`` (or, if missing, ``sport``): the sport. A multisport file such as a
  triathlon, whose sessions have different sports, becomes "other".
- ``lap``: laps, kept even when their distance is 0 (a rest in a pool swim). For swims,
  strokes come from the lap, or are summed from the pool ``length`` messages that start
  inside the lap when the lap does not record them.
- ``length``: for a pool swim with lengths but no ``lap`` messages, one lap per length,
  so swim files with any lap or length data always have laps.
- ``workout`` and ``sport``: the title (planned workout name, else sport profile name).
"""

import io
from collections import defaultdict
from datetime import datetime, timedelta
from typing import Any

import fitdecode

from app.parsers.common import ParsedActivity, ParseError, build_activity, to_float

_WANTED_MESSAGES = {"file_id", "record", "session", "sport", "lap", "length", "workout"}

# FIT sport names (as fitdecode reports them) -> sport. Strength is a sub-sport.
_SPORTS = {"running": "run", "cycling": "ride", "swimming": "swim"}

# A FIT "semicircle" is 180 / 2**31 degrees: a full circle fits a signed 32-bit int.
_DEGREES_PER_SEMICIRCLE = 180 / 2**31


def parse_fit(data: bytes) -> ParsedActivity:
    """Parse FIT bytes. See ``ParsedActivity`` for the result."""
    messages = _read_messages(data)
    file_type = messages["file_id"][0].get("type") if messages["file_id"] else None
    if file_type is not None and file_type != "activity":
        raise ParseError("Not an activity file")

    sport = _sport(messages)
    return build_activity(
        source_format="fit",
        sport=sport,
        name=_name(messages),
        points=[_read_record(record) for record in messages["record"]],
        laps=_laps(messages, sport),
        warnings=[],
    )


def _read_messages(data: bytes) -> dict[str, list[dict[str, Any]]]:
    """Decode the messages this parser uses into plain dicts of field name -> value.

    The CRC (the file's checksum) is checked, so a file that was changed or cut short
    is rejected instead of half-read. The decoder can fail in many ways on hostile
    bytes, so any error raised while decoding becomes a ``ParseError``; only decoding
    runs inside the ``try`` block.
    """
    messages: dict[str, list[dict[str, Any]]] = defaultdict(list)
    try:
        # CRC errors raise; ErrorHandling.IGNORE only relaxes checks on developer fields
        # (extra fields added by watch apps), which are often loosely described.
        with fitdecode.FitReader(
            io.BytesIO(data),
            check_crc=fitdecode.CrcCheck.RAISE,
            error_handling=fitdecode.ErrorHandling.IGNORE,
        ) as fit:
            for frame in fit:
                if frame.frame_type == fitdecode.FIT_FRAME_DATA and frame.name in _WANTED_MESSAGES:
                    messages[frame.name].append({f.name: f.value for f in frame.fields})
    except fitdecode.FitHeaderError as error:
        raise ParseError("Not an activity file") from error
    except Exception as error:
        raise ParseError("The file is damaged or incomplete") from error
    return messages


def _sport(messages: dict[str, list[dict[str, Any]]]) -> str:
    """Sport of the sessions (else of the ``sport`` message); "other" if they disagree."""
    sessions = messages["session"] or messages["sport"][:1]
    sports = {_map_sport(m.get("sport"), m.get("sub_sport")) for m in sessions}
    return sports.pop() if len(sports) == 1 else "other"


def _map_sport(fit_sport: Any, fit_sub_sport: Any) -> str:
    if fit_sub_sport == "strength_training":
        return "strength"
    return _SPORTS.get(fit_sport, "other")


def _name(messages: dict[str, list[dict[str, Any]]]) -> str | None:
    """Planned workout name, else the sport profile name (e.g. "Trail Run"), else None."""
    for message_name, field in (("workout", "wkt_name"), ("sport", "name")):
        for message in messages[message_name]:
            value = message.get(field)
            if isinstance(value, str) and value.strip():
                return value
    return None


def _read_record(record: dict[str, Any]) -> dict[str, Any]:
    """Raw values of one ``record`` message, in the units of ``ParsedActivity``."""
    return {
        "time": _as_time(record.get("timestamp")),
        "lat": _degrees(record.get("position_lat")),
        "lon": _degrees(record.get("position_long")),
        "distance": to_float(record.get("distance")),
        "altitude": to_float(_first_present(record, "enhanced_altitude", "altitude")),
        "hr": to_float(record.get("heart_rate")),
        "cadence": to_float(record.get("cadence")),
        "speed": to_float(_first_present(record, "enhanced_speed", "speed")),
        "power": to_float(record.get("power")),
    }


def _laps(messages: dict[str, list[dict[str, Any]]], sport: str) -> list[dict[str, Any]]:
    """Laps from ``lap`` messages, else from pool ``length`` messages, else an empty list."""
    if not messages["lap"]:
        return _laps_from_lengths(messages)
    laps = []
    for lap in messages["lap"]:
        start = _as_time(lap.get("start_time"))
        elapsed = to_float(lap.get("total_elapsed_time"))
        entry: dict[str, Any] = {
            "start": start,
            "elapsed_s": elapsed,
            "distance_m": to_float(lap.get("total_distance")),
        }
        if sport == "swim":
            strokes = _as_count(lap.get("total_strokes"))
            if strokes is None and start is not None and elapsed is not None:
                strokes = _strokes_from_lengths(messages["length"], start, elapsed)
            entry["strokes"] = strokes
        laps.append(entry)
    return laps


def _laps_from_lengths(messages: dict[str, list[dict[str, Any]]]) -> list[dict[str, Any]]:
    """One lap per pool length, for swim files that record lengths but no laps.

    An active length covers one pool length (the session's ``pool_length``, in m). An
    idle length is a rest: it becomes a lap with distance 0, so that moving time can
    leave it out.
    """
    pool_length = next(
        (to_float(s["pool_length"]) for s in messages["session"] if s.get("pool_length")),
        None,
    )
    return [
        {
            "start": _as_time(length.get("start_time")),
            "elapsed_s": to_float(length.get("total_elapsed_time")),
            "distance_m": 0.0 if length.get("length_type") == "idle" else pool_length,
            "strokes": _as_count(length.get("total_strokes")),
        }
        for length in messages["length"]
    ]


def _strokes_from_lengths(
    lengths: list[dict[str, Any]], start: datetime, elapsed_s: float
) -> int | None:
    """Total strokes of the pool lengths that start within one lap, or None if unknown."""
    end = start + timedelta(seconds=elapsed_s)
    strokes = [
        count
        for length in lengths
        if (count := _as_count(length.get("total_strokes"))) is not None
        and (length_start := _as_time(length.get("start_time"))) is not None
        and start <= length_start < end
    ]
    return sum(strokes) if strokes else None


def _first_present(message: dict[str, Any], *fields: str) -> Any:
    """Value of the first field that is present and valid (newer "enhanced" fields first)."""
    for field in fields:
        if message.get(field) is not None:
            return message[field]
    return None


def _degrees(semicircles: Any) -> float | None:
    value = to_float(semicircles)
    return None if value is None else value * _DEGREES_PER_SEMICIRCLE


def _as_count(value: Any) -> int | None:
    """A whole-number count, or None. FIT allows array fields; an array is not a count."""
    return value if isinstance(value, int) else None


def _as_time(value: Any) -> datetime | None:
    """fitdecode gives UTC datetimes; anything else (a device-relative time) is unusable."""
    return value if isinstance(value, datetime) else None
