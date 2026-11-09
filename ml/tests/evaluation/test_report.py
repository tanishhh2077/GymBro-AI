"""Prediction files and the deterministic evaluation report."""
import json
import math

import pytest

from gymbro_ml.contracts import EVALUATION_REPORT_FORMAT, PREDICTIONS_FORMAT, ContractError, write_json
from gymbro_ml.evaluation.report import (
    build_evaluation_report,
    load_predictions,
    parse_predictions,
    predictions_to_json,
)

from .helpers import annotation, predictions, reps

REF = reps((1.0, 1.5, 2.0), (3.0, 3.5, 4.0))
SYN = {"datasetId": "synthetic-bench-v1", "synthetic": True, "split": "dev", "participantSeparation": "participant"}


def test_predictions_round_trip_through_json(tmp_path):
    p = predictions(reps((1.0, None, 2.0), (3.0, 3.5, 4.0)), unavailable=((5.0, 6.0),), params={"a": [1, 2]})
    obj = predictions_to_json(p)
    assert obj["format"] == PREDICTIONS_FORMAT and obj["version"] == 1
    assert obj["repetitions"][0] == {"start": 1.0, "bottom": None, "end": 2.0}
    assert parse_predictions(obj) == p
    write_json(tmp_path / "p.json", obj)
    assert load_predictions(tmp_path / "p.json") == p


def test_unavailable_status_round_trips():
    p = predictions((), status="unavailable", reason="no-observed-samples")
    assert parse_predictions(predictions_to_json(p)) == p


def _good():
    return predictions_to_json(predictions(REF))


@pytest.mark.parametrize(
    "mutate,match",
    [
        (lambda o: o.update(version=2), "version"),
        (lambda o: o.update(format="gymbro.other"), "format"),
        (lambda o: o.update(extra=1), "unknown"),
        (lambda o: o["repetitions"][0].update(end=0.5), "start < end"),
        (lambda o: o["repetitions"][0].update(bottom=2.5), "bottom"),
        (lambda o: o["repetitions"][0].update(start="1"), "finite"),
        (lambda o: o["repetitions"][0].update(start=math.inf), "finite"),
        (lambda o: o.update(status="maybe"), "status"),
        (lambda o: o.update(status="unavailable"), "unavailableReason"),
        (lambda o: o.update(unavailableReason="x"), "unavailableReason"),
        (lambda o: o.update(unavailable=[{"start": 2.0, "end": 1.0, "reason": None}]), "start < end"),
        (lambda o: o.update(params=[]), "params"),
        (lambda o: o.update(recordingId=""), "recordingId"),
    ],
)
def test_parse_predictions_rejects_contract_violations(mutate, match):
    obj = _good()
    mutate(obj)
    with pytest.raises(ContractError, match=match):
        parse_predictions(obj)


def test_report_structure_and_configuration_echo():
    refs = {"rec-1": annotation(REF)}
    preds = {"rec-1": predictions(REF, params={"channel": "elbow_angle_deg", "status": "unvalidated-defaults"})}
    r = build_evaluation_report(refs, preds, 0.25, "end", SYN)
    assert r["format"] == EVALUATION_REPORT_FORMAT and r["version"] == 1
    assert r["configuration"] == {
        "method": "test-method", "methodVersion": "1",
        "params": {"channel": "elbow_angle_deg", "status": "unvalidated-defaults"},
        "toleranceSeconds": 0.25, "anchor": "end",
    }
    assert r["dataset"] == SYN
    assert r["complete"] is True
    assert r["aggregate"]["truePositives"] == 2
    assert r["perRecording"][0]["recordingId"] == "rec-1"
    assert r["referenceProvenance"] == {"synthetic": 1}
    assert "mechanics only" in r["evidenceNote"]
    assert "unvalidated" in r["evidenceNote"]


def test_synthetic_references_force_the_mechanics_note_even_if_dataset_says_otherwise():
    r = build_evaluation_report({"rec-1": annotation(REF)}, {"rec-1": predictions(REF)}, 0.25, "end",
                                {"datasetId": "x", "synthetic": False})
    assert "mechanics only" in r["evidenceNote"]


def test_non_synthetic_note_still_limits_claims():
    r = build_evaluation_report({"rec-1": annotation(REF, kind="consented-private")}, {"rec-1": predictions(REF)},
                                0.25, "end", {"datasetId": "x", "synthetic": False})
    assert "mechanics only" not in r["evidenceNote"]
    assert "only as valid as the reference" in r["evidenceNote"]


def test_missing_predictions_or_references_are_reported_not_skipped():
    refs = {"rec-1": annotation(REF), "rec-2": annotation(REF, recording_id="rec-2")}
    preds = {"rec-1": predictions(REF), "rec-3": predictions(REF, recording_id="rec-3")}
    r = build_evaluation_report(refs, preds, 0.25, "end", SYN)
    assert r["complete"] is False
    assert r["missingPredictions"] == ["rec-2"]
    assert r["missingReferences"] == ["rec-3"]
    errors = {e["recordingId"]: e.get("error") for e in r["perRecording"]}
    assert errors == {"rec-1": None, "rec-2": "missing-predictions", "rec-3": "missing-reference"}
    # Aggregates cover only the evaluated recording and say so.
    assert r["aggregate"]["recordings"] == 1
    assert "incomplete" in r["evidenceNote"]


def test_mapping_key_must_match_record_id():
    with pytest.raises(ContractError, match="rec-2"):
        build_evaluation_report({"rec-2": annotation(REF)}, {"rec-2": predictions(REF, recording_id="rec-2")},
                                0.25, "end", SYN)


def test_mixed_methods_in_one_report_are_rejected():
    refs = {"rec-1": annotation(REF), "rec-2": annotation(REF, recording_id="rec-2")}
    preds = {"rec-1": predictions(REF, params={"k": 1}), "rec-2": predictions(REF, recording_id="rec-2", params={"k": 2})}
    with pytest.raises(ContractError, match="same method"):
        build_evaluation_report(refs, preds, 0.25, "end", SYN)


def test_dataset_info_must_be_json_serializable():
    with pytest.raises(ContractError, match="dataset"):
        build_evaluation_report({}, {}, 0.25, "end", {"bad": math.nan})
    with pytest.raises(ContractError, match="dataset"):
        build_evaluation_report({}, {}, 0.25, "end", {"bad": object()})


def test_empty_report_is_valid_but_says_nothing_was_evaluated():
    r = build_evaluation_report({}, {}, 0.25, "bottom", SYN)
    assert r["aggregate"]["recordings"] == 0
    assert r["configuration"]["method"] is None
    assert r["aggregate"]["rates"]["f1"] is None


def test_report_is_byte_identical_regardless_of_input_order(tmp_path):
    a1, a2 = annotation(REF), annotation(reps((1.0, 1.5, 2.0)), recording_id="rec-2")
    p1, p2 = predictions(REF), predictions(reps((1.125, 1.5, 2.125), (5.0, 5.5, 6.0)), recording_id="rec-2")
    first = build_evaluation_report({"rec-1": a1, "rec-2": a2}, {"rec-1": p1, "rec-2": p2}, 0.25, "end", SYN)
    second = build_evaluation_report({"rec-2": a2, "rec-1": a1}, {"rec-2": p2, "rec-1": p1}, 0.25, "end", dict(reversed(list(SYN.items()))))
    write_json(tmp_path / "a.json", first)
    write_json(tmp_path / "b.json", second)
    assert (tmp_path / "a.json").read_bytes() == (tmp_path / "b.json").read_bytes()
    text = (tmp_path / "a.json").read_text(encoding="utf-8")
    # No wall-clock time inside the body.
    assert "generatedAt" not in text and "timestamp" not in text.lower()
    assert [e["recordingId"] for e in json.loads(text)["perRecording"]] == ["rec-1", "rec-2"]
