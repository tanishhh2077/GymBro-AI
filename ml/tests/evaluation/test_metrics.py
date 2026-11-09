"""Per-recording and aggregate repetition metrics.

Each expected value is derived by hand in the comments. Times are mostly
exact binary fractions so tolerance checks do not depend on rounding.
"""
import pytest

from gymbro_ml.contracts import ContractError
from gymbro_ml.evaluation.metrics import (
    aggregate_results,
    evaluate_recording,
    rates,
    timing_summary,
)

from .helpers import annotation, predictions, reps

REF3 = reps((1.0, 1.5, 2.0), (3.0, 3.5, 4.0), (5.0, 5.5, 6.0))


def test_perfect_predictions():
    r = evaluate_recording(annotation(REF3), predictions(REF3), 0.25)
    j = r.to_json()
    assert (j["truePositives"], j["falsePositives"], j["falseNegatives"]) == (3, 0, 0)
    assert j["countError"] == 0 and j["absCountError"] == 0
    assert j["rates"] == {"precision": 1.0, "recall": 1.0, "f1": 1.0, "undefinedReasons": {}}


def test_compensating_errors_hide_in_count_but_not_in_f1():
    # The method misses the rep ending at 4.0 and invents one ending at 9.0.
    # Counts agree (3 vs 3, count error 0) but TP=2, FP=1, FN=1 -> P=R=F1=2/3.
    pred = reps((1.0, 1.5, 2.0), (5.0, 5.5, 6.0), (8.0, 8.5, 9.0))
    j = evaluate_recording(annotation(REF3), predictions(pred), 0.25).to_json()
    assert j["referenceCount"] == 3 and j["predictedCount"] == 3
    assert j["countError"] == 0
    assert (j["truePositives"], j["falsePositives"], j["falseNegatives"]) == (2, 1, 1)
    assert j["rates"]["f1"] == pytest.approx(2 / 3)
    assert j["unmatchedReference"] == [1]
    assert j["unmatchedPredicted"] == [2]


def test_duplicate_predictions_near_one_reference_count_once():
    # Three predicted ends within 0.25 s of the reference end 2.0: one match,
    # two false positives, count error +2, precision 1/3, recall 1.
    ref = reps((1.0, 1.5, 2.0))
    pred = reps((1.0, 1.5, 1.875), (1.0, 1.5, 2.0), (1.0, 1.5, 2.125))
    j = evaluate_recording(annotation(ref), predictions(pred), 0.25).to_json()
    assert (j["truePositives"], j["falsePositives"], j["falseNegatives"]) == (1, 2, 0)
    assert j["countError"] == 2
    assert j["rates"]["precision"] == pytest.approx(1 / 3)
    assert j["rates"]["recall"] == 1.0


def test_both_empty_is_undefined_not_perfect():
    j = evaluate_recording(annotation(()), predictions(()), 0.25).to_json()
    assert j["countError"] == 0
    assert j["rates"]["precision"] is None
    assert j["rates"]["recall"] is None
    assert j["rates"]["f1"] is None
    assert set(j["rates"]["undefinedReasons"].values()) == {"no-reference-and-no-predictions"}


def test_empty_reference_with_predictions():
    j = evaluate_recording(annotation(()), predictions(reps((1.0, 1.5, 2.0))), 0.25).to_json()
    # F1 = 2TP/(2TP+FP+FN) = 0/(0+1+0) = 0.0: defined because the denominator
    # is positive, even though recall is undefined.
    assert j["rates"]["precision"] == 0.0
    assert j["rates"]["recall"] is None
    assert j["rates"]["f1"] == 0.0
    assert j["rates"]["undefinedReasons"] == {"recall": "no-reference"}
    assert j["countError"] == 1


def test_reference_with_no_predictions():
    j = evaluate_recording(annotation(REF3), predictions(()), 0.25).to_json()
    # F1 = 0/(0+0+3) = 0.0; precision alone is undefined.
    assert j["rates"]["precision"] is None
    assert j["rates"]["recall"] == 0.0
    assert j["rates"]["f1"] == 0.0
    assert j["rates"]["undefinedReasons"] == {"precision": "no-predictions"}
    assert j["countError"] == -3 and j["absCountError"] == 3


def test_rates_with_no_matches_but_both_present_is_zero():
    # TP=0, FP=1, FN=1: both rates defined and 0; F1 = 2TP/(2TP+FP+FN) = 0.
    assert rates(0, 1, 1) == {"precision": 0.0, "recall": 0.0, "f1": 0.0, "undefinedReasons": {}}


@pytest.mark.parametrize("tp,fp,fn,f1", [(0, 0, 5, 0.0), (0, 3, 0, 0.0), (2, 0, 0, 1.0), (1, 1, 2, 0.4)])
def test_f1_is_defined_whenever_its_denominator_is_positive(tp, fp, fn, f1):
    # 2TP/(2TP+FP+FN): (1,1,2) -> 2/5 = 0.4. Only TP=FP=FN=0 leaves it None.
    assert rates(tp, fp, fn)["f1"] == pytest.approx(f1)
    assert "f1" not in rates(tp, fp, fn)["undefinedReasons"]


def test_boundary_timing_errors_for_matched_reps():
    # Matched by end. Signed errors (pred - ref):
    #   rep 0: start +0.25, bottom +0.125, end -0.125
    #   rep 1: start -0.5,  bottom unknown in prediction (skipped), end +0.25
    ref = reps((1.0, 1.5, 2.0), (3.0, 3.5, 4.0))
    pred = reps((1.25, 1.625, 1.875), (2.5, None, 4.25))
    j = evaluate_recording(annotation(ref), predictions(pred), 0.25).to_json()
    t = j["timing"]
    assert t["start"]["n"] == 2
    assert t["start"]["mean"] == pytest.approx(-0.125)
    assert t["start"]["median"] == pytest.approx(-0.125)
    assert t["start"]["meanAbs"] == pytest.approx(0.375)
    assert t["start"]["maxAbs"] == pytest.approx(0.5)
    assert t["bottom"]["n"] == 1 and t["bottom"]["skippedMissingBottom"] == 1
    assert t["bottom"]["mean"] == pytest.approx(0.125)
    assert t["end"]["n"] == 2 and t["end"]["maxAbs"] == pytest.approx(0.25)


def test_timing_summary_empty_is_none_not_zero():
    s = timing_summary([])
    assert s == {"n": 0, "mean": None, "median": None, "meanAbs": None, "maxAbs": None}


def test_bottom_anchor_reports_unmatchable_reps_instead_of_dropping_them():
    # Reference rep 1 has no observable bottom and prediction 0 has none.
    # Under the bottom anchor neither can be matched; both are counted as
    # unmatchable and excluded from TP/FP/FN. Remaining: ref bottoms 1.5, 5.5
    # vs predicted bottom 5.625 -> TP 1, FN 1 (rep 0), FP 0.
    ref = reps((1.0, 1.5, 2.0), (3.0, None, 4.0), (5.0, 5.5, 6.0))
    pred = reps((1.0, None, 2.0), (5.0, 5.625, 6.0))
    j = evaluate_recording(annotation(ref), predictions(pred), 0.25, anchor="bottom").to_json()
    assert j["anchor"] == "bottom"
    assert j["referenceUnmatchable"] == 1 and j["predictedUnmatchable"] == 1
    assert (j["truePositives"], j["falsePositives"], j["falseNegatives"]) == (1, 0, 1)
    # The count error still compares every repetition: 2 predicted - 3 reference.
    assert j["countError"] == -1
    # Under the default end anchor the same inputs match reps 0 and 2.
    j_end = evaluate_recording(annotation(ref), predictions(pred), 0.25).to_json()
    assert (j_end["truePositives"], j_end["falseNegatives"]) == (2, 1)
    assert j_end["referenceUnmatchable"] == 0


def test_predictions_in_unknown_or_outside_coverage_are_reported_not_false_positives():
    # Coverage [0, 10), unknown [6, 8). Predicted ends: 7.0 (inside unknown),
    # 11.0 (outside coverage), 9.0 (known time, no reference -> real FP).
    ref = reps((1.0, 1.5, 2.0))
    pred = reps((1.0, 1.5, 2.0), (6.25, 6.5, 7.0), (10.5, 10.75, 11.0), (8.25, 8.5, 9.0))
    a = annotation(ref, coverage=(0.0, 10.0), unknown=((6.0, 8.0),))
    j = evaluate_recording(a, predictions(pred), 0.25).to_json()
    assert j["predictionsInUnknown"] == 1
    assert j["predictionsOutsideCoverage"] == 1
    assert (j["truePositives"], j["falsePositives"], j["falseNegatives"]) == (1, 1, 0)
    # The excused predictions are not counted either: 2 counted vs 1 reference.
    assert j["predictedCount"] == 2 and j["countError"] == 1


def test_prediction_just_inside_unknown_can_still_match_adjacent_reference():
    # The reference rep ends exactly where unknown time begins (5.0). A
    # prediction 0.125 s late lands inside the unknown interval; it is matched
    # first, so the method is not charged a miss for a boundary it found.
    ref = reps((4.0, 4.5, 5.0))
    a = annotation(ref, coverage=(0.0, 10.0), unknown=((5.0, 6.0),))
    j = evaluate_recording(a, predictions(reps((4.0, 4.5, 5.125))), 0.25).to_json()
    assert (j["truePositives"], j["falsePositives"], j["falseNegatives"]) == (1, 0, 0)
    assert j["predictionsInUnknown"] == 0


def test_method_unavailable_time_reduces_coverage_and_misses_still_count():
    # Coverage [0, 10) minus unknown [4, 5) = 9 s known. The method declares
    # [6, 8) unavailable -> 7 s available, fraction 7/9. The reference rep at
    # [6.5, 7.5] lies in unavailable time; it is still a false negative but is
    # reported separately.
    ref = reps((1.0, 1.5, 2.0), (6.5, 7.0, 7.5))
    a = annotation(ref, coverage=(0.0, 10.0), unknown=((4.0, 5.0),))
    p = predictions(reps((1.0, 1.5, 2.0)), unavailable=((6.0, 8.0),))
    j = evaluate_recording(a, p, 0.25).to_json()
    assert j["coverage"]["knownSeconds"] == pytest.approx(9.0)
    assert j["coverage"]["availableSeconds"] == pytest.approx(7.0)
    assert j["coverage"]["fraction"] == pytest.approx(7 / 9)
    assert j["falseNegatives"] == 1
    assert j["referenceInUnavailable"] == 1
    assert j["missedInUnavailable"] == 1


def test_unavailable_status_means_no_coverage_and_all_misses():
    p = predictions((), status="unavailable", reason="no-observed-samples")
    j = evaluate_recording(annotation(REF3, coverage=(0.0, 10.0)), p, 0.25).to_json()
    assert j["status"] == "unavailable" and j["unavailableReason"] == "no-observed-samples"
    assert j["coverage"]["fraction"] == 0.0
    assert j["falseNegatives"] == 3 and j["missedInUnavailable"] == 3


def test_zero_known_time_coverage_is_undefined():
    a = annotation((), coverage=(0.0, 4.0), unknown=((0.0, 4.0),))
    j = evaluate_recording(a, predictions(()), 0.25).to_json()
    assert j["coverage"]["fraction"] is None
    assert j["coverage"]["undefinedReason"] == "no-known-annotated-time"


def test_micro_aggregation_sums_counts_not_rates():
    # Recording 1: TP 3, FP 0, FN 0 (P=1). Recording 2: TP 0, FP 1, FN 1.
    # Macro-averaging precision would give 0.5; micro gives 3/4 = 0.75.
    r1 = evaluate_recording(annotation(REF3), predictions(REF3), 0.25)
    a2 = annotation(reps((1.0, 1.5, 2.0)), recording_id="rec-2")
    p2 = predictions(reps((7.0, 7.5, 8.0)), recording_id="rec-2")
    r2 = evaluate_recording(a2, p2, 0.25)
    agg = aggregate_results([r1, r2])
    assert agg["recordings"] == 2
    assert (agg["truePositives"], agg["falsePositives"], agg["falseNegatives"]) == (3, 1, 1)
    assert agg["rates"]["precision"] == pytest.approx(0.75)
    assert agg["rates"]["recall"] == pytest.approx(0.75)
    assert agg["sumAbsCountError"] == 0 and agg["meanAbsCountError"] == 0.0
    assert agg["recordingsWithExactCount"] == 2
    assert agg["timing"]["end"]["n"] == 3


def test_aggregate_of_nothing_is_undefined():
    agg = aggregate_results([])
    assert agg["recordings"] == 0
    assert agg["meanAbsCountError"] is None
    assert agg["rates"]["f1"] is None


def test_rejects_bad_configuration_and_mismatched_ids():
    with pytest.raises(ContractError, match="anchor"):
        evaluate_recording(annotation(REF3), predictions(REF3), 0.25, anchor="start")
    with pytest.raises(ContractError, match="recording"):
        evaluate_recording(annotation(REF3), predictions(REF3, recording_id="other"), 0.25)
    with pytest.raises(ContractError, match="tolerance"):
        evaluate_recording(annotation(REF3), predictions(REF3), -1.0)


def test_rejects_non_finite_predicted_times():
    with pytest.raises(ContractError):
        evaluate_recording(annotation(REF3), predictions(reps((1.0, 1.5, float("nan")))), 0.25)
