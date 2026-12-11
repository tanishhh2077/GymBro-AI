"""Tests for the .fit parser. Every file here is synthetic, built by tests/fit_builder.py."""

import pytest

from app.parsers import ParseError, parse_activity_file
from tests.fit_builder import (
    CYCLING,
    FILE_ACTIVITY,
    FILE_WORKOUT,
    GENERIC,
    LAP_SWIMMING,
    LENGTH_ACTIVE,
    LENGTH_IDLE,
    RUNNING,
    STRENGTH_TRAINING,
    SWIMMING,
    TRAINING,
    WALKING,
    at,
    build_fit,
)

FILE_ID = ("file_id", {"type": FILE_ACTIVITY})


def _run_records() -> list[tuple[str, dict]]:
    """Three one-second-apart records with every channel the parser reads."""
    rows = [
        ("07:00:00", 43.0700, 260.0, 120, 80, 0.0, 2.5, 200),
        ("07:00:05", 43.0701, 261.4, 135, 82, 12.5, 2.5, 210),
        ("07:00:10", 43.0702, 262.8, 150, 84, 25.0, 2.6, 220),
    ]
    return [
        ("record", {
            "timestamp": at(time), "position_lat": lat, "position_long": -89.4,
            "altitude": altitude, "heart_rate": hr, "cadence": cadence,
            "distance": distance, "speed": speed, "power": power,
        })
        for time, lat, altitude, hr, cadence, distance, speed, power in rows
    ]


def _session(sport: int, sub_sport: int = GENERIC) -> tuple[str, dict]:
    return ("session", {"start_time": at("07:00:00"), "sport": sport, "sub_sport": sub_sport})


def _record(time: str, **values) -> tuple[str, dict]:
    return ("record", {"timestamp": at(time), **values})


def test_fit_run_reads_every_channel_and_laps():
    data = build_fit(
        FILE_ID,
        ("sport", {"sport": RUNNING, "sub_sport": GENERIC, "name": "Trail Run"}),
        *_run_records(),
        ("lap", {"start_time": at("07:00:00"), "total_elapsed_time": 10.0,
                 "total_distance": 25.0, "total_cycles": 28, "sport": RUNNING}),
        _session(RUNNING),
    )

    activity = parse_activity_file("long_run.fit", data)

    assert activity.source_format == "fit"
    assert activity.sport == "run"
    assert activity.name == "Trail Run"
    assert activity.started_at == at("07:00:00")
    samples = activity.samples
    assert set(samples) == {
        "t", "distance", "lat", "lon", "altitude", "hr", "cadence", "speed", "power"
    }
    assert samples["t"] == [0.0, 5.0, 10.0]
    assert samples["distance"] == [0.0, 12.5, 25.0]
    # Positions are stored as 32-bit "semicircles", so they round-trip to about 1e-7 deg.
    assert samples["lat"] == pytest.approx([43.0700, 43.0701, 43.0702], abs=1e-6)
    assert samples["lon"] == pytest.approx([-89.4, -89.4, -89.4], abs=1e-6)
    assert samples["altitude"] == pytest.approx([260.0, 261.4, 262.8])
    assert samples["hr"] == [120.0, 135.0, 150.0]
    assert samples["cadence"] == [80.0, 82.0, 84.0]
    assert samples["speed"] == [2.5, 2.5, 2.6]
    assert samples["power"] == [200.0, 210.0, 220.0]
    # Strides are not strokes, so a run lap has no "strokes" key.
    assert activity.laps == [{"start_t": 0.0, "elapsed_s": 10.0, "distance_m": 25.0}]
    assert activity.warnings == []


def test_fit_pool_swim_laps_carry_strokes():
    data = build_fit(
        FILE_ID,
        _record("07:00:00", distance=0.0),
        _record("07:00:30", distance=25.0),
        _record("07:01:00", distance=50.0),
        _record("07:01:30", distance=75.0),
        # Lap 1 records its strokes directly.
        ("lap", {"start_time": at("07:00:00"), "total_elapsed_time": 60.0,
                 "total_distance": 50.0, "total_cycles": 20, "sport": SWIMMING}),
        # Lap 2 does not, so its strokes are summed from the pool lengths inside it.
        ("length", {"start_time": at("07:01:00"), "total_elapsed_time": 15.0,
                    "total_strokes": 9, "length_type": LENGTH_ACTIVE}),
        ("length", {"start_time": at("07:01:15"), "total_elapsed_time": 15.0,
                    "total_strokes": 10, "length_type": LENGTH_ACTIVE}),
        ("lap", {"start_time": at("07:01:00"), "total_elapsed_time": 30.0,
                 "total_distance": 25.0, "sport": SWIMMING}),
        _session(SWIMMING, LAP_SWIMMING),
    )

    activity = parse_activity_file("swim.fit", data)

    assert activity.sport == "swim"
    assert activity.name == "Swim"
    assert activity.samples == {"t": [0.0, 30.0, 60.0, 90.0], "distance": [0.0, 25.0, 50.0, 75.0]}
    assert activity.laps == [
        {"start_t": 0.0, "elapsed_s": 60.0, "distance_m": 50.0, "strokes": 20},
        {"start_t": 60.0, "elapsed_s": 30.0, "distance_m": 25.0, "strokes": 19},
    ]
    assert activity.warnings == ["No heart rate in file"]


@pytest.mark.parametrize(
    ("fit_sport", "fit_sub_sport", "sport"),
    [
        (RUNNING, GENERIC, "run"),
        (CYCLING, GENERIC, "ride"),
        (SWIMMING, LAP_SWIMMING, "swim"),
        (TRAINING, STRENGTH_TRAINING, "strength"),
        (WALKING, GENERIC, "other"),
        (200, GENERIC, "other"),
    ],
)
def test_fit_session_sport_maps_to_sport(fit_sport, fit_sub_sport, sport):
    data = build_fit(FILE_ID, _record("07:00:00"), _session(fit_sport, fit_sub_sport))
    assert parse_activity_file("a.fit", data).sport == sport


def test_fit_sport_message_is_used_when_there_is_no_session():
    data = build_fit(FILE_ID, ("sport", {"sport": CYCLING}), _record("07:00:00"))
    assert parse_activity_file("a.fit", data).sport == "ride"


def test_fit_multisport_file_is_other():
    data = build_fit(FILE_ID, _record("07:00:00"), _session(SWIMMING), _session(CYCLING))
    assert parse_activity_file("tri.fit", data).sport == "other"


def test_fit_workout_name_is_preferred_and_cleaned():
    data = build_fit(
        FILE_ID,
        ("workout", {"wkt_name": "Tempo\x08\x07 run\x1b  \n 5x1k"}),
        ("sport", {"sport": RUNNING, "name": "Run"}),
        _record("07:00:00"),
    )
    assert parse_activity_file("a.fit", data).name == "Tempo run 5x1k"


def test_fit_invalid_reading_is_none():
    data = build_fit(
        FILE_ID,
        _record("07:00:00", heart_rate=120),
        _record("07:00:01", heart_rate=None),
        _record("07:00:02", heart_rate=125),
    )
    assert parse_activity_file("a.fit", data).samples["hr"] == [120.0, None, 125.0]


def test_fit_without_records_is_rejected():
    data = build_fit(FILE_ID, _session(RUNNING))
    with pytest.raises(ParseError, match="^No recorded track points in file$"):
        parse_activity_file("a.fit", data)


def test_fit_workout_file_is_not_an_activity_file():
    data = build_fit(("file_id", {"type": FILE_WORKOUT}), ("workout", {"wkt_name": "Tempo"}))
    with pytest.raises(ParseError, match="^Not an activity file$"):
        parse_activity_file("plan.fit", data)


def test_non_fit_bytes_are_not_an_activity_file():
    with pytest.raises(ParseError, match="^Not an activity file$"):
        parse_activity_file("photo.fit", b"\xff\xd8\xff\xe0\x00\x10JFIF photo bytes")


def test_truncated_fit_is_damaged():
    data = build_fit(FILE_ID, *_run_records(), _session(RUNNING))
    with pytest.raises(ParseError, match="^The file is damaged or incomplete$"):
        parse_activity_file("a.fit", data[: len(data) - 20])


def test_fit_with_a_wrong_checksum_is_damaged():
    data = bytearray(build_fit(FILE_ID, *_run_records(), _session(RUNNING)))
    data[40] ^= 0xFF
    with pytest.raises(ParseError, match="^The file is damaged or incomplete$"):
        parse_activity_file("a.fit", bytes(data))


def test_fit_array_values_where_one_number_is_expected_are_ignored():
    # FIT lets a field hold an array; a stroke count or heart rate that arrives as an
    # array is not a usable single reading. (Found by fuzzing: it used to crash.)
    data = build_fit(
        FILE_ID,
        _record("07:00:00", heart_rate=(120, 121)),
        _record("07:01:00", heart_rate=125),
        ("length", {"start_time": at("07:00:00"), "total_strokes": (9, 10)}),
        ("lap", {"start_time": at("07:00:00"), "total_elapsed_time": 60.0,
                 "total_distance": 50.0, "sport": SWIMMING}),
        ("lap", {"start_time": at("07:01:00"), "total_elapsed_time": 60.0,
                 "total_distance": 50.0, "total_cycles": (20, 21), "sport": SWIMMING}),
        _session(SWIMMING),
    )

    activity = parse_activity_file("a.fit", data)

    assert activity.samples["hr"] == [None, 125.0]
    assert activity.laps == [
        {"start_t": 0.0, "elapsed_s": 60.0, "distance_m": 50.0},
        {"start_t": 60.0, "elapsed_s": 60.0, "distance_m": 50.0},
    ]


# Pool watches often record distance that only jumps at the end of each length, and
# rests as laps with zero distance. The metrics engine needs the laps to work out
# moving time and distance for swims, so swim laps must always come through.


def test_fit_swim_rest_lap_with_zero_distance_is_kept():
    data = build_fit(
        FILE_ID,
        _record("07:00:00", distance=0.0),
        _record("07:01:00", distance=50.0),
        _record("07:01:30", distance=50.0),
        ("lap", {"start_time": at("07:00:00"), "total_elapsed_time": 60.0,
                 "total_distance": 50.0, "total_cycles": 20, "sport": SWIMMING}),
        ("lap", {"start_time": at("07:01:00"), "total_elapsed_time": 30.0,
                 "total_distance": 0.0, "sport": SWIMMING}),
        _session(SWIMMING, LAP_SWIMMING),
    )

    assert parse_activity_file("swim.fit", data).laps == [
        {"start_t": 0.0, "elapsed_s": 60.0, "distance_m": 50.0, "strokes": 20},
        {"start_t": 60.0, "elapsed_s": 30.0, "distance_m": 0.0},
    ]


def test_fit_pool_swim_with_lengths_but_no_laps_gets_one_lap_per_length():
    data = build_fit(
        FILE_ID,
        _record("07:00:00", distance=0.0),
        _record("07:00:30", distance=25.0),
        _record("07:00:50", distance=25.0),
        _record("07:01:18", distance=50.0),
        ("length", {"start_time": at("07:00:00"), "total_elapsed_time": 30.0,
                    "total_strokes": 18, "length_type": LENGTH_ACTIVE}),
        # A rest between lengths: the watch records an idle length.
        ("length", {"start_time": at("07:00:30"), "total_elapsed_time": 20.0,
                    "length_type": LENGTH_IDLE}),
        ("length", {"start_time": at("07:00:50"), "total_elapsed_time": 28.0,
                    "total_strokes": 17, "length_type": LENGTH_ACTIVE}),
        ("session", {"start_time": at("07:00:00"), "sport": SWIMMING,
                     "sub_sport": LAP_SWIMMING, "pool_length": 25.0}),
    )

    assert parse_activity_file("swim.fit", data).laps == [
        {"start_t": 0.0, "elapsed_s": 30.0, "distance_m": 25.0, "strokes": 18},
        {"start_t": 30.0, "elapsed_s": 20.0, "distance_m": 0.0},
        {"start_t": 50.0, "elapsed_s": 28.0, "distance_m": 25.0, "strokes": 17},
    ]


def test_fit_swim_without_lap_or_length_data_has_no_laps():
    data = build_fit(FILE_ID, _record("07:00:00", distance=0.0), _session(SWIMMING))
    assert parse_activity_file("swim.fit", data).laps is None
