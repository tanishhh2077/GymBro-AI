"""Deterministic repetition baselines on hand-built elbow-angle traces.

Traces are generated from keyframes sampled every 0.05 s, so on a straight
segment the angle changes by a fixed step (90 degrees per second -> 4.5 per
sample). That keeps every threshold crossing hand-computable; the comments
show the arithmetic. Keyframe generation creates synthetic ground truth; it is
not interpolation of missing observations.

Default state-machine thresholds (configs/baselines/state-machine-v1.json):
top 155, descend 145, bottom 105, ascend 115, max gap 0.25 s.
"""
import copy
import dataclasses
import math
from pathlib import Path

import pytest

from gymbro_ml.contracts import ContractError, FeatureSequence
from gymbro_ml.evaluation.baselines import (
    load_baseline_config,
    peak_count_baseline,
    state_machine_baseline,
)
from gymbro_ml.evaluation.metrics import evaluate_recording

from .helpers import annotation, reps

CONFIG_DIR = Path(__file__).resolve().parents[2] / "configs" / "baselines"
SM = load_baseline_config(CONFIG_DIR / "state-machine-v1.json")
PEAK = load_baseline_config(CONFIG_DIR / "peak-count-v1.json")
DT = 0.05


def keyframes(points, jitter=None):
    """Sample a piecewise-linear trace every DT seconds from (time, value)."""
    times, values = [], []
    n = int(round(points[-1][0] / DT))
    for i in range(n + 1):
        t = round(i * DT, 10)
        for (t0, v0), (t1, v1) in zip(points, points[1:]):
            if t0 <= t <= t1:
                v = v0 if t1 == t0 else v0 + (v1 - v0) * (t - t0) / (t1 - t0)
                break
        if jitter:
            v += jitter(i, t)
        times.append(t)
        values.append(round(v, 9))
    return times, values


def seq(times, values, channel="elbow_angle_deg", hidden=lambda t: False):
    """FeatureSequence with one channel; samples where hidden(t) is true are masked."""
    vals, mask, dts = [], [], []
    for i, (t, v) in enumerate(zip(times, values)):
        observed = not hidden(t)
        vals.append((v if observed else None,))
        mask.append((observed,))
        dts.append(None if i == 0 else round(t - times[i - 1], 10))
    return FeatureSequence(
        recording_id="rec-1", feature_set="bench-side-2d", feature_version=1, side="left",
        side_selection="test", channels=(channel,), times=tuple(times), dt=tuple(dts),
        values=tuple(vals), mask=tuple(mask),
    )


def times_of(pred):
    return [(r.start, r.bottom, r.end) for r in pred.repetitions]


def approx_reps(pred, expected):
    got = times_of(pred)
    assert len(got) == len(expected), got
    for g, e in zip(got, expected):
        assert g == pytest.approx(e), (got, expected)


TWO_REPS = keyframes([(0, 170), (0.5, 170), (1.5, 80), (2.5, 170), (3.0, 170), (4.0, 80), (5.0, 170), (5.5, 170)])


def test_shipped_configs_are_marked_unvalidated_and_echoed():
    for cfg in (SM, PEAK):
        assert cfg["status"] == "unvalidated-defaults"
        assert "not scientific standards" in cfg["note"]
    p = state_machine_baseline(seq(*TWO_REPS), SM)
    assert p.params == SM and p.method == "hysteresis-state-machine" and p.method_version == "1"
    p = peak_count_baseline(seq(*TWO_REPS), PEAK)
    assert p.params == PEAK and p.method == "peak-count"


def test_state_machine_clean_reps():
    # Rep 1: descent from 0.5 at 90 deg/s -> 0.65 is the last sample >= 155
    # (156.5), so start 0.65. Minimum 80 at 1.5 -> bottom 1.5. Ascent first
    # reaches >= 155 at 2.35 (80 + 0.85*90 = 156.5) -> end 2.35.
    # Rep 2 is the same shape shifted by 2.5 s: (3.15, 4.0, 4.85).
    p = state_machine_baseline(seq(*TWO_REPS), SM)
    assert p.status == "ok" and p.unavailable == ()
    approx_reps(p, [(0.65, 1.5, 2.35), (3.15, 4.0, 4.85)])


def test_peak_count_clean_reps():
    # Turnarounds by 30-degree prominence: top 170 first reached at 0.0, bottom
    # 80 at 1.5, top again first reached at 2.5, bottom 4.0, final top 5.0.
    p = peak_count_baseline(seq(*TWO_REPS), PEAK)
    assert p.status == "ok"
    approx_reps(p, [(0.0, 1.5, 2.5), (2.5, 4.0, 5.0)])


PEAK2 = load_baseline_config(CONFIG_DIR / "peak-count-v2.json")
# Top pause 2.5-3.5 with a single +3 jitter spike at 3.3 (173 degrees).
SPIKED = keyframes([(0, 170), (0.5, 170), (1.5, 80), (2.5, 170), (3.5, 170), (4.5, 80), (5.5, 170), (6.0, 170)],
                   lambda i, t: 3 if abs(t - 3.3) < 1e-9 else 0)


def test_peak_count_v1_timing_follows_the_jitter_spike():
    # v1 uses the turnaround sample itself: the top of the pause is the spike
    # at 3.3, so rep 1 "ends" 0.8 s after the arm reached the top at 2.5.
    approx_reps(peak_count_baseline(seq(*SPIKED), PEAK), [(0.0, 1.5, 3.3), (3.3, 4.5, 5.5)])


def test_peak_count_v2_band_timing_ignores_the_jitter_spike():
    # With band 0.12 (exact in this hand check; the shipped default is 0.1):
    # rep 1 start: preceding top 170 at 0.0, bottom 80 -> threshold
    #   170 - 0.12*90 = 159.2; last sample >= 159.2 before 1.5 is 0.6 (161.0).
    # rep 1 end: following top is the 173 spike -> 173 - 0.12*93 = 161.84;
    #   first sample >= 161.84 after 1.5 is 2.45 (165.5; 2.40 gives 161.0).
    # rep 2 start: preceding top 173 -> 161.84; last sample >= it before 4.5
    #   is 3.55 (165.5; 3.60 gives 161.0).
    # rep 2 end: following top 170 at 5.5 -> 159.2; rising 90 deg/s from 80
    #   at 4.5, the first sample >= 159.2 is 5.4 (161.0; 5.35 gives 156.5).
    cfg = copy.deepcopy(PEAK2)
    cfg["params"]["top_band_fraction"] = 0.12
    p = peak_count_baseline(seq(*SPIKED), cfg)
    approx_reps(p, [(0.6, 1.5, 2.45), (3.55, 4.5, 5.4)])
    assert p.method_version == "2" and p.params == cfg


def test_peak_count_v2_shipped_config_and_counts_match_v1():
    assert PEAK2["status"] == "unvalidated-defaults" and PEAK2["params"]["top_band_fraction"] == 0.1
    # The band rule moves boundaries only; turnarounds, and so counts, are v1's.
    for tr in (TWO_REPS, SPIKED, PARTIAL):
        v1 = peak_count_baseline(seq(*tr), PEAK).repetitions
        v2 = peak_count_baseline(seq(*tr), PEAK2).repetitions
        assert [r.bottom for r in v1] == [r.bottom for r in v2]
        assert all(a.start <= b.start and b.end <= a.end for a, b in zip(v1, v2))


def test_peak_count_v2_still_bridges_masked_gaps():
    # Same masked gap as the v1 test below: v2 still reports rep 1 with the
    # bottom at 1.8 (the first sample after the gap); only boundaries move.
    hidden = lambda t: 1.2 <= t < 1.8
    p = peak_count_baseline(seq(*TWO_REPS, hidden=hidden), PEAK2)
    assert [round(r.bottom, 6) for r in p.repetitions] == [1.8, 4.0]
    assert p.unavailable == ()


@pytest.mark.parametrize("bad", [0, 1, -0.1, 1.5, "0.1", None])
def test_peak_count_v2_rejects_bad_band(bad):
    cfg = copy.deepcopy(PEAK2)
    cfg["params"]["top_band_fraction"] = bad
    with pytest.raises(ContractError, match="top_band_fraction"):
        peak_count_baseline(seq(*TWO_REPS), cfg)


PARTIAL = keyframes([(0, 170), (0.5, 170), (1.0, 125), (1.5, 170), (2.0, 170)])


def test_partial_cycle_is_not_a_rep_for_state_machine_but_is_for_peak_counter():
    # Down to 125: below the descend threshold 145 but never to the bottom
    # threshold 105, then back to the top -> no rep for the state machine.
    # The raw peak counter sees a 45-degree dip (>= 30 prominence) and counts it,
    # which is the failure this baseline is kept to expose.
    assert state_machine_baseline(seq(*PARTIAL), SM).repetitions == ()
    assert len(peak_count_baseline(seq(*PARTIAL), PEAK).repetitions) == 1


def test_pauses_with_jitter_do_not_double_count():
    # 2 s pause at the bottom and 1 s at the top, both with +/-3 degree jitter
    # on alternate samples: one rep each for both methods.
    jitter = lambda i, t: (3 if i % 2 else -3) if (1.5 < t < 3.5 or 4.5 < t < 5.5) else 0
    tr = keyframes([(0, 170), (0.5, 170), (1.5, 80), (3.5, 80), (4.5, 168), (5.5, 168), (6.5, 80), (7.5, 170)], jitter)
    p = state_machine_baseline(seq(*tr), SM)
    assert len(p.repetitions) == 2
    # The bottom is the extremum inside the BOTTOM state: 80 - 3 = 77 at the
    # first jittered sample after 1.5 that was pushed down (1.55 is i=31, odd,
    # so +3; 1.6 is i=32, even, so -3 -> 77).
    assert p.repetitions[0].bottom == pytest.approx(1.6)
    assert len(peak_count_baseline(seq(*tr), PEAK).repetitions) == 2


def test_bounce_at_bottom_counts_once_for_state_machine_twice_for_peak_counter():
    # 80 at 1.5, up to 125 at 2.0, back down to 85 at 2.4, then up to 170.
    # State machine: BOTTOM -> ASCENDING (>=115) -> back to BOTTOM (<=105) ->
    # top: one rep with bottom at the overall minimum 1.5.
    # Peak counter: rise of 45 confirms a bottom, drop of 40 confirms a top,
    # so it reports two reps.
    tr = keyframes([(0, 170), (0.5, 170), (1.5, 80), (2.0, 125), (2.4, 85), (3.4, 170), (4.0, 170)])
    p = state_machine_baseline(seq(*tr), SM)
    assert len(p.repetitions) == 1 and p.repetitions[0].bottom == pytest.approx(1.5)
    assert len(peak_count_baseline(seq(*tr), PEAK).repetitions) == 2


def test_deeper_second_dip_moves_the_bottom():
    # 80 at 1.5, up to 125 at 2.0 (ASCENDING), then down to 70 at 2.5, which
    # is deeper: re-entering BOTTOM must move the bottom time to 2.5.
    tr = keyframes([(0, 170), (0.5, 170), (1.5, 80), (2.0, 125), (2.5, 70), (3.5, 170), (4.0, 170)])
    p = state_machine_baseline(seq(*tr), SM)
    assert len(p.repetitions) == 1 and p.repetitions[0].bottom == pytest.approx(2.5)


def test_peak_counter_merges_bottoms_closer_than_min_separation():
    # Bottom 80 at 1.5, bump to 115 at 1.65 (rise 35 >= 30 prominence), second
    # bottom 75 at 1.8 (drop 40). The bottoms are 0.3 s apart (< 0.5 s), so the
    # shallower one (80) and the lower surrounding top (115) are removed: one
    # rep with its bottom at the deeper 1.8. With separation 0 it splits in two.
    tr = keyframes([(0, 170), (0.5, 170), (1.5, 80), (1.65, 115), (1.8, 75), (2.8, 170), (3.2, 170)])
    approx_reps(peak_count_baseline(seq(*tr), PEAK), [(0.0, 1.8, 2.8)])
    cfg = copy.deepcopy(PEAK)
    cfg["params"]["min_separation_s"] = 0.0
    approx_reps(peak_count_baseline(seq(*tr), cfg), [(0.0, 1.5, 1.65), (1.65, 1.8, 2.8)])


ONE_REP = keyframes([(0, 170), (0.5, 170), (1.5, 80), (2.5, 170), (3.0, 170), (4.0, 80), (5.0, 170), (5.5, 170)])


def test_masked_interval_aborts_state_machine_but_peak_counter_bridges_it():
    # Samples in [1.2, 1.8) are masked during rep 1. Last observation before
    # the gap is 1.15 (angle 111.5, still DESCENDING). The state machine
    # aborts, marks [1.15, 2.35) unavailable (2.35 is the first confirmed top
    # after the gap) and counts only rep 2. The peak counter joins 111.5 at
    # 1.15 to 107 at 1.8, calls 1.8 the bottom and still reports rep 1, with a
    # bottom time 0.3 s away from the true 1.5.
    hidden = lambda t: 1.2 <= t < 1.8
    s = seq(*ONE_REP, hidden=hidden)
    p = state_machine_baseline(s, SM)
    approx_reps(p, [(3.15, 4.0, 4.85)])
    assert [(u.start, u.end) for u in p.unavailable] == [pytest.approx((1.15, 2.35))]
    assert p.unavailable[0].reason == "masked-observation"
    q = peak_count_baseline(s, PEAK)
    approx_reps(q, [(0.0, 1.8, 2.5), (2.5, 4.0, 5.0)])
    assert q.unavailable == ()


def test_absent_frames_longer_than_max_gap_abort_like_masks():
    # The frames in [1.2, 1.8) are missing altogether: the observed dt jumps
    # from 1.15 to 1.8 (0.65 s > 0.25 s), which aborts the cycle.
    t, v = ONE_REP
    keep = [i for i, x in enumerate(t) if not (1.2 <= x < 1.8)]
    p = state_machine_baseline(seq([t[i] for i in keep], [v[i] for i in keep]), SM)
    assert len(p.repetitions) == 1
    assert p.unavailable[0].reason == "observation-gap"
    assert (p.unavailable[0].start, p.unavailable[0].end) == pytest.approx((1.15, 2.35))


def test_short_gap_within_max_gap_is_tolerated():
    # One missing frame (dt 0.1 s <= 0.25 s) mid-descent does not abort.
    t, v = ONE_REP
    keep = [i for i, x in enumerate(t) if x != 1.0]
    p = state_machine_baseline(seq([t[i] for i in keep], [v[i] for i in keep]), SM)
    assert len(p.repetitions) == 2 and p.unavailable == ()


def test_fully_hidden_rep_is_reported_as_missed_in_unavailable_time():
    # Rep 1 happens entirely while the pose is lost. Neither method can count
    # it, but only the state machine says it could not see that time, so the
    # evaluator can separate "missed while blind" from "missed while looking".
    hidden = lambda t: 0.6 <= t < 2.4
    s = seq(*ONE_REP, hidden=hidden)
    ref = annotation(reps((0.5, 1.5, 2.5), (3.0, 4.0, 5.0)), coverage=(0.0, 5.5))
    sm = evaluate_recording(ref, state_machine_baseline(s, SM), 0.25).to_json()
    pk = evaluate_recording(ref, peak_count_baseline(s, PEAK), 0.25).to_json()
    assert sm["falseNegatives"] == 1 and sm["missedInUnavailable"] == 1
    assert sm["coverage"]["fraction"] < 1.0
    assert pk["falseNegatives"] == 1 and pk["missedInUnavailable"] == 0
    assert pk["coverage"]["fraction"] == 1.0


def test_state_machine_waits_for_confirmed_top_at_start():
    # The clip starts mid-descent at 102.5 degrees, reaches 80 at 0.25 and
    # rises at 90 deg/s, first reaching >= 155 at 1.1 (80 + 0.85*90 = 156.5).
    # Without a confirmed top that partial first cycle is not counted and
    # [0.0, 1.1) is unavailable. The following full cycle is counted.
    tr = keyframes([(0, 102.5), (0.25, 80), (1.25, 170), (1.75, 170), (2.75, 80), (3.75, 170), (4.0, 170)])
    p = state_machine_baseline(seq(*tr), SM)
    assert len(p.repetitions) == 1
    assert (p.unavailable[0].start, p.unavailable[0].end) == pytest.approx((0.0, 1.1))
    assert p.unavailable[0].reason == "awaiting-confirmed-top"


def test_implausible_durations_are_rejected():
    # A 0.3 s dip (start 0.5, end 0.8) is shorter than min 0.5 s.
    fast = keyframes([(0, 170), (0.5, 170), (0.65, 80), (0.8, 170), (1.5, 170)])
    assert state_machine_baseline(seq(*fast), SM).repetitions == ()
    # A slow cycle at 90/7 deg/s: last sample >= 155 at 1.65, first >= 155
    # again at 13.35, so 11.7 s, longer than the 10 s maximum.
    slow = keyframes([(0, 170), (0.5, 170), (7.5, 80), (14.5, 170), (15.0, 170)])
    assert state_machine_baseline(seq(*slow), SM).repetitions == ()
    # Relaxing the max duration accepts it, showing the rejection is the cause.
    cfg = copy.deepcopy(SM)
    cfg["params"]["max_rep_duration_s"] = 20.0
    assert len(state_machine_baseline(seq(*slow), cfg).repetitions) == 1


def test_bottom_is_max_mirrors_the_signal():
    t, v = TWO_REPS
    cfg = copy.deepcopy(SM)
    cfg["params"].update(bottom_is="max", channel="neg", top_threshold=-155.0, descend_threshold=-145.0,
                         bottom_threshold=-105.0, ascend_threshold=-115.0)
    p = state_machine_baseline(seq(t, [-x for x in v], channel="neg"), cfg)
    approx_reps(p, [(0.65, 1.5, 2.35), (3.15, 4.0, 4.85)])
    pcfg = copy.deepcopy(PEAK)
    pcfg["params"].update(bottom_is="max", channel="neg")
    approx_reps(peak_count_baseline(seq(t, [-x for x in v], channel="neg"), pcfg), [(0.0, 1.5, 2.5), (2.5, 4.0, 5.0)])


def test_wrist_height_config_on_hand_built_wrist_trace():
    # Wrist height 1.0 at the top, 0.6 at the bottom, moving 0.4 per second
    # (0.02 per sample). Rep 1: last sample >= 0.93 on the way down is 0.65
    # (0.94; 0.70 gives 0.92); bottom 0.6 at 1.5; first sample >= 0.93 on the
    # way up is 2.35 (0.6 + 0.85*0.4 = 0.94). Rep 2 is shifted by 2.5 s.
    cfg = load_baseline_config(CONFIG_DIR / "state-machine-wrist-v1.json")
    assert cfg["status"] == "unvalidated-defaults" and cfg["params"]["channel"] == "wrist_height"
    tr = keyframes([(0, 1.0), (0.5, 1.0), (1.5, 0.6), (2.5, 1.0), (3.0, 1.0), (4.0, 0.6), (5.0, 1.0), (5.5, 1.0)])
    p = state_machine_baseline(seq(*tr, channel="wrist_height"), cfg)
    approx_reps(p, [(0.65, 1.5, 2.35), (3.15, 4.0, 4.85)])
    # A shallow dip to 0.8 (above the 0.70 bottom threshold) is not a rep.
    partial = keyframes([(0, 1.0), (0.5, 1.0), (1.0, 0.8), (1.5, 1.0), (2.0, 1.0)])
    assert state_machine_baseline(seq(*partial, channel="wrist_height"), cfg).repetitions == ()


def test_channel_is_a_parameter():
    cfg = copy.deepcopy(SM)
    cfg["params"]["channel"] = "wrist_height"
    with pytest.raises(ContractError, match="elbow_angle_deg|wrist_height"):
        state_machine_baseline(seq(*TWO_REPS), cfg)
    assert len(state_machine_baseline(seq(*TWO_REPS, channel="wrist_height"), cfg).repetitions) == 2


@pytest.mark.parametrize("baseline,cfg", [(state_machine_baseline, SM), (peak_count_baseline, PEAK)])
def test_empty_and_fully_masked_sequences_are_unavailable(baseline, cfg):
    p = baseline(seq([], []), cfg)
    assert p.status == "unavailable" and p.unavailable_reason == "no-observed-samples"
    assert p.repetitions == ()
    p = baseline(seq(*TWO_REPS, hidden=lambda t: True), cfg)
    assert p.status == "unavailable" and p.repetitions == ()
    assert p.unavailable and p.unavailable[0].start == 0.0


@pytest.mark.parametrize("baseline,cfg", [(state_machine_baseline, SM), (peak_count_baseline, PEAK)])
def test_invalid_timestamps_and_values_are_rejected(baseline, cfg):
    t, v = TWO_REPS
    bad_order = list(t)
    bad_order[5] = bad_order[4]  # not strictly increasing
    with pytest.raises(ContractError, match="increas"):
        baseline(seq(bad_order, v), cfg)
    nan_time = list(t)
    nan_time[5] = math.nan
    with pytest.raises(ContractError):
        baseline(seq(nan_time, v), cfg)
    s = seq(t, v)
    vals = list(s.values)
    vals[3] = (None,)  # null value while mask says observed
    with pytest.raises(ContractError, match="mask"):
        baseline(dataclasses.replace(s, values=tuple(vals)), cfg)
    vals[3] = (math.inf,)
    with pytest.raises(ContractError):
        baseline(dataclasses.replace(s, values=tuple(vals)), cfg)


def test_invalid_configs_are_rejected():
    cfg = copy.deepcopy(SM)
    cfg["params"]["bottom_threshold"] = 150.0  # bottom above ascend: no hysteresis
    with pytest.raises(ContractError, match="threshold"):
        state_machine_baseline(seq(*TWO_REPS), cfg)
    cfg = copy.deepcopy(SM)
    del cfg["params"]["max_gap_s"]
    with pytest.raises(ContractError, match="max_gap_s"):
        state_machine_baseline(seq(*TWO_REPS), cfg)
    cfg = copy.deepcopy(PEAK)
    cfg["params"]["min_prominence"] = 0
    with pytest.raises(ContractError, match="min_prominence"):
        peak_count_baseline(seq(*TWO_REPS), cfg)
    with pytest.raises(ContractError, match="method"):
        peak_count_baseline(seq(*TWO_REPS), SM)


def test_baselines_are_deterministic():
    s = seq(*TWO_REPS, hidden=lambda t: 1.2 <= t < 1.8)
    assert state_machine_baseline(s, SM) == state_machine_baseline(s, SM)
    assert peak_count_baseline(s, PEAK) == peak_count_baseline(s, PEAK)
