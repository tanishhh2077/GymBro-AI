"""Generate Vega's three fictional sample athletes: 12 weeks of activity files each.

    python scripts/synth/generate.py            # writes src/backend/app/sample_data/
    python scripts/synth/generate.py --seed 639 --out some/other/dir

Everything here is synthetic: invented people, invented routes (circles around a
made-up point), invented heart rates. The same seed always writes the same bytes.

Each athlete gets a folder ``a``, ``b`` or ``c`` with:

- activity files in the formats the importer reads: ``.gpx`` and ``.tcx`` for runs
  and rides, ``.fit`` for pool swims and strength sessions (TCX cannot mark a swim);
- ``profile.json``: name, sex, birth year, max heart rate and the goal;
- ``recovery.json``: one row per day with sleep, resting heart rate and HRV;
- ``truth.json``: what each file should import as (sport, distance, duration,
  average heart rate) and the planted patterns with the values the generator
  measured on its own output, for the unit tests and the evaluation.

Planted patterns (the coach should find them; the metrics engine should flag them):

- A, Sam Rivera (runner): heart rate drifts up through the long runs of weeks 5-8
  (efficiency falls more than 5% from the first half to the second), and the long
  runs of weeks 9-12 start too fast (first third 8% faster than easy pace, last third
  over 5% slower than the first).
- B, Priya Nair (triathlete): week 10 has about 50% more training than the weeks
  around it (a load spike), and from week 6 on the 1,500 m pool swim fades: the
  second half is about 10% slower per 100 m than the first.
- C, Jordan Kim (cyclist and strength): Z2 ride efficiency (speed per heartbeat)
  improves through week 7, then stays flat within 1% for weeks 8-12 (a plateau);
  in weeks 11-12 HRV falls below 90% of its 28-day average while resting heart
  rate rises 5+ bpm (poor recovery).
"""

import argparse
import json
import math
import random
import struct
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from xml.sax.saxutils import escape

SEED = 639
FIRST_MONDAY = date(2026, 9, 7)  # week 1; week 12 ends Sun 2026-11-29
WEEKS = 12
STEP_S = 10  # one track point every 10 s (swims: one per pool length)
EARTH_RADIUS_M = 6_371_000.0
REPO = Path(__file__).resolve().parents[2]
DEFAULT_OUT = REPO / "src" / "backend" / "app" / "sample_data"


# --- one recorded session --------------------------------------------------------


@dataclass
class Part:
    """A stretch of a session at one effort: by distance (m) or by time (s)."""

    speed: float  # m/s; 0 for a rest or a strength set
    hr_pct: float  # target heart rate as a fraction of max HR
    distance_m: float = 0.0
    duration_s: float = 0.0
    lap: bool = True  # starts a new lap in TCX and FIT files


@dataclass
class Session:
    day: date
    start_hour: float
    sport: str  # run, ride, swim, strength
    kind: str  # easy, long, intervals, tempo, z2, ...
    name: str
    fmt: str  # gpx, tcx, fit
    parts: list[Part]
    drift_bpm_per_km: float = 0.2  # cardiac drift after the first 3 km
    route_radius_m: float = 900.0
    week: int = 0
    # filled in by simulate()
    points: list[dict] = field(default_factory=list)
    laps: list[dict] = field(default_factory=list)
    lengths: list[dict] = field(default_factory=list)

    @property
    def start(self) -> datetime:
        hours = int(self.start_hour)
        minutes = round((self.start_hour - hours) * 60)
        return datetime(self.day.year, self.day.month, self.day.day, hours, minutes, tzinfo=UTC)

    @property
    def file_name(self) -> str:
        return f"{self.day.isoformat()}_{self.sport}_{self.kind}.{self.fmt}"


@dataclass
class Athlete:
    key: str
    display_name: str
    email: str
    sex: str
    birth_year: int
    max_hr: int | None  # None: the app uses 220 - age
    rest_hr: int
    hrv_ms: float
    center: tuple[float, float]  # middle of the athlete's (fictional) routes
    goal: dict
    pattern_notes: list[dict] = field(default_factory=list)

    @property
    def hr_max(self) -> int:
        return self.max_hr or 220 - (2026 - self.birth_year)


def simulate(session: Session, athlete: Athlete, rng: random.Random) -> None:
    """Fill the session's points (and laps, and pool lengths for swims)."""
    if session.sport == "swim":
        _simulate_swim(session, athlete, rng)
        return
    hr = athlete.rest_hr + 25.0
    t = 0.0
    dist = 0.0
    lap_start_t, lap_start_d = 0.0, 0.0
    points: list[dict] = []
    for index, part in enumerate(session.parts):
        if part.lap and index > 0:
            session.laps.append(_lap(session, lap_start_t, t, dist - lap_start_d))
            lap_start_t, lap_start_d = t, dist
        part_end_d = dist + part.distance_m
        part_end_t = t + part.duration_s
        while (part.distance_m and dist < part_end_d) or (part.duration_s and t < part_end_t):
            speed = part.speed * (1 + rng.gauss(0, 0.015)) if part.speed else 0.0
            km_over = max(0.0, dist / 1000 - 3)
            target = part.hr_pct * athlete.hr_max + session.drift_bpm_per_km * km_over
            hr += (target - hr) * (1 - math.exp(-STEP_S / 35))  # heart rate lags effort
            points.append(
                {
                    "t": t,
                    "d": dist,
                    "hr": round(hr + rng.gauss(0, 1.2)),
                    "cad": _cadence(session.sport, speed, rng),
                }
            )
            t += STEP_S
            dist += speed * STEP_S
    session.laps.append(_lap(session, lap_start_t, t, dist - lap_start_d))
    points.append({"t": t, "d": dist, "hr": round(hr), "cad": points[-1]["cad"]})
    if session.sport != "strength":
        _place_on_route(session, athlete, points)
    session.points = points


def _cadence(sport: str, speed: float, rng: random.Random) -> int | None:
    if sport == "run":
        return round(150 + 6 * speed + rng.gauss(0, 2))
    if sport == "ride":
        return round(84 + rng.gauss(0, 3)) if speed else 0
    return None


def _lap(session: Session, start_t: float, end_t: float, distance: float) -> dict:
    return {"start_t": start_t, "elapsed_s": end_t - start_t, "distance_m": distance}


def _place_on_route(session: Session, athlete: Athlete, points: list[dict]) -> None:
    """Put each point on a circular route, then measure distance from the written positions.

    Distance is recomputed with the haversine formula from the rounded positions, so a
    GPX file (positions only) and a TCX or FIT file (positions and distance) import to
    the same distance, and truth.json holds exactly that number.
    """
    lat0, lon0 = athlete.center
    radius = session.route_radius_m
    circumference = 2 * math.pi * radius
    total = 0.0
    previous = None
    for point in points:
        angle = 2 * math.pi * point["d"] / circumference
        lat = lat0 + math.degrees(radius * math.sin(angle) / EARTH_RADIUS_M)
        lon = lon0 + math.degrees(
            radius * (1 - math.cos(angle)) / (EARTH_RADIUS_M * math.cos(math.radians(lat0)))
        )
        point["lat"], point["lon"] = round(lat, 6), round(lon, 6)
        point["alt"] = round(262 + 9 * math.sin(angle * 3), 1)
        if previous is not None:
            total += _haversine(previous["lat"], previous["lon"], point["lat"], point["lon"])
        point["d"] = total
        previous = point
    # Lap distances follow the measured distance too.
    for lap in session.laps:
        start = _distance_at(points, lap["start_t"])
        end = _distance_at(points, lap["start_t"] + lap["elapsed_s"])
        lap["distance_m"] = end - start


def _distance_at(points: list[dict], t: float) -> float:
    for point in points:
        if point["t"] >= t:
            return point["d"]
    return points[-1]["d"]


def _haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    a = (
        math.sin((phi2 - phi1) / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    )
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(min(1.0, a)))


POOL_M = 25.0


def _simulate_swim(session: Session, athlete: Athlete, rng: random.Random) -> None:
    """Pool swim: one point per length (or rest), laps as planned, lengths with strokes."""
    hr = athlete.rest_hr + 30.0
    t, dist = 0.0, 0.0
    points = [{"t": 0.0, "d": 0.0, "hr": round(hr), "cad": None}]
    for part in session.parts:
        lap_start_t, lap_start_d = t, dist
        if part.speed == 0:  # rest at the wall
            session.lengths.append({"start_t": t, "elapsed_s": part.duration_s, "idle": True})
            t += part.duration_s
            hr += (part.hr_pct * athlete.hr_max - hr) * 0.6
            points.append({"t": t, "d": dist, "hr": round(hr), "cad": None})
        else:
            for _ in range(round(part.distance_m / POOL_M)):
                seconds = round(POOL_M / (part.speed * (1 + rng.gauss(0, 0.02))), 1)
                hr += (part.hr_pct * athlete.hr_max - hr) * (1 - math.exp(-seconds / 35))
                session.lengths.append(
                    {
                        "start_t": t,
                        "elapsed_s": seconds,
                        "idle": False,
                        "strokes": round(17 + rng.gauss(0, 1)),
                    }
                )
                t += seconds
                dist += POOL_M
                points.append({"t": t, "d": dist, "hr": round(hr + rng.gauss(0, 1)), "cad": None})
        session.laps.append(_lap(session, lap_start_t, t, dist - lap_start_d))
    session.points = points


# --- file writers ------------------------------------------------------------------


def _iso(moment: datetime) -> str:
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


def write_gpx(session: Session) -> bytes:
    gpx_type = {"run": "running", "ride": "cycling"}[session.sport]
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<gpx version="1.1" creator="Vega synthetic data" '
        'xmlns="http://www.topografix.com/GPX/1/1" '
        'xmlns:x="http://www.garmin.com/xmlschemas/TrackPointExtension/v2">',
        f"<trk><name>{escape(session.name)}</name><type>{gpx_type}</type><trkseg>",
    ]
    for p in session.points:
        moment = session.start + timedelta(seconds=p["t"])
        cad = f"<x:cad>{p['cad']}</x:cad>" if p["cad"] is not None else ""
        lines.append(
            f'<trkpt lat="{p["lat"]:.6f}" lon="{p["lon"]:.6f}"><ele>{p["alt"]}</ele>'
            f"<time>{_iso(moment)}</time><extensions><x:TrackPointExtension>"
            f"<x:hr>{p['hr']}</x:hr>{cad}</x:TrackPointExtension></extensions></trkpt>"
        )
    lines.append("</trkseg></trk></gpx>")
    return ("\n".join(lines) + "\n").encode()


def write_tcx(session: Session) -> bytes:
    tcx_sport = {"run": "Running", "ride": "Biking"}[session.sport]
    out = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/'
        'TrainingCenterDatabase/v2">',
        f'<Activities><Activity Sport="{tcx_sport}"><Id>{_iso(session.start)}</Id>',
    ]
    for lap in session.laps:
        lap_start = session.start + timedelta(seconds=lap["start_t"])
        lap_end = lap["start_t"] + lap["elapsed_s"]
        out.append(
            f'<Lap StartTime="{_iso(lap_start)}"><TotalTimeSeconds>{lap["elapsed_s"]:.0f}'
            f"</TotalTimeSeconds><DistanceMeters>{lap['distance_m']:.1f}</DistanceMeters>"
            "<Calories>0</Calories><Intensity>Active</Intensity>"
            "<TriggerMethod>Manual</TriggerMethod><Track>"
        )
        for p in session.points:
            if lap["start_t"] <= p["t"] < lap_end or (
                lap is session.laps[-1] and p["t"] == lap_end
            ):
                moment = session.start + timedelta(seconds=p["t"])
                out.append(
                    f"<Trackpoint><Time>{_iso(moment)}</Time><Position>"
                    f"<LatitudeDegrees>{p['lat']:.6f}</LatitudeDegrees>"
                    f"<LongitudeDegrees>{p['lon']:.6f}</LongitudeDegrees></Position>"
                    f"<AltitudeMeters>{p['alt']}</AltitudeMeters>"
                    f"<DistanceMeters>{p['d']:.1f}</DistanceMeters>"
                    f"<HeartRateBpm><Value>{p['hr']}</Value></HeartRateBpm>"
                    f"<Cadence>{p['cad']}</Cadence></Trackpoint>"
                )
        out.append("</Track></Lap>")
    out.append(
        '<Training VirtualPartner="false"><Plan Type="Workout" IntervalWorkout="false">'
        f"<Name>{escape(session.name)}</Name></Plan></Training>"
    )
    out.append("</Activity></Activities></TrainingCenterDatabase>")
    return ("\n".join(out) + "\n").encode()


# FIT: a 14-byte header, definition and data records, and a CRC. Each message type is
# defined once (its own local type) and then written as many times as needed.
FIT_EPOCH = datetime(1989, 12, 31, tzinfo=UTC)
_FIT_TYPES = {"enum": (0x00, "B", 0xFF), "uint8": (0x02, "B", 0xFF),
              "uint16": (0x84, "H", 0xFFFF), "uint32": (0x86, "I", 0xFFFFFFFF),
              "sint32": (0x85, "i", 0x7FFFFFFF)}  # fmt: skip
_FIT_MESSAGES = {
    # name: (global number, [(field, number, type, scale)])
    "file_id": (0, [("type", 0, "enum", 1), ("time_created", 4, "uint32", 1)]),
    "workout": (26, [("wkt_name", 8, "string", 1)]),
    "record": (20, [("timestamp", 253, "uint32", 1), ("position_lat", 0, "sint32", 1),
                    ("position_long", 1, "sint32", 1), ("altitude", 2, "uint16", 5),
                    ("heart_rate", 3, "uint8", 1), ("cadence", 4, "uint8", 1),
                    ("distance", 5, "uint32", 100)]),
    "length": (101, [("start_time", 2, "uint32", 1), ("total_elapsed_time", 3, "uint32", 1000),
                     ("total_strokes", 5, "uint16", 1), ("length_type", 12, "enum", 1)]),
    "lap": (19, [("start_time", 2, "uint32", 1), ("total_elapsed_time", 7, "uint32", 1000),
                 ("total_distance", 9, "uint32", 100), ("sport", 25, "enum", 1)]),
    "session": (18, [("start_time", 2, "uint32", 1), ("sport", 5, "enum", 1),
                     ("sub_sport", 6, "enum", 1), ("total_elapsed_time", 7, "uint32", 1000),
                     ("total_distance", 9, "uint32", 100), ("pool_length", 44, "uint16", 100)]),
}  # fmt: skip
_FIT_CRC = (0x0000, 0xCC01, 0xD801, 0x1400, 0xF001, 0x3C00, 0x2800, 0xE401,
            0xA001, 0x6C00, 0x7800, 0xB401, 0x5000, 0x9C01, 0x8801, 0x4400)  # fmt: skip
FIT_SPORT = {"swim": (5, 17), "strength": (10, 20)}  # (sport, sub_sport): lap swimming, strength


def fit_crc(data: bytes) -> int:
    crc = 0
    for byte in data:
        for nibble in (byte & 0xF, byte >> 4):
            tmp = _FIT_CRC[crc & 0xF]
            crc = (crc >> 4) & 0x0FFF
            crc = crc ^ tmp ^ _FIT_CRC[nibble]
    return crc


def _fit_time(session: Session, t: float) -> int:
    return round((session.start + timedelta(seconds=t) - FIT_EPOCH).total_seconds())


def write_fit(session: Session, athlete: Athlete) -> bytes:
    sport, sub_sport = FIT_SPORT[session.sport]
    rows: list[tuple[str, dict]] = [
        ("file_id", {"type": 4, "time_created": _fit_time(session, 0)}),
        ("workout", {"wkt_name": session.name}),
    ]
    for p in session.points:
        rows.append(
            (
                "record",
                {
                    "timestamp": _fit_time(session, p["t"]),
                    "heart_rate": p["hr"],
                    "distance": p["d"] if session.sport == "swim" else None,
                },
            )
        )
    for length in session.lengths:
        rows.append(
            (
                "length",
                {
                    "start_time": _fit_time(session, length["start_t"]),
                    "total_elapsed_time": length["elapsed_s"],
                    "total_strokes": length.get("strokes"),
                    "length_type": 0 if length["idle"] else 1,
                },
            )
        )
    for lap in session.laps:
        rows.append(
            (
                "lap",
                {
                    "start_time": _fit_time(session, lap["start_t"]),
                    "total_elapsed_time": lap["elapsed_s"],
                    "total_distance": lap["distance_m"] if session.sport == "swim" else None,
                    "sport": sport,
                },
            )
        )
    total_s = session.points[-1]["t"]
    rows.append(
        (
            "session",
            {
                "start_time": _fit_time(session, 0),
                "sport": sport,
                "sub_sport": sub_sport,
                "total_elapsed_time": total_s,
                "total_distance": session.points[-1]["d"] if session.sport == "swim" else None,
                "pool_length": POOL_M if session.sport == "swim" else None,
            },
        )
    )
    return encode_fit(rows)


def encode_fit(rows: list[tuple[str, dict]]) -> bytes:
    """FIT bytes for ``rows`` of (message name in ``_FIT_MESSAGES``, field values)."""
    body = bytearray()
    local_types: dict[str, int] = {}
    for name, values in rows:
        number, fields = _FIT_MESSAGES[name]
        if name not in local_types:
            local = local_types[name] = len(local_types)
            body += struct.pack("<BBBHB", 0x40 | local, 0, 0, number, len(fields))
            for field_name, field_number, kind, _scale in fields:
                if kind == "string":  # fixed size: this message is written once
                    size = len(values[field_name].encode()) + 1
                    body += struct.pack("<BBB", field_number, size, 0x07)
                    continue
                base, fmt, _invalid = _FIT_TYPES[kind]
                body += struct.pack("<BBB", field_number, struct.calcsize(fmt), base)
        body += bytes([local_types[name]])
        for field_name, _number, kind, scale in fields:
            value = values.get(field_name)
            if kind == "string":
                body += value.encode() + b"\x00"
                continue
            _base, fmt, invalid = _FIT_TYPES[kind]
            body += struct.pack("<" + fmt, invalid if value is None else round(value * scale))
    header = struct.pack("<BBHI4s", 14, 0x20, 2132, len(body), b".FIT")
    header += struct.pack("<H", fit_crc(header))
    data = header + bytes(body)
    return data + struct.pack("<H", fit_crc(data))


# --- the three athletes ---------------------------------------------------------------


def week_day(week: int, weekday: int) -> date:
    """Day of week ``week`` (1-12), ``weekday`` 0 = Monday."""
    return FIRST_MONDAY + timedelta(weeks=week - 1, days=weekday)


def km(x: float) -> float:
    return x * 1000


def pace(min_per_km: float) -> float:
    """m/s from a pace in minutes per km."""
    return 1000 / (min_per_km * 60)


def plan_a(athlete: Athlete) -> list[Session]:
    """Sam: runs 5 days a week; long run on Sunday grows from 12 to 18 km."""
    easy = pace(5.75)
    long_km = [12, 12.5, 13, 13.5, 14, 15, 15, 16, 16, 17, 17, 18]
    sessions = []
    for w in range(1, WEEKS + 1):
        sessions.append(
            Session(week_day(w, 1), 12, "run", "easy", "Easy run", "gpx",
                    [Part(easy, 0.66, distance_m=km(7))])
        )  # fmt: skip
        interval_parts = [Part(easy, 0.66, distance_m=km(2))]
        for _ in range(6):
            interval_parts += [
                Part(pace(4.2), 0.88, distance_m=800),
                Part(pace(6.6), 0.70, distance_m=400),
            ]
        interval_parts.append(Part(easy, 0.66, distance_m=km(1.5)))
        sessions.append(
            Session(
                week_day(w, 2), 12, "run", "intervals", "Intervals 6 x 800 m", "tcx", interval_parts
            )
        )
        sessions.append(
            Session(
                week_day(w, 3),
                12,
                "run",
                "easy",
                "Easy run",
                "gpx",
                [Part(easy, 0.66, distance_m=km(8))],
            )
        )
        sessions.append(
            Session(week_day(w, 5), 13, "run", "tempo", "Tempo run", "tcx",
                    [Part(easy, 0.66, distance_m=km(2)), Part(pace(4.75), 0.82, distance_m=km(5)),
                     Part(easy, 0.66, distance_m=km(1.5))])
        )  # fmt: skip
        dist = km(long_km[w - 1])
        if 9 <= w <= 12:  # fast start: first third 8% faster than easy, last third 8% slower
            parts = [Part(easy * 1.087, 0.76, distance_m=dist / 3),
                     Part(easy, 0.70, distance_m=dist / 3, lap=False),
                     Part(easy * 0.92, 0.70, distance_m=dist / 3, lap=False)]  # fmt: skip
            drift = 0.3
        else:
            parts = [Part(easy * 0.98, 0.67, distance_m=dist)]
            drift = 1.6 if 5 <= w <= 8 else 0.3  # weeks 5-8: heart rate drifts up
        sessions.append(
            Session(week_day(w, 6), 13, "run", "long", "Sunday long run", "gpx", parts,
                    drift_bpm_per_km=drift, route_radius_m=1600)
        )  # fmt: skip
    return sessions


def plan_b(athlete: Athlete) -> list[Session]:
    """Priya: swims, bikes and runs twice a week each; week 10 is about 50% bigger."""
    sessions = []
    for w in range(1, WEEKS + 1):
        big = 1.45 if w == 10 else 1.0
        technique = []
        for _ in range(16):
            technique += [Part(100 / 118, 0.72, distance_m=100), Part(0, 0.6, duration_s=20)]
        sessions.append(
            Session(
                week_day(w, 1), 11.5, "swim", "technique", "Pool swim 16 x 100 m", "fit", technique
            )
        )
        ride_min = 60 * big
        sessions.append(
            Session(week_day(w, 2), 12, "ride", "z2", "Endurance ride", "gpx",
                    [Part(8.3, 0.68, duration_s=ride_min * 60)], route_radius_m=4000)
        )  # fmt: skip
        sessions.append(
            Session(week_day(w, 3), 12, "run", "easy", "Easy run", "gpx",
                    [Part(pace(6.0), 0.70, distance_m=km(6 * big))])
        )  # fmt: skip
        if 6 <= w <= 12:  # the 1,500 m fades: second half about 10% slower
            tt = [
                Part(100 / 112, 0.80, distance_m=750),
                Part(100 / 124, 0.82, distance_m=750, lap=False),
            ]
        else:
            tt = [
                Part(100 / 116, 0.80, distance_m=750),
                Part(100 / 117, 0.81, distance_m=750, lap=False),
            ]
        sessions.append(
            Session(week_day(w, 5), 11.5, "swim", "time_trial", "1500 m swim", "fit", tt)
        )
        sessions.append(
            Session(week_day(w, 5), 13, "run", "brick", "Brick run", "gpx",
                    [Part(pace(5.6), 0.74, distance_m=km(4 * big))])
        )  # fmt: skip
        sessions.append(
            Session(week_day(w, 6), 12.5, "ride", "long", "Long ride", "tcx",
                    [Part(8.0, 0.68, duration_s=90 * 60 * big)], route_radius_m=4000)
        )  # fmt: skip
        if w == 10:  # the extra session in the spike week
            sessions.append(
                Session(week_day(w, 4), 12, "ride", "z2", "Extra endurance ride", "gpx",
                        [Part(8.3, 0.68, duration_s=50 * 60)], route_radius_m=4000)
            )  # fmt: skip
    return sessions


def plan_c(athlete: Athlete, rng: random.Random) -> list[Session]:
    """Jordan: three rides and two strength sessions a week.

    Z2 rides hold the same heart rate; speed at that heart rate improves 1.5% a week
    through week 7, then stops improving (plateau).
    """
    sessions = []
    for w in range(1, WEEKS + 1):
        z2_speed = 7.2 * (1.015 ** min(w, 7)) * (1 + rng.uniform(-0.002, 0.002))
        for weekday in (0, 4):
            sets = []
            for _ in range(12):
                sets += [Part(0, 0.70, duration_s=50), Part(0, 0.58, duration_s=90, lap=False)]
            sessions.append(
                Session(week_day(w, weekday), 12, "strength", "strength", "Strength session", "fit",
                        [Part(0, 0.55, duration_s=8 * 60)] + sets)
            )  # fmt: skip
        sessions.append(
            Session(week_day(w, 1), 12, "ride", "z2", "Z2 ride", "gpx",
                    [Part(z2_speed, 0.66, duration_s=60 * 60)], route_radius_m=3500)
        )  # fmt: skip
        interval_parts = [Part(7.0, 0.62, duration_s=15 * 60)]
        for _ in range(5):
            interval_parts += [
                Part(10.2, 0.88, duration_s=4 * 60),
                Part(6.5, 0.65, duration_s=4 * 60),
            ]
        interval_parts.append(Part(6.8, 0.62, duration_s=15 * 60))
        sessions.append(
            Session(week_day(w, 3), 12, "ride", "intervals", "Intervals 5 x 4 min", "tcx",
                    interval_parts, route_radius_m=3500)
        )  # fmt: skip
        long_min = min(150 + 10 * w, 210)
        sessions.append(
            Session(week_day(w, 5), 13, "ride", "long_z2", "Long Z2 ride", "gpx",
                    [Part(z2_speed * 0.99, 0.66, duration_s=long_min * 60)], route_radius_m=6000)
        )  # fmt: skip
    return sessions


ATHLETES = [
    Athlete(
        key="a", display_name="Sam Rivera", email="sam.rivera@example.com", sex="female",
        birth_year=1996, max_hr=192, rest_hr=50, hrv_ms=72, center=(43.0301, -89.4402),
        goal={"name": "City 10K", "sport": "run", "event_date": "2027-03-14",
              "target": "under 45:00", "days_per_week": 5,
              "available_days": ["tue", "wed", "thu", "sat", "sun"]},
    ),
    Athlete(
        key="b", display_name="Priya Nair", email="priya.nair@example.com", sex="female",
        birth_year=1990, max_hr=186, rest_hr=54, hrv_ms=64, center=(43.1102, -89.5203),
        goal={"name": "Lakeside sprint triathlon", "sport": "triathlon",
              "event_date": "2027-06-13", "target": "finish under 1:25",
              "days_per_week": 6, "available_days": ["tue", "wed", "thu", "fri", "sat", "sun"]},
    ),
    Athlete(
        key="c", display_name="Jordan Kim", email="jordan.kim@example.com", sex="male",
        birth_year=1986, max_hr=None, rest_hr=56, hrv_ms=58, center=(42.9903, -89.3604),
        goal={"name": "100 km gran fondo", "sport": "ride", "event_date": "2027-05-16",
              "target": "under 3:45", "days_per_week": 5,
              "available_days": ["mon", "tue", "thu", "fri", "sat"]},
    ),
]  # fmt: skip


def recovery_rows(athlete: Athlete, rng: random.Random) -> list[dict]:
    """Sleep, resting heart rate and HRV for every day of the 12 weeks."""
    rows = []
    poor_from = week_day(11, 0) if athlete.key == "c" else None
    for offset in range(WEEKS * 7):
        day = FIRST_MONDAY + timedelta(days=offset)
        poor = poor_from is not None and day >= poor_from
        rest = athlete.rest_hr + (6 if poor else 0) + rng.choice([-1, 0, 0, 1])
        hrv = athlete.hrv_ms * (0.80 if poor else 1.0) * (1 + rng.gauss(0, 0.03))
        sleep = (6.1 if poor else 7.4) + rng.gauss(0, 0.35)
        rows.append({"date": day.isoformat(), "sleep_hours": round(sleep, 1),
                     "resting_hr": rest, "hrv_ms": round(hrv, 1)})  # fmt: skip
    return rows


# --- truth: what the files contain, measured from what was written -------------------


def _avg(values: list[float]) -> float:
    return sum(values) / len(values) if values else 0.0


def _halves(points: list[dict]) -> tuple[list[dict], list[dict]]:
    half = points[-1]["d"] / 2
    return [p for p in points if p["d"] < half], [p for p in points if p["d"] >= half]


def efficiency(points: list[dict]) -> float:
    """Speed per heartbeat (m/s per bpm) over the points, from distance and time."""
    if len(points) < 2:
        return 0.0
    speed = (points[-1]["d"] - points[0]["d"]) / (points[-1]["t"] - points[0]["t"])
    return speed / _avg([p["hr"] for p in points])


def hr_drift_pct(points: list[dict]) -> float:
    first, second = _halves(points)
    return round((efficiency(first) - efficiency(second)) / efficiency(first) * 100, 1)


def third_paces(points: list[dict]) -> list[float]:
    """Pace (s per km) of each third of the distance."""
    total = points[-1]["d"]
    paces = []
    for i in range(3):
        part = [p for p in points if i * total / 3 <= p["d"] <= (i + 1) * total / 3]
        paces.append(
            round((part[-1]["t"] - part[0]["t"]) / (part[-1]["d"] - part[0]["d"]) * 1000, 1)
        )
    return paces


def swim_half_paces(points: list[dict]) -> list[float]:
    """Seconds per 100 m in the first and second half of the distance."""
    first, second = _halves(points)
    second = [first[-1]] + second  # include the turn so both halves cover their distance
    return [
        round((half[-1]["t"] - half[0]["t"]) / (half[-1]["d"] - half[0]["d"]) * 100, 1)
        for half in (first, second)
    ]


def activity_truth(session: Session) -> dict:
    points = session.points
    entry = {
        "file": session.file_name,
        "week": session.week,
        "sport": session.sport,
        "kind": session.kind,
        "format": session.fmt,
        "name": session.name,
        "started_at": _iso(session.start),
        "elapsed_s": round(points[-1]["t"]),
        "distance_m": round(points[-1]["d"], 1) if session.sport != "strength" else None,
        "avg_hr": round(_avg([p["hr"] for p in points]), 1),
        "laps": len(session.laps),
    }
    if session.sport in ("run", "ride") and points[-1]["t"] >= 45 * 60:
        entry["hr_drift_pct"] = hr_drift_pct(points)
    if session.kind == "long" and session.sport == "run":
        entry["third_paces_s_per_km"] = third_paces(points)
    if session.kind == "time_trial":
        entry["half_paces_s_per_100m"] = swim_half_paces(points)
    if session.sport == "ride" and session.kind in ("z2", "long_z2"):
        entry["efficiency_m_per_beat"] = round(efficiency(points) * 60, 4)  # metres per heartbeat
    return entry


def pattern_truth(athlete: Athlete, activities: list[dict], recovery: list[dict]) -> list[dict]:
    easy_pace = 1000 / pace(5.75)
    if athlete.key == "a":
        long_runs = [a for a in activities if a["kind"] == "long"]
        drift = [a for a in long_runs if 5 <= a["week"] <= 8]
        fast = [a for a in long_runs if a["week"] >= 9]
        return [
            {
                "id": "hr_drift",
                "description": "Heart rate drifts up through the steady long runs of weeks "
                "5-8: efficiency (speed per heartbeat) falls more than 5% from the first half "
                "to the second. The steady long runs of weeks 1-4 stay under 5%. The long "
                "runs of weeks 9-12 change pace on purpose (fast start), so drift does not "
                "apply to them.",
                "weeks": [5, 6, 7, 8],
                "files": [a["file"] for a in drift],
                "values": {a["file"]: a["hr_drift_pct"] for a in long_runs if a["week"] <= 8},
            },
            {
                "id": "fast_start",
                "description": "The long runs of weeks 9-12 start too fast: the first third "
                "is 5%+ faster than easy pace and the last third 5%+ slower than the first.",
                "weeks": [9, 10, 11, 12],
                "files": [a["file"] for a in fast],
                "easy_pace_s_per_km": round(easy_pace, 1),
                "values": {a["file"]: a["third_paces_s_per_km"] for a in long_runs},
            },
        ]
    if athlete.key == "b":
        minutes = {}
        for a in activities:
            minutes[a["week"]] = minutes.get(a["week"], 0) + a["elapsed_s"] / 60
        others = [minutes[w] for w in range(6, 10)]
        tts = [a for a in activities if a["kind"] == "time_trial"]
        return [
            {
                "id": "load_spike",
                "description": "Week 10 has about 50% more training time than weeks 6-9 (longer "
                "sessions and an extra ride), so its load goes over the weekly cap. No other "
                "week from week 5 on does.",
                "weeks": [10],
                "week_10_vs_weeks_6_9_minutes": round(minutes[10] / _avg(others), 2),
                "weekly_minutes": {str(w): round(m) for w, m in sorted(minutes.items())},
            },
            {
                "id": "swim_fade",
                "description": "From week 6 the 1,500 m swim fades: the second half is about "
                "10% slower per 100 m than the first. Weeks 1-5 are even.",
                "weeks": list(range(6, 13)),
                "files": [a["file"] for a in tts if a["week"] >= 6],
                "values": {a["file"]: a["half_paces_s_per_100m"] for a in tts},
            },
        ]
    z2 = [a for a in activities if a["kind"] == "z2"]
    by_week = {a["week"]: a["efficiency_m_per_beat"] for a in z2}
    late = [by_week[w] for w in range(8, 13)]
    base = [r for r in recovery if r["date"] < week_day(11, 0).isoformat()][-28:]
    last7 = recovery[-7:]
    return [
        {
            "id": "plateau",
            "description": "Z2 ride efficiency improves through week 7, then stays within 1% "
            "for weeks 8-12.",
            "weeks": list(range(8, 13)),
            "files": [a["file"] for a in z2 if a["week"] >= 8],
            "efficiency_by_week": {str(w): v for w, v in sorted(by_week.items())},
            "weeks_8_12_spread_pct": round((max(late) - min(late)) / min(late) * 100, 2),
        },
        {
            "id": "poor_recovery",
            "description": "In weeks 11-12 HRV falls below 90% of its 28-day average and "
            "resting heart rate rises 5+ bpm.",
            "weeks": [11, 12],
            "hrv_last_7_vs_previous_28": round(
                _avg([r["hrv_ms"] for r in last7]) / _avg([r["hrv_ms"] for r in base]), 3
            ),
            "resting_hr_rise_bpm": round(
                _avg([r["resting_hr"] for r in last7]) - _avg([r["resting_hr"] for r in base]), 1
            ),
        },
    ]


# --- main ---------------------------------------------------------------------------


def generate(out: Path, seed: int = SEED) -> None:
    for index, athlete in enumerate(ATHLETES):
        rng = random.Random(seed * 10 + index)
        folder = out / athlete.key
        folder.mkdir(parents=True, exist_ok=True)
        for old in folder.iterdir():
            old.unlink()
        if athlete.key == "a":
            sessions = plan_a(athlete)
        elif athlete.key == "b":
            sessions = plan_b(athlete)
        else:
            sessions = plan_c(athlete, rng)
        sessions.sort(key=lambda s: s.start)
        activities = []
        for session in sessions:
            session.week = (session.day - FIRST_MONDAY).days // 7 + 1
            simulate(session, athlete, rng)
            if session.fmt == "gpx":
                data = write_gpx(session)
            elif session.fmt == "tcx":
                data = write_tcx(session)
            else:
                data = write_fit(session, athlete)
            (folder / session.file_name).write_bytes(data)
            activities.append(activity_truth(session))
        recovery = recovery_rows(athlete, rng)
        profile = {
            "display_name": athlete.display_name,
            "email": athlete.email,
            "sex": athlete.sex,
            "birth_year": athlete.birth_year,
            "max_hr": athlete.max_hr,
            "goal": athlete.goal,
        }
        truth = {
            "athlete": athlete.key,
            "seed": seed,
            "first_monday": FIRST_MONDAY.isoformat(),
            "weeks": WEEKS,
            "max_hr_used": athlete.hr_max,
            "activities": activities,
            "patterns": pattern_truth(athlete, activities, recovery),
        }
        for name, content in (("profile", profile), ("recovery", recovery), ("truth", truth)):
            (folder / f"{name}.json").write_text(json.dumps(content, indent=1) + "\n")
        print(f"{athlete.key}: {athlete.display_name}, {len(activities)} activities -> {folder}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--seed", type=int, default=SEED)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()
    generate(args.out, args.seed)


if __name__ == "__main__":
    main()
