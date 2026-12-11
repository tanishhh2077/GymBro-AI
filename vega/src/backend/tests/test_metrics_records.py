"""Tests for best efforts within an activity and for new personal records."""

from app.metrics import BestEffort, PersonalRecord, best_efforts, new_records


def _two_speeds(first_speed, second_speed):
    """600 m at the first speed, then 600 m at the second, one sample a second."""
    first_s = 600 / first_speed
    total_s = int(first_s + 600 / second_speed)
    t = list(range(total_s + 1))
    distance = [first_speed * s if s <= first_s else 600 + second_speed * (s - first_s) for s in t]
    return {"t": t, "distance": distance}


def test_fastest_kilometre_of_a_run_that_speeds_up():
    # 3 m/s for 200 s, then 6 m/s for 100 s. The fastest 1,000 m is the last
    # 400 m of the slow part (133.3 s) plus all of the fast part (100 s),
    # starting where the distance is 200 m, at 66.7 s.
    efforts = best_efforts(_two_speeds(3.0, 6.0))

    assert efforts == [BestEffort(distance_m=1000.0, elapsed_s=233.3, start_t=66.7)]


def test_fastest_kilometre_of_a_run_that_slows_down_ends_between_two_samples():
    # 6 m/s for 100 s, then 3 m/s for 200 s. The fastest 1,000 m starts at
    # 0 s and ends at 233.3 s, which is between two samples.
    efforts = best_efforts(_two_speeds(6.0, 3.0))

    assert efforts == [BestEffort(distance_m=1000.0, elapsed_s=233.3, start_t=0.0)]


def test_only_distances_the_activity_covers_get_a_best_effort():
    # 5 m/s for 5,000 m: 1 km takes 200 s and 5 km takes 1,000 s; no 10 km.
    t = list(range(1001))
    samples = {"t": t, "distance": [5.0 * s for s in t]}

    efforts = best_efforts(samples)

    assert [(e.distance_m, e.elapsed_s) for e in efforts] == [(1000.0, 200.0), (5000.0, 1000.0)]


def test_best_effort_across_a_distance_dropout_uses_the_readings_around_it():
    samples = {"t": [0, 100, 200, 300], "distance": [0, None, None, 1500]}

    assert [(e.distance_m, e.elapsed_s) for e in best_efforts(samples)] == [(1000.0, 200.0)]


def test_best_efforts_over_other_distances_for_example_swims():
    samples = {"t": [0, 50, 100, 130], "distance": [0, 50, 100, 125]}

    efforts = best_efforts(samples, distances_m=(100.0,))

    # 1 m/s for the first 100 m, 0.83 m/s after: the first 100 m is fastest.
    assert efforts == [BestEffort(distance_m=100.0, elapsed_s=100.0, start_t=0.0)]


def test_no_best_efforts_without_distance():
    assert best_efforts({"t": [0, 30], "hr": [120, 130]}) == []
    assert best_efforts({"t": [], "distance": []}) == []
    assert best_efforts({"t": [0], "distance": [0.0]}) == []


def test_a_faster_effort_is_a_new_record_and_says_by_how_much():
    efforts = [
        BestEffort(distance_m=1000.0, elapsed_s=233.3, start_t=0.0),
        BestEffort(distance_m=5000.0, elapsed_s=1300.0, start_t=0.0),
    ]

    records = new_records(efforts, previous_best_s={1000.0: 240.0, 5000.0: 1290.0})

    assert records == [
        PersonalRecord(distance_m=1000.0, elapsed_s=233.3, previous_s=240.0, improvement_s=6.7)
    ]


def test_the_first_effort_at_a_distance_is_a_record():
    efforts = [BestEffort(distance_m=1000.0, elapsed_s=250.0, start_t=0.0)]

    records = new_records(efforts, previous_best_s={})

    assert records == [
        PersonalRecord(distance_m=1000.0, elapsed_s=250.0, previous_s=None, improvement_s=None)
    ]


def test_equalling_a_record_is_not_a_new_record():
    efforts = [BestEffort(distance_m=1000.0, elapsed_s=233.3, start_t=0.0)]

    assert new_records(efforts, previous_best_s={1000.0: 233.3}) == []
