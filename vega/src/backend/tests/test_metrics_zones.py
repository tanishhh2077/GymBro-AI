"""Tests for heart-rate zones and the athlete's maximum heart rate.

With a maximum of 200 bpm the zone edges are 120 (60 %), 140 (70 %),
160 (80 %) and 180 (90 %) bpm.
"""

import datetime as dt

from app.metrics import ZoneTime, athlete_max_hr, heart_rate_zones


def _seconds(zones):
    return [z.seconds for z in zones]


def test_zones_have_the_names_and_ranges_shown_on_the_activity_screen():
    zones = heart_rate_zones({"t": [0, 10], "hr": [100, 100]}, max_hr=200)

    assert [(z.zone, z.name, z.low_pct, z.high_pct) for z in zones] == [
        (1, "Recovery", 0, 60),
        (2, "Easy", 60, 70),
        (3, "Steady", 70, 80),
        (4, "Threshold", 80, 90),
        (5, "Max", 90, None),
    ]
    assert zones[0] == ZoneTime(zone=1, name="Recovery", low_pct=0, high_pct=60, seconds=10.0)


def test_a_reading_on_a_zone_edge_belongs_to_the_higher_zone():
    # Each reading covers 10 s; the None covers nothing; the last reading closes the activity.
    samples = {
        "t": [0, 10, 20, 30, 40, 50, 60],
        "hr": [119, 120, 140, 160, 180, None, 100],
    }

    zones = heart_rate_zones(samples, max_hr=200)

    assert _seconds(zones) == [10.0, 10.0, 10.0, 10.0, 10.0]


def test_exactly_70_percent_of_an_awkward_maximum_is_zone_3():
    # 70 % of 190 is 133 bpm.
    zones = heart_rate_zones({"t": [0, 10], "hr": [133, 133]}, max_hr=190)

    assert _seconds(zones) == [0.0, 0.0, 10.0, 0.0, 0.0]


def test_zone_time_is_weighted_by_time_not_by_sample_count():
    # 100 bpm for 5 s (zone 1), then 150 bpm for 30 s (zone 3).
    zones = heart_rate_zones({"t": [0, 5, 35], "hr": [100, 150, 150]}, max_hr=200)

    assert _seconds(zones) == [5.0, 0.0, 30.0, 0.0, 0.0]


def test_a_long_recording_pause_adds_no_zone_time():
    zones = heart_rate_zones({"t": [0, 10, 200], "hr": [150, 150, 150]}, max_hr=200)

    assert _seconds(zones) == [0.0, 0.0, 10.0, 0.0, 0.0]


def test_a_zero_heart_rate_reading_adds_no_zone_time():
    zones = heart_rate_zones({"t": [0, 10, 20], "hr": [0, 100, 100]}, max_hr=200)

    assert _seconds(zones) == [10.0, 0.0, 0.0, 0.0, 0.0]


def test_no_zones_without_a_maximum_heart_rate():
    assert heart_rate_zones({"t": [0, 10], "hr": [150, 150]}, max_hr=None) is None


def test_no_zones_without_heart_rate_data():
    assert heart_rate_zones({"t": [0, 10], "distance": [0, 40]}, max_hr=200) is None
    assert heart_rate_zones({"t": [0, 10], "hr": [None, None]}, max_hr=200) is None


def test_max_heart_rate_set_by_the_athlete_wins():
    assert athlete_max_hr(185, birth_year=1990, on=dt.date(2026, 12, 5)) == 185


def test_max_heart_rate_falls_back_to_220_minus_age():
    # Born 1990, so 36 in 2026: 220 - 36 = 184.
    assert athlete_max_hr(None, birth_year=1990, on=dt.date(2026, 12, 5)) == 184


def test_max_heart_rate_is_unknown_without_a_maximum_or_a_birth_year():
    assert athlete_max_hr(None, birth_year=None, on=dt.date(2026, 12, 5)) is None
