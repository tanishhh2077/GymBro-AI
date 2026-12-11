"""Tests for the .gpx parser. Every document here is synthetic."""

from datetime import UTC, datetime

import pytest

from app.parsers import ParseError, parse_activity_file
from tests.parser_samples import gpx_hr, gpx_point, make_gpx

# Three points 0.001 degrees of latitude apart on one meridian. Along a meridian
# that is 6,371,000 m * radians(0.001) = 111.195 m between neighbours.
RUN_GPX = b"""<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Vega tests" xmlns="http://www.topografix.com/GPX/1/1"
     xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
  <metadata><name>Metadata title</name></metadata>
  <trk>
    <name>Lunch Run</name>
    <type>running</type>
    <trkseg>
      <trkpt lat="43.070" lon="-89.400"><ele>260.0</ele><time>2026-11-29T07:00:00Z</time>
        <extensions><gpxtpx:TrackPointExtension>
          <gpxtpx:hr>120</gpxtpx:hr><gpxtpx:cad>80</gpxtpx:cad>
        </gpxtpx:TrackPointExtension></extensions>
      </trkpt>
      <trkpt lat="43.071" lon="-89.400"><ele>261.5</ele><time>2026-11-29T08:00:05+01:00</time>
        <extensions><gpxtpx:TrackPointExtension>
          <gpxtpx:hr>135</gpxtpx:hr><gpxtpx:cad>82</gpxtpx:cad>
        </gpxtpx:TrackPointExtension></extensions>
      </trkpt>
      <trkpt lat="43.072" lon="-89.400"><ele>263.0</ele><time>2026-11-29T07:00:10.000Z</time>
        <extensions><gpxtpx:TrackPointExtension>
          <gpxtpx:hr>150</gpxtpx:hr><gpxtpx:cad>84</gpxtpx:cad>
        </gpxtpx:TrackPointExtension></extensions>
      </trkpt>
    </trkseg>
  </trk>
</gpx>
"""


def test_gpx_run_reads_every_channel_and_computes_distance():
    activity = parse_activity_file("lunch_run.gpx", RUN_GPX)

    assert activity.source_format == "gpx"
    assert activity.sport == "run"
    assert activity.name == "Lunch Run"
    assert activity.started_at == datetime(2026, 11, 29, 7, 0, 0, tzinfo=UTC)
    assert activity.samples["t"] == [0.0, 5.0, 10.0]
    assert activity.samples["lat"] == [43.07, 43.071, 43.072]
    assert activity.samples["lon"] == [-89.4, -89.4, -89.4]
    assert activity.samples["altitude"] == [260.0, 261.5, 263.0]
    assert activity.samples["hr"] == [120.0, 135.0, 150.0]
    assert activity.samples["cadence"] == [80.0, 82.0, 84.0]
    assert activity.samples["distance"] == pytest.approx([0.0, 111.195, 222.390], abs=0.01)
    assert set(activity.samples) == {"t", "lat", "lon", "altitude", "hr", "cadence", "distance"}
    assert activity.laps is None
    assert activity.warnings == []


def test_gpx_extension_is_matched_case_insensitively():
    activity = parse_activity_file("LUNCH_RUN.GPX", RUN_GPX)
    assert activity.source_format == "gpx"


@pytest.mark.parametrize(
    ("gpx_type", "sport"),
    [
        ("running", "run"),
        ("trail_running", "run"),
        ("cycling", "ride"),
        ("road_biking", "ride"),
        ("Ride", "ride"),
        ("swimming", "swim"),
        ("open_water_swimming", "swim"),
        ("strength_training", "strength"),
        ("hiking", "other"),
        (None, "other"),
    ],
)
def test_gpx_type_maps_to_sport(gpx_type, sport):
    data = make_gpx(gpx_point("2026-11-29T07:00:00Z"), sport=gpx_type)
    assert parse_activity_file("a.gpx", data).sport == sport


def test_gpx_missing_channels_are_left_out_and_heart_rate_is_flagged():
    data = make_gpx(gpx_point("2026-11-29T07:00:00Z") + gpx_point("2026-11-29T07:00:01Z"))

    activity = parse_activity_file("a.gpx", data)

    assert set(activity.samples) == {"t", "lat", "lon", "distance"}
    assert activity.warnings == ["No heart rate in file"]


def test_gpx_single_missing_reading_is_none():
    data = make_gpx(
        gpx_point("2026-11-29T07:00:00Z", extra=gpx_hr(120))
        + gpx_point("2026-11-29T07:00:01Z")
        + gpx_point("2026-11-29T07:00:02Z", extra=gpx_hr(150))
    )

    activity = parse_activity_file("a.gpx", data)

    assert activity.samples["hr"] == [120.0, None, 150.0]


def test_gpx_reads_speed_and_power_extensions():
    extra = (
        "<extensions><power>210</power><gpxtpx:TrackPointExtension>"
        "<gpxtpx:speed>3.5</gpxtpx:speed></gpxtpx:TrackPointExtension></extensions>"
    )
    data = make_gpx(gpx_point("2026-11-29T07:00:00Z", extra=extra), sport="cycling")

    activity = parse_activity_file("a.gpx", data)

    assert activity.samples["speed"] == [3.5]
    assert activity.samples["power"] == [210.0]


def test_gpx_uses_metadata_name_when_track_has_none():
    data = make_gpx(gpx_point("2026-11-29T07:00:00Z"), name=None).replace(
        b"<trk>", b"<metadata><name>Hill repeats</name></metadata><trk>"
    )
    assert parse_activity_file("a.gpx", data).name == "Hill repeats"


def test_gpx_without_track_points_is_rejected():
    with pytest.raises(ParseError, match="^No recorded track points in file$"):
        parse_activity_file("a.gpx", make_gpx(""))
