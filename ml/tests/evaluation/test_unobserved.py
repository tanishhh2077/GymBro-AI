"""Unobserved input time: where the method's input channel was masked or had
a long observation gap. Matches whose reference repetition overlaps that time
are reported beside TP/FP/FN, so bridging hidden motion is visible instead of
silently rewarded. Expected values are derived by hand in the comments."""
import math

import pytest

from gymbro_ml.contracts import ContractError, Interval
from gymbro_ml.evaluation.baselines import load_baseline_config, peak_count_baseline, state_machine_baseline
from gymbro_ml.evaluation.metrics import aggregate_results, evaluate_recording
from gymbro_ml.evaluation.observation import unobserved_intervals
from gymbro_ml.evaluation.report import build_evaluation_report

from .helpers import annotation, predictions, reps
from .test_baselines import CONFIG_DIR, ONE_REP, keyframes, seq

SM = load_baseline_config(CONFIG_DIR / "state-machine-v1.json")
PEAK2 = load_baseline_config(CONFIG_DIR / "peak-count-v2.json")
REF = annotation(reps((0.5, 1.5, 2.5), (3.0, 4.0, 5.0)), coverage=(0.0, 5.5))
HIDDEN = lambda t: 1.2 <= t < 1.8  # noqa: E731


def spans(intervals):
    return [(round(i.start, 6), round(i.end, 6), i.reason) for i in intervals]


# ---- unobserved_intervals --------------------------------------------------

def test_masked_run_spans_last_observation_to_next_observation():
    # Samples every 0.05 s; [1.2, 1.8) masked. The input says nothing between
    # the last observation 1.15 and the next one 1.8 -> [1.15, 1.8).
    u = unobserved_intervals(seq(*ONE_REP, hidden=HIDDEN), "elbow_angle_deg", 0.25)
    assert spans(u) == [(1.15, 1.8, "masked-observation")]


def test_long_gap_between_observations_is_unobserved_short_gap_is_not():
    t, v = ONE_REP
    # Frames in [1.2, 1.8) absent: gap 1.15 -> 1.8 (0.65 s > 0.25 s).
    keep = [i for i, x in enumerate(t) if not (1.2 <= x < 1.8)]
    u = unobserved_intervals(seq([t[i] for i in keep], [v[i] for i in keep]), "elbow_angle_deg", 0.25)
    assert spans(u) == [(1.15, 1.8, "observation-gap")]
    # One missing frame (0.1 s gap) is within 0.25 s: nothing reported.
    keep = [i for i, x in enumerate(t) if x != 1.0]
    assert unobserved_intervals(seq([t[i] for i in keep], [v[i] for i in keep]), "elbow_angle_deg", 0.25) == []


def test_leading_and_trailing_masked_runs():
    # Masked before 0.3 and from 5.3 on (last frame 5.5): there is no earlier
    # or later observation, so the runs span from the first frame and to the
    # last frame: [0.0, 0.3) and [5.25, 5.5).
    hidden = lambda t: t < 0.3 or t >= 5.3  # noqa: E731
    u = unobserved_intervals(seq(*ONE_REP, hidden=hidden), "elbow_angle_deg", 0.25)
    assert spans(u) == [(0.0, 0.3, "masked-observation"), (5.25, 5.5, "masked-observation")]


def test_only_the_named_channel_counts():
    s = seq(*ONE_REP, hidden=HIDDEN)
    with pytest.raises(ContractError, match="wrist_height"):
        unobserved_intervals(s, "wrist_height", 0.25)


def test_fully_masked_and_empty_sequences():
    s = seq(*ONE_REP, hidden=lambda t: True)
    assert spans(unobserved_intervals(s, "elbow_angle_deg", 0.25)) == [(0.0, 5.5, "masked-observation")]
    assert unobserved_intervals(seq([], []), "elbow_angle_deg", 0.25) == []


@pytest.mark.parametrize("bad", [0, -1, math.nan, None])
def test_rejects_bad_max_gap(bad):
    with pytest.raises(ContractError, match="max_gap"):
        unobserved_intervals(seq(*ONE_REP), "elbow_angle_deg", bad)


def test_rejects_invalid_times():
    t, v = ONE_REP
    bad = list(t)
    bad[3] = bad[2]
    with pytest.raises(ContractError, match="increas"):
        unobserved_intervals(seq(bad, v), "elbow_angle_deg", 0.25)


# ---- evaluation ------------------------------------------------------------

def test_peak_counter_bridging_a_masked_gap_is_flagged_state_machine_is_not():
    # Reference rep 0 [0.5, 2.5) overlaps unobserved [1.15, 1.8).
    # Peak counter (v2) joins across the gap and still matches rep 0 by its
    # end, so 1 of its 2 TPs was earned through hidden motion. The state
    # machine aborts rep 0 (FN) and matches only rep 1, which lies in
    # observed time: 0 matches through unobserved time.
    s = seq(*ONE_REP, hidden=HIDDEN)
    u = unobserved_intervals(s, "elbow_angle_deg", 0.25)
    pk = evaluate_recording(REF, peak_count_baseline(s, PEAK2), 0.25, unobserved=u).to_json()
    sm = evaluate_recording(REF, state_machine_baseline(s, SM), 0.25, unobserved=u).to_json()
    assert pk["truePositives"] == 2 and pk["matchedThroughUnobservedTime"] == 1
    assert pk["referenceInUnobserved"] == 1 and pk["unobservedInput"] == "provided"
    assert sm["truePositives"] == 1 and sm["matchedThroughUnobservedTime"] == 0
    assert sm["referenceInUnobserved"] == 1
    # TP/FP/FN definitions are unchanged by the extra information.
    plain = evaluate_recording(REF, peak_count_baseline(s, PEAK2), 0.25).to_json()
    assert (plain["truePositives"], plain["falsePositives"], plain["falseNegatives"]) == \
        (pk["truePositives"], pk["falsePositives"], pk["falseNegatives"])


def test_unobserved_seconds_are_clipped_to_known_time():
    # Unobserved [4, 7) with coverage [0, 5.5) and no unknown time -> 1.5 s.
    j = evaluate_recording(REF, predictions(()), 0.25, unobserved=[Interval(4.0, 7.0)]).to_json()
    assert j["unobservedKnownSeconds"] == pytest.approx(1.5)


def test_not_provided_is_explicit_not_zero():
    j = evaluate_recording(REF, predictions(()), 0.25).to_json()
    assert j["unobservedInput"] == "not-provided"
    assert j["matchedThroughUnobservedTime"] is None and j["referenceInUnobserved"] is None


def test_boundary_touching_is_not_overlap():
    # A reference rep [0.5, 2.5) only touching unobserved [2.5, 3.0) is not in it.
    j = evaluate_recording(REF, predictions(REF.repetitions), 0.25,
                           unobserved=[Interval(2.5, 3.0)]).to_json()
    assert j["referenceInUnobserved"] == 0 and j["matchedThroughUnobservedTime"] == 0


@pytest.mark.parametrize("bad", [[Interval(2.0, 1.0)], [Interval(math.nan, 1.0)], ["x"]])
def test_rejects_invalid_unobserved_intervals(bad):
    with pytest.raises(ContractError, match="unobserved"):
        evaluate_recording(REF, predictions(()), 0.25, unobserved=bad)


def test_aggregate_sums_only_recordings_that_provided_unobserved_time():
    s = seq(*ONE_REP, hidden=HIDDEN)
    u = unobserved_intervals(s, "elbow_angle_deg", 0.25)
    with_u = evaluate_recording(REF, peak_count_baseline(s, PEAK2), 0.25, unobserved=u)
    without = evaluate_recording(REF, peak_count_baseline(s, PEAK2), 0.25)
    agg = aggregate_results([with_u, without])
    assert agg["recordingsWithUnobservedInput"] == 1
    assert agg["matchedThroughUnobservedTime"] == 1 and agg["referenceInUnobserved"] == 1
    none = aggregate_results([without])
    assert none["recordingsWithUnobservedInput"] == 0
    assert none["matchedThroughUnobservedTime"] is None


def test_report_flags_bridged_matches_in_evidence_note():
    s = seq(*ONE_REP, hidden=HIDDEN)
    u = unobserved_intervals(s, "elbow_angle_deg", 0.25)
    info = {"datasetId": "x", "synthetic": True, "participantSeparation": "participant"}
    r = build_evaluation_report({"rec-1": REF}, {"rec-1": peak_count_baseline(s, PEAK2)}, 0.25, "end", info,
                                unobserved={"rec-1": u})
    assert r["aggregate"]["matchedThroughUnobservedTime"] == 1
    assert "1 matched repetition" in r["evidenceNote"] and "unobserved" in r["evidenceNote"]
    sm = build_evaluation_report({"rec-1": REF}, {"rec-1": state_machine_baseline(s, SM)}, 0.25, "end", info,
                                 unobserved={"rec-1": u})
    assert "matched repetition" not in sm["evidenceNote"]
    # Without unobserved time the note says bridging could not be checked.
    r = build_evaluation_report({"rec-1": REF}, {"rec-1": peak_count_baseline(s, PEAK2)}, 0.25, "end", info)
    assert "not provided" in r["evidenceNote"]


def test_report_rejects_unobserved_for_unknown_recording():
    info = {"datasetId": "x", "synthetic": True, "participantSeparation": "participant"}
    with pytest.raises(ContractError, match="rec-9"):
        build_evaluation_report({"rec-1": REF}, {"rec-1": predictions(())}, 0.25, "end", info,
                                unobserved={"rec-9": []})


def test_clean_trace_has_no_unobserved_time():
    tr = keyframes([(0, 170), (0.5, 170), (1.5, 80), (2.5, 170), (3.0, 170)])
    assert unobserved_intervals(seq(*tr), "elbow_angle_deg", 0.25) == []
