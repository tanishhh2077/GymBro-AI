"""Builders for small synthetic GPX and TCX documents used by the parser tests.

No real personal data: names, places and times are invented.
"""


def make_gpx(trkpts: str, *, name: str | None = "Test", sport: str | None = "running") -> bytes:
    """Wrap ``<trkpt>`` elements in a GPX 1.1 document with one track."""
    name_xml = f"<name>{name}</name>" if name is not None else ""
    type_xml = f"<type>{sport}</type>" if sport is not None else ""
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<gpx version="1.1" creator="Vega tests" xmlns="http://www.topografix.com/GPX/1/1"'
        ' xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v2">'
        f"<trk>{name_xml}{type_xml}<trkseg>{trkpts}</trkseg></trk></gpx>"
    ).encode()


def gpx_point(time: str | None, lat: float = 43.07, lon: float = -89.4, extra: str = "") -> str:
    """One ``<trkpt>``; ``extra`` is inserted inside it (e.g. ``<extensions>``)."""
    time_xml = f"<time>{time}</time>" if time is not None else ""
    return f'<trkpt lat="{lat}" lon="{lon}">{time_xml}{extra}</trkpt>'


def gpx_hr(bpm: str | int) -> str:
    """Garmin TrackPointExtension holding one heart-rate reading."""
    return (
        "<extensions><gpxtpx:TrackPointExtension>"
        f"<gpxtpx:hr>{bpm}</gpxtpx:hr>"
        "</gpxtpx:TrackPointExtension></extensions>"
    )


def make_tcx(laps: str, *, sport: str | None = "Running", after_laps: str = "") -> bytes:
    """Wrap ``<Lap>`` elements in a TCX v2 document with one activity."""
    sport_attr = f' Sport="{sport}"' if sport is not None else ""
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        "<TrainingCenterDatabase"
        ' xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"'
        ' xmlns:ns3="http://www.garmin.com/xmlschemas/ActivityExtension/v2">'
        f"<Activities><Activity{sport_attr}><Id>2026-11-24T18:00:00Z</Id>"
        f"{laps}{after_laps}</Activity></Activities></TrainingCenterDatabase>"
    ).encode()


def tcx_lap(trackpoints: str, *, start: str = "2026-11-24T18:00:00Z") -> str:
    """One ``<Lap>`` holding the given ``<Trackpoint>`` elements."""
    return (
        f'<Lap StartTime="{start}"><TotalTimeSeconds>60</TotalTimeSeconds>'
        f"<DistanceMeters>200</DistanceMeters><Track>{trackpoints}</Track></Lap>"
    )


def tcx_point(time: str, inner: str = "") -> str:
    """One ``<Trackpoint>``; ``inner`` holds its other child elements."""
    return f"<Trackpoint><Time>{time}</Time>{inner}</Trackpoint>"


def tcx_position(lat: float, lon: float) -> str:
    return (
        f"<Position><LatitudeDegrees>{lat}</LatitudeDegrees>"
        f"<LongitudeDegrees>{lon}</LongitudeDegrees></Position>"
    )
