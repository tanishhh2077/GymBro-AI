"""Parser for .gpx files (GPS Exchange Format 1.0 and 1.1).

Reads every ``<trkpt>`` of every track and segment, in file order. Routes (``<rte>``)
and waypoints (``<wpt>``) are plans, not recordings, so they are ignored. Heart rate,
cadence, speed and power come from ``<extensions>`` such as Garmin's
TrackPointExtension. GPX has no distance field, so distance is computed from the
positions, and GPX has no laps.
"""

from typing import Any
from xml.etree.ElementTree import Element

from app.parsers.common import ParsedActivity, build_activity, parse_time, to_float
from app.parsers.xml_utils import child, children, load_xml, local_name, text

# Words in the free-text <type> element, checked in this order.
_SPORT_KEYWORDS = (
    ("run", ("run",)),
    ("ride", ("cycl", "bik", "ride")),
    ("swim", ("swim",)),
    ("strength", ("strength", "weight")),
)

# Local names (lower case) of track point values -> sample channel.
_POINT_FIELDS = {
    "ele": "altitude",
    "hr": "hr",
    "cad": "cadence",
    "speed": "speed",
    "power": "power",
}


def parse_gpx(data: bytes) -> ParsedActivity:
    """Parse GPX bytes. See ``ParsedActivity`` for the result."""
    root = load_xml(data, root_name="gpx")
    track = child(root, "trk")
    name = text(child(track, "name")) or text(child(root, "metadata", "name"))
    points = [
        _read_point(element)
        for trk in children(root, "trk")
        for segment in children(trk, "trkseg")
        for element in children(segment, "trkpt")
    ]
    return build_activity(
        source_format="gpx",
        sport=_sport(text(child(track, "type"))),
        name=name,
        points=points,
        laps=None,
        warnings=[],
    )


def _sport(gpx_type: str | None) -> str:
    """Map the free-text ``<type>`` (e.g. "running", "road_biking") to a sport."""
    lowered = (gpx_type or "").lower()
    for sport, keywords in _SPORT_KEYWORDS:
        if any(word in lowered for word in keywords):
            return sport
    return "other"


def _read_point(element: Element) -> dict[str, Any]:
    """Raw values of one ``<trkpt>``; extension values are found at any depth."""
    values: dict[str, str | None] = {}
    for node in element.iter():
        values.setdefault(local_name(node).lower(), node.text)
    point: dict[str, Any] = {
        "time": parse_time(values.get("time")),
        "lat": to_float(element.get("lat")),
        "lon": to_float(element.get("lon")),
    }
    for field, channel in _POINT_FIELDS.items():
        point[channel] = to_float(values.get(field))
    return point
