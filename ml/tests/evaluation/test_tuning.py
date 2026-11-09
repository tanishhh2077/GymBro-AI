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
