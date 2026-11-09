"""Baseline -> prediction file -> evaluation report, replayed against a
committed golden report.

The golden file pins today's output byte for byte so that a later change to
matching, metrics, baselines or JSON layout shows up as a reviewed diff (R17).
If a change is intended, regenerate with:
    python -m tests.evaluation.test_end_to_end
and review the diff. The trace is synthetic; the numbers check mechanics only.
"""
from pathlib import Path

from gymbro_ml.contracts import write_json
from gymbro_ml.evaluation.baselines import load_baseline_config, peak_count_baseline, state_machine_baseline
from gymbro_ml.evaluation.observation import unobserved_intervals
from gymbro_ml.evaluation.report import build_evaluation_report, parse_predictions, predictions_to_json

from .helpers import annotation, reps
from .test_baselines import keyframes, seq

ML = Path(__file__).resolve().parents[2]
GOLDEN = ML / "fixtures" / "evaluation"
DATASET = {"datasetId": "evaluation-golden-synthetic-v1", "synthetic": True, "split": "none",
           "participantSeparation": "not-applicable (single synthetic trace)"}


def _reports():
    # Three reps; the pose is lost for [1.2, 1.8) during the first one.
    tr = keyframes([(0, 170), (0.5, 170), (1.5, 80), (2.5, 170), (3.0, 170), (4.0, 80), (5.0, 170),
                    (5.5, 170), (6.5, 80), (7.5, 170), (8.0, 170)])
    s = seq(*tr, hidden=lambda t: 1.2 <= t < 1.8)
    ref = annotation(reps((0.5, 1.5, 2.5), (3.0, 4.0, 5.0), (5.5, 6.5, 7.5)), coverage=(0.0, 8.0))
    unobserved = {"rec-1": unobserved_intervals(s, "elbow_angle_deg", 0.25)}
    out = {}
    for name, fn in (("state-machine-v1", state_machine_baseline), ("peak-count-v1", peak_count_baseline),
                     ("peak-count-v2", peak_count_baseline)):
        cfg = load_baseline_config(ML / "configs" / "baselines" / f"{name}.json")
        # Round-trip through the file format so the report sees parsed input.
        pred = parse_predictions(predictions_to_json(fn(s, cfg)))
        out[name] = build_evaluation_report({"rec-1": ref}, {"rec-1": pred}, 0.25, "end", DATASET, unobserved)
    return out


def test_reports_match_committed_golden_files(tmp_path):
    for name, report in _reports().items():
        write_json(tmp_path / f"{name}.json", report)
        golden = GOLDEN / f"golden-report-{name}.json"
        assert (tmp_path / f"{name}.json").read_bytes() == golden.read_bytes(), name


def test_golden_reports_show_the_expected_baseline_difference():
    r = _reports()
    sm, pk = r["state-machine-v1"]["aggregate"], r["peak-count-v1"]["aggregate"]
    # State machine: rep 1 aborted by the gap (counted as a miss in unavailable
    # time), reps 2 and 3 matched. End times come from threshold crossings
    # 0.15 s before the true top (4.85 vs 5.0), within the 0.25 s tolerance.
    assert (sm["truePositives"], sm["falseNegatives"], sm["missedInUnavailable"]) == (2, 1, 1)
    # Peak counter bridges the gap and matches all three ends, but its bottom
    # for rep 1 is 0.3 s late because the true bottom was hidden.
    assert pk["truePositives"] == 3
    assert pk["timing"]["bottom"]["maxAbs"] > 0.25
    # Given the masked time, the report shows that one of the peak counter's
    # matches (rep 1) was credited for hidden motion; the state machine has none.
    assert (pk["matchedThroughUnobservedTime"], sm["matchedThroughUnobservedTime"]) == (1, 0)
    assert "1 matched repetition overlaps" in r["peak-count-v1"]["evidenceNote"]
    # v2 keeps v1's counts on this clean-top trace and also bridges rep 1.
    v2 = r["peak-count-v2"]["aggregate"]
    assert (v2["truePositives"], v2["matchedThroughUnobservedTime"]) == (3, 1)


if __name__ == "__main__":
    for name, report in _reports().items():
        write_json(GOLDEN / f"golden-report-{name}.json", report)
