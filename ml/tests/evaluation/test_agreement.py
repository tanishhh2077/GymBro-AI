"""Inter-annotator agreement description (no verdict)."""
import json

import pytest

from gymbro_ml.contracts import AGREEMENT_REPORT_FORMAT, ContractError
from gymbro_ml.evaluation.agreement import annotation_agreement

from .helpers import annotation, reps

A_REPS = reps((1.0, 1.5, 2.0), (3.0, 3.5, 4.0), (5.0, 5.5, 6.0))


def b_ann(repetitions, **kw):
    kw.setdefault("annotator_id", "annotator-b")
    return annotation(repetitions, **kw)


def test_requires_same_recording():
    with pytest.raises(ContractError, match="recording"):
        annotation_agreement(annotation(A_REPS), b_ann(A_REPS, recording_id="rec-2"), 0.25)


def test_identical_independent_annotations():
    r = annotation_agreement(annotation(A_REPS), b_ann(A_REPS), 0.25)
    assert r["format"] == AGREEMENT_REPORT_FORMAT and r["version"] == 1
    assert r["independence"]["independent"] is True
    assert r["independence"]["reasons"] == []
    assert r["counts"] == {"a": 3, "b": 3}
    assert (r["matched"], r["onlyInA"], r["onlyInB"]) == (3, 0, 0)
    assert r["timing"]["end"]["maxAbs"] == 0.0


@pytest.mark.parametrize(
    "kw,reason",
    [
        ({"annotator_id": "annotator-a"}, "same-annotator"),
        ({"blind": False}, "not-blind"),
        ({"model_assisted": True}, "model-assisted"),
        ({"rubric": "draft-bench-reps-1"}, "rubric-mismatch"),
    ],
)
def test_independence_failures_are_reported_as_data(kw, reason):
    r = annotation_agreement(annotation(A_REPS), b_ann(A_REPS, **kw), 0.25)
    assert r["independence"]["independent"] is False
    assert r["independence"]["reasons"] == [reason]
    # Agreement numbers are still computed; the caller decides what to do.
    assert r["matched"] == 3


def test_disagreement_counts_and_timing_differences_b_minus_a():
    # B misses A's rep ending 4.0, adds one ending 8.0, and marks the first
    # rep's end 0.125 s later and its start 0.25 s earlier. Matched by end:
    # A0-B0 (+0.125) and A2-B1 (0.0) -> matched 2, onlyInA 1, onlyInB 1.
    b = reps((0.75, 1.5, 2.125), (5.0, 5.625, 6.0), (7.0, 7.5, 8.0))
    r = annotation_agreement(annotation(A_REPS), b_ann(b), 0.25)
    assert (r["matched"], r["onlyInA"], r["onlyInB"]) == (2, 1, 1)
    assert r["unmatchedA"] == [1] and r["unmatchedB"] == [2]
    assert r["timing"]["start"]["mean"] == pytest.approx(-0.125)   # (-0.25 + 0) / 2
    assert r["timing"]["end"]["maxAbs"] == pytest.approx(0.125)
    assert r["timing"]["bottom"]["mean"] == pytest.approx(0.0625)  # (0 + 0.125) / 2
    assert r["matchedFractionOfA"] == pytest.approx(2 / 3)
    assert r["matchedFractionOfB"] == pytest.approx(2 / 3)


def test_unmatched_reps_inside_other_annotators_unknown_time_are_flagged():
    # B marked [3, 4.5) unknown, so A's rep ending at 4.0 is not a real
    # disagreement about a rep B saw; it is counted separately.
    b = b_ann(reps((1.0, 1.5, 2.0), (5.0, 5.5, 6.0)), unknown=((2.5, 4.5),))
    r = annotation_agreement(annotation(A_REPS), b, 0.25)
    assert r["onlyInA"] == 1 and r["onlyInAWhereBUnknownOrUncovered"] == 1
    assert r["onlyInBWhereAUnknownOrUncovered"] == 0


def test_unknown_interval_overlap_and_jaccard():
    # A unknown [8, 10), B unknown [9, 12): A 2 s, B 3 s, both 1 s, union 4 s.
    a = annotation(A_REPS, unknown=((8.0, 10.0),))
    b = b_ann(A_REPS, unknown=((9.0, 12.0),))
    u = annotation_agreement(a, b, 0.25)["unknownOverlap"]
    assert u == {"secondsA": 2.0, "secondsB": 3.0, "secondsBoth": 1.0, "secondsEither": 4.0, "jaccard": 0.25}


def test_no_unknown_in_either_gives_undefined_jaccard_with_reason():
    u = annotation_agreement(annotation(A_REPS), b_ann(A_REPS), 0.25)["unknownOverlap"]
    assert u["jaccard"] is None and u["undefinedReason"] == "no-unknown-in-either"


def test_coverage_overlap():
    # A covers [0, 10), B covers [1, 12): both 9 s, either 12 s -> 0.75.
    a = annotation(A_REPS, coverage=(0.0, 10.0))
    b = b_ann(A_REPS, coverage=(1.0, 12.0))
    c = annotation_agreement(a, b, 0.25)["coverageOverlap"]
    assert c == {"secondsA": 10.0, "secondsB": 11.0, "secondsBoth": 9.0, "secondsEither": 12.0, "jaccard": 0.75}


def test_bottom_anchor_reports_unmatchable_reps():
    b = b_ann(reps((1.0, None, 2.0), (3.0, 3.5, 4.0), (5.0, 5.5, 6.0)))
    r = annotation_agreement(annotation(A_REPS), b, 0.25, anchor="bottom")
    assert r["unmatchableA"] == 0 and r["unmatchableB"] == 1
    assert (r["matched"], r["onlyInA"], r["onlyInB"]) == (2, 1, 0)


def test_no_verdict_is_emitted():
    r = annotation_agreement(annotation(A_REPS), b_ann(A_REPS), 0.25)
    assert r["criteria"] is None
    assert "G2" in r["note"] and "NOT RUN" in r["note"]
    text = json.dumps(r).lower()
    for word in ('"pass', '"verdict', '"agrees"', '"acceptable'):
        assert word not in text


def test_empty_annotations_give_undefined_fractions():
    r = annotation_agreement(annotation(()), b_ann(()), 0.25)
    assert r["matchedFractionOfA"] is None and r["matchedFractionOfB"] is None
    assert r["timing"]["end"]["n"] == 0
