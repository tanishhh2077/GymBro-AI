"""Annotation parsing tests. Each malformed case changes exactly one field of a
known-valid annotation, so a failure can only come from the rule under test."""
import copy
import json

import pytest

from gymbro_ml.contracts import Annotation, ContractError, Interval, Provenance, Repetition
from gymbro_ml.data.annotations import (
    annotation_to_json,
    check_against_duration,
    load_annotation,
    parse_annotation,
)

VALID = {
    "format": "gymbro.annotation",
    "version": 1,
    "recordingId": "syn-p01-s1-r1",
    "annotatorId": "annotator-a",
    "rubricVersion": "draft-synthetic-0",
    "provenance": {"kind": "synthetic", "source": "test"},
    "blind": True,
    "modelAssisted": False,
    "coverage": {"start": 0.0, "end": 12.0},
    "repetitions": [
        {"start": 1.0, "bottom": 1.9, "end": 2.8},
        # Touches the previous end: half-open intervals [1.0, 2.8) and [2.8, 4.0) do not overlap.
        {"start": 2.8, "bottom": None, "end": 4.0},
    ],
    "unknown": [{"start": 6.0, "end": 7.0, "reason": "bar occludes elbow"}],
}


def mutated(path, value):
    """Copy VALID and set the field at `path` (a tuple of keys/indices).
    `value is DELETE` removes the field instead."""
    obj = copy.deepcopy(VALID)
    target = obj
    for key in path[:-1]:
        target = target[key]
    if value is DELETE:
        del target[path[-1]]
    else:
        target[path[-1]] = value
    return obj


DELETE = object()


def test_valid_annotation_parses_to_expected_record():
    a = parse_annotation(copy.deepcopy(VALID), "a.json")
    assert a == Annotation(
        recording_id="syn-p01-s1-r1",
        annotator_id="annotator-a",
        rubric_version="draft-synthetic-0",
        provenance=Provenance("synthetic", "test"),
        blind=True,
        model_assisted=False,
        coverage=Interval(0.0, 12.0),
        repetitions=(Repetition(start=1.0, end=2.8, bottom=1.9), Repetition(start=2.8, end=4.0, bottom=None)),
        unknown=(Interval(6.0, 7.0, "bar occludes elbow"),),
    )


def test_unknown_list_may_be_omitted():
    a = parse_annotation(mutated(("unknown",), DELETE), "a.json")
    assert a.unknown == ()


def test_round_trip_through_json_is_identity():
    obj = copy.deepcopy(VALID)
    obj["provenance"]["consentRef"] = "consent-007"
    a = parse_annotation(obj, "a.json")
    assert annotation_to_json(a) == obj
    assert parse_annotation(json.loads(json.dumps(annotation_to_json(a))), "b") == a


def test_load_annotation_reads_file_and_names_it_in_errors(tmp_path):
    p = tmp_path / "ann.json"
    p.write_text(json.dumps(VALID), encoding="utf-8")
    assert load_annotation(p).recording_id == "syn-p01-s1-r1"
    p.write_text(json.dumps(mutated(("blind",), "yes")), encoding="utf-8")
    with pytest.raises(ContractError) as exc:
        load_annotation(p)
    assert "ann.json" in str(exc.value) and "blind" in str(exc.value)


@pytest.mark.parametrize(
    "path,value,needle",
    [
        (("format",), "gymbro.pose-trace", "format"),
        (("version",), 2, "version"),
        (("recordingId",), "", "recordingId"),
        (("recordingId",), DELETE, "recordingId"),
        (("annotatorId",), 7, "annotatorId"),
        (("rubricVersion",), None, "rubricVersion"),
        (("provenance", "kind"), "scraped", "provenance.kind"),
        (("provenance", "source"), "", "provenance.source"),
        (("provenance", "consentRef"), 3, "provenance.consentRef"),
        (("provenance", "licence"), "x", "provenance"),  # typo of an unknown key
        (("blind",), 1, "blind"),  # 1 is not a JSON boolean
        (("modelAssisted",), "false", "modelAssisted"),
        (("coverage", "end"), 0.0, "coverage"),  # start >= end
        (("coverage", "start"), -0.5, "coverage.start"),
        (("coverage", "end"), "12", "coverage.end"),
        (("coverage", "end"), float("inf"), "coverage.end"),
        (("repetitions",), {"start": 1}, "repetitions"),
        (("repetitions", 0, "bottom"), 0.5, "repetitions[0]"),  # bottom before start
        (("repetitions", 0, "bottom"), 2.8, "repetitions[0]"),  # bottom == end
        (("repetitions", 0, "bottom"), DELETE, "repetitions[0].bottom"),  # must be explicit
        (("repetitions", 0, "end"), 1.0, "repetitions[0]"),  # start == end
        (("repetitions", 0, "start"), True, "repetitions[0].start"),
        (("repetitions", 0, "extra"), 1, "repetitions[0]"),
        (("repetitions", 1, "end"), 12.5, "repetitions[1]"),  # past coverage end
        (("repetitions", 1, "start"), 2.5, "repetitions[1]"),  # overlaps rep 0 [1.0, 2.8)
        (("unknown", 0, "end"), 6.0, "unknown[0]"),
        (("unknown", 0, "end"), 13.0, "unknown[0]"),
        (("unknown", 0, "reason"), 5, "unknown[0].reason"),
        (("unknown",), None, "unknown"),
        (("repetitions", 1, "end"), 6.5, "repetitions[1]"),  # [2.8, 6.5) overlaps unknown [6, 7)
        (("repetitons",), [], "repetitons"),  # misspelt top-level key is rejected, not ignored
    ],
)
def test_malformed_field_is_rejected_and_named(path, value, needle):
    with pytest.raises(ContractError) as exc:
        parse_annotation(mutated(path, value), "a.json")
    assert needle in str(exc.value)


def test_unsorted_repetitions_are_rejected_even_without_overlap():
    obj = copy.deepcopy(VALID)
    obj["repetitions"] = [{"start": 5.0, "bottom": 5.5, "end": 5.9}, {"start": 1.0, "bottom": 1.9, "end": 2.8}]
    with pytest.raises(ContractError, match=r"repetitions\[1\].*order"):
        parse_annotation(obj, "a.json")


def test_overlapping_unknown_intervals_are_rejected():
    obj = copy.deepcopy(VALID)
    obj["unknown"] = [{"start": 6.0, "end": 7.0}, {"start": 6.5, "end": 8.0}]
    with pytest.raises(ContractError, match=r"unknown\[1\]"):
        parse_annotation(obj, "a.json")


def test_non_object_input_is_rejected():
    with pytest.raises(ContractError, match="object"):
        parse_annotation([], "a.json")


def test_check_against_duration():
    a = parse_annotation(copy.deepcopy(VALID), "a.json")
    check_against_duration(a, 12.0)  # coverage ends exactly at the video end
    with pytest.raises(ContractError, match="coverage"):
        check_against_duration(a, 11.5)
    with pytest.raises(ContractError, match="duration"):
        check_against_duration(a, float("nan"))


def test_consented_private_annotation_needs_a_consent_record():
    obj = mutated(("provenance",), {"kind": "consented-private", "source": "study"})
    with pytest.raises(ContractError, match="provenance.consentRef"):
        parse_annotation(obj, "a.json")
    obj["provenance"]["consentRef"] = "consent-007"
    assert parse_annotation(obj, "a.json").provenance.consent_ref == "consent-007"
