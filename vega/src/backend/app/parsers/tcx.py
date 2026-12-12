"""Parser for .tcx files (Garmin Training Center XML, TrainingCenterDatabase v2).

Reads the first ``<Activity>``: its ``Sport`` attribute, its laps, and the
``<Trackpoint>`` elements inside them. Speed, power and running cadence come from the
ActivityExtension v2 ``<TPX>`` element. The title comes from the workout plan name
(``Training/Plan/Name``) when there is one. ``<Notes>`` is free text that could carry
instructions for the coach, so it is deliberately not read.
"""

from typing import Any
from xml.etree.ElementTree import Element

from app.parsers.common import (
    ParsedActivity,
    ParseError,
    build_activity,
    parse_time,
    to_float,
)
from app.parsers.xml_utils import child, children, load_xml, text

# The TCX schema allows only these three values for Activity/@Sport.
_SPORTS = {"Running": "run", "Biking": "ride", "Other": "other"}


def parse_tcx(data: bytes) -> ParsedActivity:
    """Parse TCX bytes. See ``ParsedActivity`` for the result."""
    root = load_xml(data, root_name="TrainingCenterDatabase")
    activities = children(child(root, "Activities"), "Activity")
    if not activities:
        # For example a TCX course (a planned route) rather than a recording.
        raise ParseError("Not an activity file")
    warnings = []
    if len(activities) > 1:
        warnings.append(
            f"The file has {len(activities)} activities; only the first was imported"
        )
    activity = activities[0]

    laps = []
    points = []
    for lap in children(activity, "Lap"):
        laps.append(
            {
                "start": parse_time(lap.get("StartTime")),
                "elapsed_s": to_float(text(child(lap, "TotalTimeSeconds"))),
                "distance_m": to_float(text(child(lap, "DistanceMeters"))),
            }
        )
        for track in children(lap, "Track"):
            points.extend(_read_point(p) for p in children(track, "Trackpoint"))

    return build_activity(
        source_format="tcx",
        sport=_SPORTS.get(activity.get("Sport", ""), "other"),
        name=text(child(activity, "Training", "Plan", "Name")),
        points=points,
        laps=laps,
        warnings=warnings,
    )


def _read_point(trackpoint: Element) -> dict[str, Any]:
    """Raw values of one ``<Trackpoint>``."""
    tpx = child(trackpoint, "Extensions", "TPX")
    cadence = text(child(trackpoint, "Cadence")) or text(child(tpx, "RunCadence"))
    return {
        "time": parse_time(text(child(trackpoint, "Time"))),
        "lat": to_float(text(child(trackpoint, "Position", "LatitudeDegrees"))),
        "lon": to_float(text(child(trackpoint, "Position", "LongitudeDegrees"))),
        "altitude": to_float(text(child(trackpoint, "AltitudeMeters"))),
        "distance": to_float(text(child(trackpoint, "DistanceMeters"))),
        "hr": to_float(text(child(trackpoint, "HeartRateBpm", "Value"))),
        "cadence": to_float(cadence),
        "speed": to_float(text(child(tpx, "Speed"))),
        "power": to_float(text(child(tpx, "Watts"))),
    }
