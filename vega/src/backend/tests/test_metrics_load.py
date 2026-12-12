"""Tests for the training load of one activity.

Heart-rate load (Banister TRIMP), per minute at heart-rate reserve fraction x:
x * 0.64 * e^(1.92 x). With max 190 and resting 50 bpm:
- 155 bpm: x = 105/140 = 0.75, so 2.0259 per minute;
- 135 bpm: x = 85/140 = 0.6071, so 1.2466 per minute;
- 120 bpm: x = 70/140 = 0.5, so 0.8357 per minute;
- at or above max: x = 1, so 0.64 * e^1.92 = 4.3654 per minute.
"""

from app.metrics import TrainingLoad, training_load


def _steady_hr(minutes, bpm):
    t = list(range(minutes * 60 + 1))
    return {"t": t, "hr": [bpm] * len(t)}


def test_long_run_at_155_bpm_for_95_minutes():
    # 95 * 2.0259 = 192.46. (The activity mock-up shows 168 for this run; the
    # mock-up numbers are made up, and the standard Banister constants give 192.)
    load = training_load(_steady_hr(95, 155), "run", max_hr=190, resting_hr=50)

    assert load == TrainingLoad(value=192.5, method="heart_rate")


def test_easy_run_at_135_bpm_for_37_minutes():
    # 37 * 1.2466 = 46.12
    load = training_load(_steady_hr(37, 135), "run", max_hr=190, resting_hr=50)

    assert load == TrainingLoad(value=46.1, method="heart_rate")


def test_each_reading_adds_its_own_load_so_hard_parts_count_more_than_the_average():
    # 10 min at 155 and 10 min at 120: 10 * 2.0259 + 10 * 0.8357 = 28.62.
    # (20 min at the average, 137.5 bpm, would give only 26.56.)
    t = list(range(1201))
    samples = {"t": t, "hr": [155 if s < 600 else 120 for s in t]}

    load = training_load(samples, "run", max_hr=190, resting_hr=50)

    assert load.value == 28.6


def test_heart_rate_below_resting_adds_no_load():
    load = training_load(_steady_hr(10, 45), "run", max_hr=190, resting_hr=50)

    assert load == TrainingLoad(value=0.0, method="heart_rate")


def test_heart_rate_above_the_maximum_counts_as_the_maximum():
    # 10 * 4.3654 = 43.65
    load = training_load(_steady_hr(10, 200), "run", max_hr=190, resting_hr=50)

    assert load.value == 43.7


def _run_with_a_stop():
    """30 min running at 3 m/s, then 10 min standing still. No heart rate."""
    t = list(range(2401))
    return {"t": t, "distance": [3.0 * min(s, 1800) for s in t]}


def test_without_heart_rate_load_is_moving_minutes_times_the_sport_factor():
    # 30 moving minutes * 1.2 for a run = 36. (Elapsed time would give 48.)
    load = training_load(_run_with_a_stop(), "run", max_hr=190, resting_hr=50)

    assert load == TrainingLoad(value=36.0, method="duration")


def test_without_movement_data_the_estimate_uses_elapsed_minutes():
    # A 45-minute strength session: 45 * 0.8 = 36.
    load = training_load({"t": [0, 2700]}, "strength", max_hr=190, resting_hr=50)

    assert load == TrainingLoad(value=36.0, method="duration")


def test_heart_rate_without_a_known_resting_or_maximum_falls_back_to_the_estimate():
    samples = dict(_run_with_a_stop(), hr=[150] * 2401)

    assert training_load(samples, "run", max_hr=190, resting_hr=None).method == "duration"
    assert training_load(samples, "run", max_hr=None, resting_hr=50).method == "duration"
    # A maximum that is not above resting cannot be used either.
    assert training_load(samples, "run", max_hr=50, resting_hr=60).method == "duration"


def test_an_empty_or_one_sample_activity_has_no_load():
    assert training_load({"t": []}, "run", max_hr=190, resting_hr=50).value == 0.0
    assert training_load({"t": [0], "hr": [150]}, "run", max_hr=190, resting_hr=50).value == 0.0
