"""Exercise-agnostic repetition detector: thresholds are fractions of each
recording's own range of its main joint angle, so one config serves every
exercise in the catalog."""
import pytest

from gymbro_ml.contracts import ContractError, FeatureSequence
from gymbro_ml.evaluation.baselines import load_baseline_config
from gymbro_ml.evaluation.relative import DEFAULT_CONFIG_PATH, relative_state_machine
from gymbro_ml.exercises import exercise

CHANNELS = ("elbow_angle_deg", "shoulder_angle_deg", "hip_angle_deg", "knee_angle_deg", "ankle_angle_deg")
CONFIG = load_baseline_config(DEFAULT_CONFIG_PATH)


def seq(channel, samples, dt=0.1, masked=()):
    """One channel filled from `samples` (None or an index in `masked` = missing)."""
    c = CHANNELS.index(channel)
    values, mask = [], []
    for i, v in enumerate(samples):
        missing = v is None or i in masked
        row = [None] * 5
        if not missing:
            row[c] = float(v)
        values.append(tuple(row))
        mask.append(tuple(x is not None for x in row))
    times = tuple(round(i * dt, 6) for i in range(len(samples)))
    return FeatureSequence(
        recording_id="r", feature_set="body-angles-2d", feature_version=1, side="left", side_selection="explicit",
        channels=CHANNELS, times=times, dt=tuple(None if i == 0 else dt for i in range(len(samples))),
        values=tuple(values), mask=tuple(mask), normalization={"scheme": "none"})


# One cycle sampled every 0.1 s: hold at the start position, move to the turnaround and back.
def cycle(start, turn):
    mid = (start + turn) / 2
    return [start, start, mid, turn, turn, mid, start, start]


def test_counts_squats_from_the_knee_angle():
    # Standing 170 degrees, bottom 80: three cycles -> three repetitions.
    out = relative_state_machine(seq("knee_angle_deg", cycle(170, 80) * 3), exercise("back-squat"), CONFIG)
    assert out.status == "ok" and len(out.repetitions) == 3
    first = out.repetitions[0]
    # Samples 0-1 are at the top, sample 3 (t=0.3) is the first at the bottom, and
    # sample 6 (t=0.6) is the first back at the top.
    assert (first.start, first.bottom, first.end) == (pytest.approx(0.1), pytest.approx(0.3), pytest.approx(0.6))
    assert out.method == "relative-state-machine" and out.params["params"]["channel"] == "knee_angle_deg"


def test_same_config_counts_a_movement_whose_angle_grows_at_the_turnaround():
    # Triceps pushdown: elbow starts bent (60) and is straightest (160) at the turnaround.
    out = relative_state_machine(seq("elbow_angle_deg", cycle(60, 160) * 2), exercise("triceps-pushdown"), CONFIG)
    assert len(out.repetitions) == 2
    assert out.params["params"]["turnaround"] == "max"


def test_reading_the_wrong_direction_finds_inverted_cycles_not_the_real_ones():
    # The same pushdown signal read as if the angle shrank at the turnaround starts
    # "repetitions" from the straight-arm position, so the catalog direction matters.
    wrong = relative_state_machine(seq("elbow_angle_deg", cycle(60, 160) * 2), exercise("biceps-curl"), CONFIG)
    right = relative_state_machine(seq("elbow_angle_deg", cycle(60, 160) * 2), exercise("triceps-pushdown"), CONFIG)
    assert [r.bottom for r in wrong.repetitions] != [r.bottom for r in right.repetitions]


def test_almost_no_movement_is_unavailable_not_zero_or_many_reps():
    still = [170, 171, 169, 170, 172, 170, 169, 171] * 3  # 3 degrees of jitter
    out = relative_state_machine(seq("knee_angle_deg", still), exercise("back-squat"), CONFIG)
    assert out.status == "unavailable" and out.repetitions == ()
    assert "range" in out.unavailable_reason


def test_a_masked_stretch_mid_repetition_is_not_bridged():
    samples = cycle(170, 80) * 3
    # Hide the whole second cycle's descent and bottom (samples 9-12).
    out = relative_state_machine(seq("knee_angle_deg", samples, masked=(9, 10, 11, 12)), exercise("back-squat"), CONFIG)
    assert len(out.repetitions) == 2
    assert any(u.start <= 0.9 and u.end >= 1.2 for u in out.unavailable)


def test_partial_movement_is_not_a_repetition():
    # A quarter squat (170 -> 150) between two full squats (170 -> 80).
    samples = cycle(170, 80) + cycle(170, 150) + cycle(170, 80)
    out = relative_state_machine(seq("knee_angle_deg", samples), exercise("back-squat"), CONFIG)
    assert len(out.repetitions) == 2


def test_missing_channel_and_empty_input_are_reported():
    empty = seq("knee_angle_deg", [])
    assert relative_state_machine(empty, exercise("back-squat"), CONFIG).status == "unavailable"
    only_elbow = seq("elbow_angle_deg", cycle(170, 80) * 2)
    out = relative_state_machine(only_elbow, exercise("back-squat"), CONFIG)  # knee never observed
    assert out.status == "unavailable"
    with pytest.raises(ContractError):
        relative_state_machine(seq("knee_angle_deg", cycle(170, 80)), exercise("back-squat"), {"method": "x"})


def test_config_is_labelled_unvalidated():
    assert CONFIG["status"] == "unvalidated-defaults"


def test_a_single_missed_sample_can_be_bridged_when_configured():
    # Pose detectors commonly miss one frame. Version 1 abandons the repetition in
    # progress; `bridge_masked_s` drops a short masked run so it becomes an
    # ordinary time gap, which max_gap_s already tolerates.
    samples = cycle(170, 80) * 3
    one_miss = seq("knee_angle_deg", samples, masked=(10,))
    assert len(relative_state_machine(one_miss, exercise("back-squat"), CONFIG).repetitions) == 2
    bridging = {**CONFIG, "methodVersion": "2", "params": {**CONFIG["params"], "bridge_masked_s": 0.25}}
    out = relative_state_machine(one_miss, exercise("back-squat"), bridging)
    assert len(out.repetitions) == 3 and out.method_version == "2"
    # A long masked stretch is still not bridged.
    long_miss = seq("knee_angle_deg", samples, masked=(9, 10, 11, 12))
    assert len(relative_state_machine(long_miss, exercise("back-squat"), bridging).repetitions) == 2
    for bad in (-0.1, 0.3, "x"):  # must be a number from 0 to max_gap_s
        with pytest.raises(ContractError):
            relative_state_machine(one_miss, exercise("back-squat"),
                                   {**bridging, "params": {**bridging["params"], "bridge_masked_s": bad}})


def test_version_two_config_bridges_short_misses_and_stays_unvalidated():
    v2 = load_baseline_config(DEFAULT_CONFIG_PATH.with_name("relative-state-machine-v2.json"))
    assert v2["methodVersion"] == "2" and v2["status"] == "unvalidated-defaults"
    assert v2["params"]["bridge_masked_s"] == v2["params"]["max_gap_s"] == 0.5
    one_miss = seq("knee_angle_deg", cycle(170, 80) * 3, masked=(10,))
    assert len(relative_state_machine(one_miss, exercise("back-squat"), v2).repetitions) == 3


def test_bridged_time_is_still_reported_and_the_setting_needs_version_two():
    samples = cycle(170, 80) * 3
    v2 = load_baseline_config(DEFAULT_CONFIG_PATH.with_name("relative-state-machine-v2.json"))
    out = relative_state_machine(seq("knee_angle_deg", samples, masked=(10,)), exercise("back-squat"), v2)
    assert len(out.repetitions) == 3
    # Sample 10 (t = 1.0 s) was never observed: the span between its observed
    # neighbours stays declared even though the repetition was carried across it.
    assert any(u.start == pytest.approx(0.9) and u.end == pytest.approx(1.1) and "bridged" in u.reason
               for u in out.unavailable)
    starts = [u.start for u in out.unavailable]
    assert starts == sorted(starts) and all(a.end <= b.start for a, b in zip(out.unavailable, out.unavailable[1:]))
    with pytest.raises(ContractError):  # a version 1 label must not hide version 2 behaviour
        relative_state_machine(seq("knee_angle_deg", samples), exercise("back-squat"),
                               {**CONFIG, "params": {**CONFIG["params"], "bridge_masked_s": 0.25}})


def test_malformed_sequences_are_rejected_with_and_without_bridging():
    import dataclasses

    good = seq("knee_angle_deg", cycle(170, 80) * 3)
    short = dataclasses.replace(good, values=good.values[:10], mask=good.mask[:10])
    v2 = load_baseline_config(DEFAULT_CONFIG_PATH.with_name("relative-state-machine-v2.json"))
    for config in (CONFIG, v2):
        with pytest.raises(ContractError):
            relative_state_machine(short, exercise("back-squat"), config)
