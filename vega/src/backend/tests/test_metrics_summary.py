"""Tests for the activity summary (the numbers stored on the activities table).

Every expected value below was worked out by hand from the small sample lists.
"""

import pytest

from app.metrics import summarize


def test_elapsed_distance_and_moving_time_of_a_steady_run():
    samples = {"t": [0, 1, 2, 3, 4], "distance": [0, 3, 6, 9, 12]}

    s = summarize(samples, "run")

    assert s.elapsed_s == 4
    assert s.distance_m == 12.0
    assert s.moving_s == 4  # 3 m/s the whole time


def test_moving_time_leaves_out_time_standing_still():
    # Run 30 m, run 30 m, stand for 20 s (distance unchanged), run 30 m.
    samples = {"t": [0, 10, 20, 30, 40, 50], "distance": [0, 30, 60, 60, 60, 90]}

    s = summarize(samples, "run")

    assert s.elapsed_s == 50
    assert s.moving_s == 30


def test_moving_time_across_a_distance_dropout_uses_the_known_readings_around_it():
    # 9 m in the 3 s between the two known readings is 3 m/s: moving.
    samples = {"t": [0, 1, 2, 3, 4], "distance": [0, None, None, 9, 12]}

    s = summarize(samples, "run")

    assert s.moving_s == 4
    assert s.distance_m == 12.0


def test_a_long_recording_pause_without_distance_is_not_moving_time():
    samples = {"t": [0, 1, 2, 602, 603], "distance": [0, 3, 6, 6, 9]}

    s = summarize(samples, "run")

    assert s.elapsed_s == 603
    assert s.moving_s == 3


def test_walking_speed_counts_as_moving_on_a_run_but_not_on_a_ride():
    # 8 m in 10 s is 0.8 m/s: a walk, or a bike that has all but stopped.
    samples = {"t": [0, 10], "distance": [0, 8]}

    assert summarize(samples, "run").moving_s == 10
    assert summarize(samples, "ride").moving_s == 0


def test_moving_time_from_the_speed_channel_when_there_is_no_distance():
    # Intervals: 3.0 moving, 3.0 moving, 0.0 stopped, None unknown (not counted).
    samples = {"t": [0, 1, 2, 3, 4], "speed": [3.0, 3.0, 0.0, None, 3.0]}

    s = summarize(samples, "run")

    assert s.moving_s == 2
    assert s.distance_m is None


def test_speed_channel_does_not_carry_across_a_long_recording_pause():
    samples = {"t": [0, 1, 100], "speed": [3.0, 3.0, 3.0]}

    assert summarize(samples, "run").moving_s == 1


def test_without_distance_gps_or_speed_moving_time_is_unknown():
    samples = {"t": [0, 30, 60], "hr": [100, 110, 120]}

    s = summarize(samples, "strength")

    assert s.elapsed_s == 60
    assert s.moving_s is None
    assert s.distance_m is None


def test_distance_from_gps_when_the_file_has_no_distance_channel():
    # 0.001 degrees of latitude along a meridian is 6,371,000 m * pi / 180 * 0.001
    # = 111.19 m, so two steps are 222.39 m.
    samples = {"t": [0, 10, 20], "lat": [0.0, 0.001, 0.002], "lon": [0.0, 0.0, 0.0]}

    s = summarize(samples, "run")

    assert s.distance_m == 222.4
    assert s.moving_s == 20


def test_gps_dropout_joins_the_known_fixes_with_a_straight_line():
    samples = {"t": [0, 10, 20], "lat": [0.0, None, 0.002], "lon": [0.0, None, 0.0]}

    assert summarize(samples, "run").distance_m == 222.4


def test_pool_swim_takes_distance_and_moving_time_from_its_laps():
    # Two 50 m laps with a 20 s rest lap (no distance) between them.
    samples = {"t": [0, 125], "hr": [120, 130]}
    laps = [
        {"start_t": 0, "elapsed_s": 50, "distance_m": 50},
        {"start_t": 50, "elapsed_s": 20, "distance_m": 0},
        {"start_t": 70, "elapsed_s": 55, "distance_m": 50},
    ]

    s = summarize(samples, "swim", laps)

    assert s.elapsed_s == 125
    assert s.distance_m == 100.0
    assert s.moving_s == 105


def test_average_heart_rate_is_weighted_by_time_not_by_sample_count():
    # 100 bpm for 10 s, then 140 bpm for 30 s: (1000 + 4200) / 40 = 130.
    # (The plain mean of the three readings would be 133.)
    samples = {"t": [0, 10, 40], "hr": [100, 140, 160]}

    s = summarize(samples, "run")

    assert s.avg_hr == 130
    assert s.max_hr == 160


def test_heart_rate_dropouts_are_skipped():
    # 100 bpm for 10 s, unknown for 10 s, 160 bpm for 10 s.
    samples = {"t": [0, 10, 20, 30], "hr": [100, None, 160, 170]}

    s = summarize(samples, "run")

    assert s.avg_hr == 130
    assert s.max_hr == 170


def test_a_heart_rate_of_zero_is_a_lost_sensor_not_a_reading():
    samples = {"t": [0, 10, 20], "hr": [0, 150, 150]}

    s = summarize(samples, "run")

    assert s.avg_hr == 150


def test_heart_rate_during_a_long_recording_pause_is_not_counted():
    # 150 bpm for 10 s, a 90 s pause, then 90 bpm for 10 s: (1500 + 900) / 20.
    samples = {"t": [0, 10, 100, 110], "hr": [150, 150, 90, 90]}

    assert summarize(samples, "run").avg_hr == 120


def test_average_cadence_leaves_out_zero_readings():
    # 80 for 1 s, 0 (coasting) left out, 90 for 1 s, None skipped.
    samples = {"t": [0, 1, 2, 3, 4], "cadence": [80, 0, 90, None, 70]}

    assert summarize(samples, "ride").avg_cadence == 85.0


def test_average_power_keeps_zero_readings():
    samples = {"t": [0, 1, 2, 3], "power": [200, 0, 100, 50]}

    assert summarize(samples, "ride").avg_power_w == 100.0


def test_elevation_gain_ignores_wobbles_smaller_than_the_noise_threshold():
    samples = {"t": [0, 1, 2, 3, 4], "altitude": [100, 101, 100, 101, 100]}

    assert summarize(samples, "run").elevation_gain_m == 0.0


def test_elevation_gain_counts_each_real_climb_from_its_lowest_point():
    # Climb 100 -> 110 (the 102 -> 101 wobble is noise), drop to 104, climb to 112.
    # Gain = (110 - 100) + (112 - 104) = 18. The plain sum of rises would be 19.
    samples = {
        "t": [0, 1, 2, 3, 4, 5, 6, 7, 8],
        "altitude": [100, 102, 101, 105, 110, 108, 104, 106, 112],
    }

    assert summarize(samples, "run").elevation_gain_m == 18.0


def test_elevation_gain_keeps_the_top_of_a_slow_climb():
    samples = {"t": [0, 1, 2, 3, 4, 5], "altitude": [100, 101, 102, 103, 104, 105]}

    assert summarize(samples, "run").elevation_gain_m == 5.0


def test_elevation_gain_skips_altitude_dropouts():
    samples = {"t": [0, 1, 2, 3, 4], "altitude": [100, None, 104, None, 101]}

    assert summarize(samples, "run").elevation_gain_m == 4.0


def test_missing_channels_give_none():
    samples = {"t": [0, 1, 2], "distance": [0, 3, 6]}

    s = summarize(samples, "run")

    assert s.elevation_gain_m is None
    assert s.avg_hr is None
    assert s.max_hr is None
    assert s.avg_cadence is None
    assert s.avg_power_w is None


def test_a_channel_with_only_dropouts_counts_as_missing():
    samples = {"t": [0, 1, 2], "hr": [None, None, None], "altitude": [None, None, None]}

    s = summarize(samples, "run")

    assert s.avg_hr is None
    assert s.max_hr is None
    assert s.elevation_gain_m is None


def test_an_empty_activity_has_zero_elapsed_time_and_no_other_numbers():
    s = summarize({"t": [], "distance": [], "hr": []}, "run")

    assert s.elapsed_s == 0
    assert s.moving_s is None
    assert s.distance_m is None
    assert s.avg_hr is None
    assert s.max_hr is None


def test_a_one_sample_activity_has_no_duration_to_average_over():
    s = summarize({"t": [0], "distance": [0.0], "hr": [120]}, "run")

    assert s.elapsed_s == 0
    assert s.moving_s == 0
    assert s.distance_m == 0.0
    assert s.avg_hr is None  # no time has passed
    assert s.max_hr == 120


@pytest.mark.parametrize(
    "samples",
    [
        {"distance": [0, 1]},  # no time channel
        {"t": [0, 1, 2], "hr": [100, 110]},  # lengths differ
        {"t": [0, 2, 1]},  # time goes backwards
        {"t": [0, None, 2]},  # a sample without a time
    ],
)
def test_samples_that_break_the_input_contract_are_rejected(samples):
    with pytest.raises(ValueError):
        summarize(samples, "run")


def test_an_unknown_sport_is_rejected():
    with pytest.raises(ValueError):
        summarize({"t": [0, 1]}, "rowing")
