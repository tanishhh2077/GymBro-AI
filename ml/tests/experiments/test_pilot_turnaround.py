"""Turnaround ("Bottom") timing in pilot reports, on hand-built labels and
predictions whose expected numbers can be worked out by hand."""
from __future__ import annotations

from dataclasses import replace

import pytest

from gymbro_ml.contracts import Annotation, Interval, Provenance, RepPredictions, Repetition
from gymbro_ml.experiments.pilot import agreement_turnaround, turnaround_timing

PROV = Provenance("synthetic", "hand-built test case")


def labels(reps, annotator="a", **kw) -> Annotation:
    return Annotation(recording_id="rec-1", annotator_id=annotator, rubric_version="r0", provenance=PROV,
                      blind=kw.get("blind", True), model_assisted=kw.get("model_assisted", False),
                      coverage=Interval(0.0, 12.0), repetitions=tuple(reps))


def predicted(reps) -> RepPredictions:
    return RepPredictions("rec-1", "test-method", "1", {}, tuple(reps), (), "ok")


R = Repetition
REFERENCE = labels([
    R(start=0.0, bottom=1.0, end=2.0),
    R(start=2.0, bottom=3.0, end=4.0),
    R(start=4.0, bottom=None, end=6.0),   # annotator could not see the turnaround
    R(start=6.0, bottom=7.0, end=8.0),
    R(start=8.0, bottom=9.0, end=10.0),
])
PREDICTED = predicted([
    R(start=0.1, bottom=1.2, end=2.1),    # +0.2 s
    R(start=2.1, bottom=2.4, end=4.0),    # -0.6 s
    R(start=4.0, bottom=5.0, end=6.0),    # skipped: label says not visible
    R(start=6.0, bottom=None, end=8.0),   # skipped: detector gives no turnaround
    R(start=8.0, bottom=9.05, end=10.1),  # +0.05 s
])


def test_detector_turnaround_errors_on_matched_reps():
    result = turnaround_timing([("squat", REFERENCE, PREDICTED)], tolerance_s=0.5)
    assert result["provided"] is True
    block = result["perExercise"]["squat"]
    assert block["pairs"] == 3
    assert block["skippedUnobservableLabel"] == 1
    assert block["skippedNoDetectorTurnaround"] == 1
    assert block["medianAbsSeconds"] == pytest.approx(0.2)
    assert block["p90AbsSeconds"] == pytest.approx(0.6)   # nearest rank of 3 values
    assert block["medianSignedSeconds"] == pytest.approx(0.05)
    assert block["shareWithin"] == {"0.25": pytest.approx(2 / 3), "0.5": pytest.approx(2 / 3)}
    assert result["overall"]["pairs"] == 3


def test_unmatched_reps_never_enter_turnaround_timing():
    extra = predicted(list(PREDICTED.repetitions) + [R(start=10.5, bottom=11.0, end=11.8)])
    assert turnaround_timing([("squat", REFERENCE, extra)], 0.5)["perExercise"]["squat"]["pairs"] == 3


def test_a_method_without_turnaround_output_is_reported_as_not_provided():
    blind_method = predicted([replace(r, bottom=None) for r in PREDICTED.repetitions])
    result = turnaround_timing([("squat", REFERENCE, blind_method)], 0.5)
    assert result["provided"] is False
    block = result["perExercise"]["squat"]
    assert block["pairs"] == 0 and block["medianAbsSeconds"] is None and block["shareWithin"] is None
    assert block["skippedUnobservableLabel"] == 1 and block["skippedNoDetectorTurnaround"] == 4


def test_annotator_turnaround_agreement_uses_independent_pairs_only():
    other = labels([
        R(start=0.0, bottom=1.1, end=2.0),     # +0.1
        R(start=2.0, bottom=2.7, end=4.0),     # -0.3
        R(start=4.0, bottom=5.0, end=6.0),     # reference bottom not visible
        R(start=6.0, bottom=None, end=8.0),    # this annotator's bottom not visible
        R(start=8.0, bottom=9.0, end=10.0),    # 0
    ], annotator="b")
    assisted = replace(other, annotator_id="c", model_assisted=True)
    result = agreement_turnaround([("squat", REFERENCE, [other, assisted])], tolerance_s=0.5)
    block = result["squat"]
    assert block["pairs"] == 3 and block["skippedUnobservableLabel"] == 2
    assert block["notIndependent"] == 1
    assert block["medianAbsSeconds"] == pytest.approx(0.1)
    assert block["medianSignedSeconds"] == pytest.approx(0.0)
    assert block["shareWithin"] == {"0.25": pytest.approx(2 / 3), "0.5": pytest.approx(1.0)}
    assert "skippedNoDetectorTurnaround" not in block
