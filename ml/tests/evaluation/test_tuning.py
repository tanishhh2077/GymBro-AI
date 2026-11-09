"""Development-only baseline tuning: leakage guard, grid bounds, ranking and
determinism. Traces are synthetic; improvements shown here are mechanics."""
import copy
import dataclasses
import json
from pathlib import Path

import pytest

from gymbro_ml.contracts import ContractError, write_json
from gymbro_ml.evaluation.baselines import load_baseline_config, peak_count_baseline, state_machine_baseline
from gymbro_ml.evaluation.tuning import TUNING_REPORT_FORMAT, tune_baseline

from .helpers import annotation, reps
from .test_baselines import keyframes, seq

CONFIG_DIR = Path(__file__).resolve().parents[2] / "configs" / "baselines"
SM = load_baseline_config(CONFIG_DIR / "state-machine-v1.json")
PEAK = load_baseline_config(CONFIG_DIR / "peak-count-v1.json")

# Two clean reps; the reference ends are the true tops 2.5 and 5.0. The state
# machine's default end is the 155-degree crossing at 2.35 / 4.85.
TRACE = keyframes([(0, 170), (0.5, 170), (1.5, 80), (2.5, 170), (3.0, 170), (4.0, 80), (5.0, 170), (5.5, 170)])
REF_REPS = reps((0.5, 1.5, 2.5), (3.0, 4.0, 5.0))


def _recording(rid):
    s = seq(*TRACE)
    s = dataclasses.replace(s, recording_id=rid)
    return s, annotation(REF_REPS, coverage=(0.0, 5.5), recording_id=rid)


def _data(ids):
    feats, refs = {}, {}
    for rid in ids:
        feats[rid], refs[rid] = _recording(rid)
    return feats, refs


SPLIT = {
    "format": "gymbro.split", "version": 1, "datasetId": "synthetic-test", "groupBy": "participant", "seed": 0,
    "participantSeparation": "participant",
    "partitions": {"train": ["tr-1"], "dev": ["dev-1", "dev-2"], "test": ["te-1"]},
}


def test_refuses_any_test_partition_recording_in_features_or_references():
    feats, refs = _data(["dev-1", "dev-2", "te-1"])
    with pytest.raises(ContractError, match="te-1"):
        tune_baseline(state_machine_baseline, SM, {"top_threshold": [155.0]}, feats, {k: refs[k] for k in ("dev-1", "dev-2")}, SPLIT, 0.25)
    with pytest.raises(ContractError, match="te-1"):
        tune_baseline(state_machine_baseline, SM, {"top_threshold": [155.0]}, {k: feats[k] for k in ("dev-1", "dev-2")}, refs, SPLIT, 0.25)


def test_refuses_input_without_dev_recordings():
    feats, refs = _data(["tr-1"])
    with pytest.raises(ContractError, match="dev"):
        tune_baseline(state_machine_baseline, SM, {"top_threshold": [155.0]}, feats, refs, SPLIT, 0.25)


def test_refuses_dev_recording_missing_features_or_reference():
    feats, refs = _data(["dev-1", "dev-2"])
    del feats["dev-2"]
    with pytest.raises(ContractError, match="dev-2"):
        tune_baseline(state_machine_baseline, SM, {"top_threshold": [155.0]}, feats, refs, SPLIT, 0.25)


def test_refuses_split_with_overlapping_dev_and_test():
    bad = copy.deepcopy(SPLIT)
    bad["partitions"]["test"] = ["dev-1"]
    feats, refs = _data(["dev-1", "dev-2"])
    with pytest.raises(ContractError, match="dev-1"):
        tune_baseline(state_machine_baseline, SM, {"top_threshold": [155.0]}, feats, refs, bad, 0.25)


def test_train_recordings_are_ignored_and_reported():
    feats, refs = _data(["dev-1", "dev-2", "tr-1"])
    r = tune_baseline(state_machine_baseline, SM, {"top_threshold": [155.0]}, feats, refs, SPLIT, 0.25)
    assert r["devRecordingIds"] == ["dev-1", "dev-2"]
    assert r["ignoredNonDevRecordingIds"] == ["tr-1"]
    assert r["candidates"][0]["aggregate"]["recordings"] == 2


@pytest.mark.parametrize(
    "grid,match",
    [
        ({"no_such_param": [1]}, "no_such_param"),
        ({"top_threshold": []}, "empty"),
        ({"top_threshold": "155"}, "list"),
        ({}, "grid"),
        ({"top_threshold": [150.0 + i for i in range(30)], "descend_threshold": [120.0 + i for i in range(20)]}, "500"),
        ({"top_threshold": [float("nan")]}, "JSON"),
    ],
)
def test_grid_bounds(grid, match):
    feats, refs = _data(["dev-1", "dev-2"])
    with pytest.raises(ContractError, match=match):
        tune_baseline(state_machine_baseline, SM, grid, feats, refs, SPLIT, 0.25)


def test_rejects_unknown_objective_and_bad_tolerance():
    feats, refs = _data(["dev-1", "dev-2"])
    with pytest.raises(ContractError, match="objective"):
        tune_baseline(state_machine_baseline, SM, {"top_threshold": [155.0]}, feats, refs, SPLIT, 0.25, objective="recall")
    with pytest.raises(ContractError, match="tolerance"):
        tune_baseline(state_machine_baseline, SM, {"top_threshold": [155.0]}, feats, refs, SPLIT, -1.0)


def test_bad_default_is_improved_on_dev():
    # Deliberately bad default: bottom threshold 60 is below the trace's
    # bottom of 80, so no rep is ever counted -> F1 0/(0+0+4) = 0.0.
    # Grid value 105 restores both reps; their ends (4.85 vs 5.0) are within
    # the 0.25 s tolerance -> dev F1 1.0.
    bad = copy.deepcopy(SM)
    bad["params"]["bottom_threshold"] = 60.0
    feats, refs = _data(["dev-1", "dev-2"])
    r = tune_baseline(state_machine_baseline, bad, {"bottom_threshold": [60.0, 105.0]}, feats, refs, SPLIT, 0.25)
    by_value = {c["gridValues"]["bottom_threshold"]: c for c in r["candidates"]}
    assert by_value[60.0]["objective"] == 0.0
    assert by_value[105.0]["objective"] == 1.0
    chosen = r["chosen"]["config"]
    assert chosen["params"]["bottom_threshold"] == 105.0
    assert chosen["methodVersion"] == "1-tuned-dev"
    assert chosen["status"] == "tuned-on-dev-unvalidated"
    assert chosen["method"] == SM["method"]
    # The chosen config is a new dict; the caller's base is untouched.
    assert bad["params"]["bottom_threshold"] == 60.0
    # The chosen config runs and is echoed by the baseline.
    assert state_machine_baseline(feats["dev-1"], chosen).params == chosen


def test_tie_on_f1_broken_by_lower_end_timing_error():
    # Both top thresholds give F1 1.0. With 165 the up-crossing is at
    # 2.45 (80 + 0.95*90 = 165.5) instead of 2.35, so the mean absolute end
    # error drops from 0.15 to 0.05 s and 165 wins.
    feats, refs = _data(["dev-1", "dev-2"])
    r = tune_baseline(state_machine_baseline, SM, {"top_threshold": [155.0, 165.0]}, feats, refs, SPLIT, 0.25)
    assert [c["objective"] for c in r["candidates"]] == [1.0, 1.0]
    assert r["chosen"]["config"]["params"]["top_threshold"] == 165.0
    assert r["candidates"][1]["rank"] == 1 and r["candidates"][0]["rank"] == 2


def test_full_tie_broken_by_canonical_params_independent_of_grid_order():
    # max_rep_duration_s 10 and 20 give identical results on these 2.5 s reps,
    # so the canonical parameter order decides, whatever order the grid lists.
    feats, refs = _data(["dev-1", "dev-2"])
    a = tune_baseline(state_machine_baseline, SM, {"max_rep_duration_s": [10.0, 20.0]}, feats, refs, SPLIT, 0.25)
    b = tune_baseline(state_machine_baseline, SM, {"max_rep_duration_s": [20.0, 10.0]}, feats, refs, SPLIT, 0.25)
    assert a["chosen"]["config"] == b["chosen"]["config"]


def test_invalid_combinations_are_recorded_and_ranked_last():
    # bottom 150 above ascend 115 violates the threshold order.
    feats, refs = _data(["dev-1", "dev-2"])
    r = tune_baseline(state_machine_baseline, SM, {"bottom_threshold": [150.0, 105.0]}, feats, refs, SPLIT, 0.25)
    invalid = [c for c in r["candidates"] if c["status"] == "invalid"]
    assert len(invalid) == 1 and "threshold" in invalid[0]["error"]
    assert invalid[0]["rank"] == 2
    assert r["chosen"]["config"]["params"]["bottom_threshold"] == 105.0


def test_no_positive_objective_chooses_nothing():
    # The only candidate predicts nothing: F1 is 0.0, which matches no
    # repetition at all, so no config is proposed.
    feats, refs = _data(["dev-1", "dev-2"])
    bad = copy.deepcopy(SM)
    bad["params"]["bottom_threshold"] = 60.0
    r = tune_baseline(state_machine_baseline, bad, {"top_threshold": [155.0]}, feats, refs, SPLIT, 0.25)
    assert r["candidates"][0]["objective"] == 0.0
    assert r["chosen"] == {"config": None, "candidateIndex": None, "reason": "no-candidate-with-positive-objective"}


def test_report_shape_note_and_determinism(tmp_path):
    feats, refs = _data(["dev-1", "dev-2"])
    grid = {"min_prominence": [20.0, 30.0], "min_separation_s": [0.25, 0.5]}
    r1 = tune_baseline(peak_count_baseline, PEAK, grid, feats, refs, SPLIT, 0.25)
    feats2 = dict(reversed(list(feats.items())))
    r2 = tune_baseline(peak_count_baseline, PEAK, dict(reversed(list(grid.items()))), feats2, refs, SPLIT, 0.25)
    write_json(tmp_path / "a.json", r1)
    write_json(tmp_path / "b.json", r2)
    assert (tmp_path / "a.json").read_bytes() == (tmp_path / "b.json").read_bytes()
    assert r1["format"] == TUNING_REPORT_FORMAT and r1["version"] == 1
    assert len(r1["candidates"]) == 4
    assert r1["participantSeparation"] == "participant"
    assert r1["datasetId"] == "synthetic-test"
    assert "not a test result" in r1["note"]
    assert r1["baseConfig"] == PEAK
    assert "generatedAt" not in json.dumps(r1)


# ---- unobserved input and split validation --------------------------------

from gymbro_ml.contracts import DatasetManifest, Provenance, RecordingEntry  # noqa: E402
from gymbro_ml.evaluation.observation import unobserved_intervals  # noqa: E402


def _gapped(ids):
    # Frames in [1.2, 1.6) are absent: observations jump from 1.15 (111.5
    # degrees, descending) to 1.6 (89, already below the 105 bottom threshold),
    # a 0.45 s gap. With max_gap_s 0.25 the state machine aborts rep 0 (miss)
    # and counts rep 1: TP 1, FN 1 per recording, F1 2/3. With max_gap_s 0.5
    # it joins across the gap and also counts rep 0: F1 1.0, but that match
    # is through unobserved time [1.15, 1.6).
    t, v = TRACE
    keep = [i for i, x in enumerate(t) if not (1.2 <= x < 1.6)]
    feats, refs, hidden = {}, {}, {}
    for rid in ids:
        s = dataclasses.replace(seq([t[i] for i in keep], [v[i] for i in keep]), recording_id=rid)
        feats[rid] = s
        refs[rid] = annotation(REF_REPS, coverage=(0.0, 5.5), recording_id=rid)
        hidden[rid] = unobserved_intervals(s, "elbow_angle_deg", 0.25)
    return feats, refs, hidden


def test_without_unobserved_input_tuning_prefers_bridging():
    feats, refs, _ = _gapped(["dev-1", "dev-2"])
    r = tune_baseline(state_machine_baseline, SM, {"max_gap_s": [0.25, 0.5]}, feats, refs, SPLIT, 0.25)
    assert r["chosen"]["config"]["params"]["max_gap_s"] == 0.5
    assert r["unobservedInput"] == "not-provided"
    assert all(c["matchedThroughUnobservedTime"] is None for c in r["candidates"])


def test_with_unobserved_input_bridged_matches_count_as_misses():
    # Objective with unobserved input: TP' = TP - bridged, FN' = FN + bridged.
    # max_gap 0.5: TP 4, bridged 2 -> TP' 2, FN' 2 -> F1 = 4/(4+2) = 2/3.
    # max_gap 0.25: TP 2, FN 2, bridged 0 -> 2/3. Tie, so fewer bridged
    # matches wins: 0.25. The raw F1 is still reported for each candidate.
    feats, refs, hidden = _gapped(["dev-1", "dev-2"])
    r = tune_baseline(state_machine_baseline, SM, {"max_gap_s": [0.25, 0.5]}, feats, refs, SPLIT, 0.25,
                      unobserved=hidden)
    by = {c["gridValues"]["max_gap_s"]: c for c in r["candidates"]}
    assert by[0.5]["rawF1"] == 1.0 and by[0.5]["matchedThroughUnobservedTime"] == 2
    assert by[0.5]["objective"] == pytest.approx(2 / 3)
    assert by[0.25]["objective"] == pytest.approx(2 / 3) and by[0.25]["matchedThroughUnobservedTime"] == 0
    assert r["chosen"]["config"]["params"]["max_gap_s"] == 0.25
    assert r["unobservedInput"] == "provided"
    assert "bridged" in r["objectiveDefinition"]


def test_unobserved_input_must_cover_every_dev_recording_and_never_test():
    feats, refs, hidden = _gapped(["dev-1", "dev-2"])
    partial = {"dev-1": hidden["dev-1"]}
    with pytest.raises(ContractError, match="dev-2"):
        tune_baseline(state_machine_baseline, SM, {"max_gap_s": [0.25]}, feats, refs, SPLIT, 0.25, unobserved=partial)
    from gymbro_ml.contracts import Interval

    with pytest.raises(ContractError, match="dev-1"):
        tune_baseline(state_machine_baseline, SM, {"max_gap_s": [0.25]}, feats, refs, SPLIT, 0.25,
                      unobserved={**hidden, "dev-1": [Interval(2.0, 1.0)]})
    leaked = {**hidden, "te-1": []}
    with pytest.raises(ContractError, match="te-1"):
        tune_baseline(state_machine_baseline, SM, {"max_gap_s": [0.25]}, feats, refs, SPLIT, 0.25, unobserved=leaked)


def _manifest(participants):
    prov = Provenance(kind="synthetic", source="test")
    recs = tuple(RecordingEntry(recording_id=rid, participant_id=pid, session_id=f"{pid}-s{i}", exercise="bench-press",
                                view="side", pose_trace=f"{rid}.json", annotations=(), provenance=prov)
                 for i, (rid, pid) in enumerate(participants.items()))
    return DatasetManifest(dataset_id="synthetic-test", synthetic=True, recordings=recs, base_dir=Path("."))


FULL_SPLIT = {**SPLIT, "fractions": {"train": 0.25, "dev": 0.5, "test": 0.25}}


def test_manifest_given_runs_split_validation():
    feats, refs = _data(["dev-1", "dev-2"])
    ok = _manifest({"tr-1": "p1", "dev-1": "p2", "dev-2": "p3", "te-1": "p4"})
    r = tune_baseline(state_machine_baseline, SM, {"top_threshold": [155.0]}, feats, refs, FULL_SPLIT, 0.25,
                      manifest=ok)
    assert r["splitValidatedAgainstManifest"] is True
    # dev-2 and te-1 belong to the same person: participant leakage.
    leaky = _manifest({"tr-1": "p1", "dev-1": "p2", "dev-2": "p3", "te-1": "p3"})
    with pytest.raises(ContractError, match="p3"):
        tune_baseline(state_machine_baseline, SM, {"top_threshold": [155.0]}, feats, refs, FULL_SPLIT, 0.25,
                      manifest=leaky)


def test_without_manifest_the_report_says_split_was_not_validated():
    feats, refs = _data(["dev-1", "dev-2"])
    r = tune_baseline(state_machine_baseline, SM, {"top_threshold": [155.0]}, feats, refs, SPLIT, 0.25)
    assert r["splitValidatedAgainstManifest"] is False
    assert "validate_split" in r["splitValidationNote"]
