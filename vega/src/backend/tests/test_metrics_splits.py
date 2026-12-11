"""Tests for splits: per 1 km for runs and rides, per 100 m for swims.

Expected values are worked out by hand from the sample lists.
"""

from app.metrics import Split, compute_splits


def _run_with_a_slow_finish():
    """4 m/s for 2,000 m (500 s), then 2 m/s for 500 m (250 s), one sample a second.

    Heart rate is 140 for the first 250 s, 150 until 500 s, then 160.
    """
    t = list(range(751))
    distance = [4.0 * s if s <= 500 else 2000.0 + 2.0 * (s - 500) for s in t]
    hr = [140 if s < 250 else 150 if s < 500 else 160 for s in t]
    return {"t": t, "distance": distance, "hr": hr}


def test_run_splits_are_per_kilometre_with_a_partial_last_split():
    splits = compute_splits(_run_with_a_slow_finish(), "run")

    assert splits == [
        Split(index=1, distance_m=1000.0, elapsed_s=250.0, pace_s=250.0, pace_unit="s/km",
              avg_hr=140, partial=False),
        Split(index=2, distance_m=1000.0, elapsed_s=250.0, pace_s=250.0, pace_unit="s/km",
              avg_hr=150, partial=False),
        # 500 m in 250 s is 500 s per km.
        Split(index=3, distance_m=500.0, elapsed_s=250.0, pace_s=500.0, pace_unit="s/km",
              avg_hr=160, partial=True),
    ]  # fmt: skip


def test_a_split_boundary_between_two_samples_is_found_by_interpolation():
    # 600 m by 10 s and 1,200 m by 20 s: 1,000 m is passed at 10 + 400/600 * 10 = 16.67 s.
    # Split heart rate: 100 bpm for 10 s and 200 bpm for 6.67 s, average 140.
    samples = {"t": [0, 10, 20], "distance": [0, 600, 1200], "hr": [100, 200, 200]}

    splits = compute_splits(samples, "ride")

    assert splits == [
        Split(index=1, distance_m=1000.0, elapsed_s=16.7, pace_s=16.7, pace_unit="s/km",
              avg_hr=140, partial=False),
        Split(index=2, distance_m=200.0, elapsed_s=3.3, pace_s=16.7, pace_unit="s/km",
              avg_hr=200, partial=True),
    ]  # fmt: skip


def test_swim_splits_are_per_100_metres_with_pace_per_100_metres():
    samples = {"t": [0, 50, 100, 130], "distance": [0, 50, 100, 125]}

    splits = compute_splits(samples, "swim")

    assert splits == [
        Split(index=1, distance_m=100.0, elapsed_s=100.0, pace_s=100.0, pace_unit="s/100m",
              avg_hr=None, partial=False),
        # 25 m in 30 s is 120 s per 100 m.
        Split(index=2, distance_m=25.0, elapsed_s=30.0, pace_s=120.0, pace_unit="s/100m",
              avg_hr=None, partial=True),
    ]  # fmt: skip


def test_pool_swim_splits_from_laps_and_no_partial_split_when_ending_on_a_boundary():
    # 50 m in 50 s, a 20 s rest, 50 m in 55 s: 100 m is reached at 125 s.
    samples = {"t": [0, 125]}
    laps = [
        {"start_t": 0, "elapsed_s": 50, "distance_m": 50},
        {"start_t": 50, "elapsed_s": 20, "distance_m": 0},
        {"start_t": 70, "elapsed_s": 55, "distance_m": 50},
    ]

    splits = compute_splits(samples, "swim", laps)

    assert splits == [
        Split(index=1, distance_m=100.0, elapsed_s=125.0, pace_s=125.0, pace_unit="s/100m",
              avg_hr=None, partial=False),
    ]  # fmt: skip


def test_a_distance_dropout_is_bridged_by_the_readings_around_it():
    # 1,500 m in 300 s with nothing recorded in between: 1,000 m is passed at 200 s.
    samples = {"t": [0, 100, 200, 300], "distance": [0, None, None, 1500]}

    splits = compute_splits(samples, "run")

    assert [(s.index, s.distance_m, s.elapsed_s, s.pace_s, s.partial) for s in splits] == [
        (1, 1000.0, 200.0, 200.0, False),
        (2, 500.0, 100.0, 200.0, True),
    ]


def test_no_splits_without_distance():
    assert compute_splits({"t": [0, 30, 60], "hr": [100, 110, 120]}, "strength") == []


def test_no_splits_for_an_empty_or_one_sample_activity():
    assert compute_splits({"t": [], "distance": []}, "run") == []
    assert compute_splits({"t": [0], "distance": [0.0]}, "run") == []
