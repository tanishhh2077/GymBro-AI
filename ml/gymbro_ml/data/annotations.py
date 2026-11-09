"""Parse, validate and serialize `gymbro.annotation` v1 files (see ml/README.md).

Validation is strict: unexpected keys are errors, `bottom` must be present
(null means "not observable", which differs from "forgot to label"), and
repetitions and unknown intervals must be sorted and non-overlapping so
consumers can rely on their order without re-sorting.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

from ..contracts import (
    ANNOTATION_FORMAT,
    FORMAT_VERSION,
    Annotation,
    ContractError,
    Interval,
    Repetition,
    check_header,
    finite,
    load_json,
)
from ._fields import (
    check_keys,
    optional_str,
    parse_provenance,
    prefixed,
    provenance_to_json,
    require_bool,
    require_id,
    require_list,
    require_object,
    require_time,
)

_REQUIRED = {
    "format", "version", "recordingId", "annotatorId", "rubricVersion",
    "provenance", "blind", "modelAssisted", "coverage", "repetitions",
}
_OPTIONAL = {"unknown"}


def _parse_coverage(value: Any, where: str) -> Interval:
    obj = require_object(value, where)
    check_keys(obj, {"start", "end"}, set(), where)
    start = require_time(obj["start"], f"{where}.start")
    end = require_time(obj["end"], f"{where}.end")
    if not start < end:
        raise ContractError(where, f"start {start} must be before end {end}")
    return Interval(start, end)


def _inside(start: float, end: float, coverage: Interval, where: str) -> None:
    if start < coverage.start or end > coverage.end:
        raise ContractError(
            where, f"[{start}, {end}) lies outside coverage [{coverage.start}, {coverage.end})"
        )


def _parse_repetition(value: Any, where: str, coverage: Interval) -> Repetition:
    obj = require_object(value, where)
    check_keys(obj, {"start", "bottom", "end"}, set(), where)
    start = require_time(obj["start"], f"{where}.start")
    end = require_time(obj["end"], f"{where}.end")
    bottom = None if obj["bottom"] is None else require_time(obj["bottom"], f"{where}.bottom")
    if bottom is None:
        if not start < end:
            raise ContractError(where, f"start {start} must be before end {end}")
    elif not start < bottom < end:
        raise ContractError(where, f"expected start < bottom < end, got {start}, {bottom}, {end}")
    _inside(start, end, coverage, where)
    return Repetition(start=start, end=end, bottom=bottom)


def _parse_unknown(value: Any, where: str, coverage: Interval) -> Interval:
    obj = require_object(value, where)
    check_keys(obj, {"start", "end"}, {"reason"}, where)
    start = require_time(obj["start"], f"{where}.start")
    end = require_time(obj["end"], f"{where}.end")
    if not start < end:
        raise ContractError(where, f"start {start} must be before end {end}")
    _inside(start, end, coverage, where)
    return Interval(start, end, optional_str(obj.get("reason"), f"{where}.reason"))


def _check_ordered(items: "list[Repetition] | list[Interval]", name: str) -> None:
    for i in range(1, len(items)):
        prev, cur = items[i - 1], items[i]
        if cur.start < prev.start:
            raise ContractError(
                f"{name}[{i}]", f"out of order: starts at {cur.start}, before {name}[{i - 1}] at {prev.start}"
            )
        if cur.start < prev.end:
            raise ContractError(f"{name}[{i}]", f"overlaps {name}[{i - 1}] [{prev.start}, {prev.end})")


def parse_annotation(obj: Any, where: str) -> Annotation:
    """Validate a parsed JSON object and return an Annotation record. Errors
    are reported as `<where>: <field path>: <problem>`."""
    check_header(obj, ANNOTATION_FORMAT, where)
    try:
        return _parse_body(obj)
    except ContractError as exc:
        raise prefixed(where, exc) from None


def _parse_body(obj: dict[str, Any]) -> Annotation:
    check_keys(obj, _REQUIRED, _OPTIONAL, "")
    coverage = _parse_coverage(obj["coverage"], "coverage")
    reps = [
        _parse_repetition(r, f"repetitions[{i}]", coverage)
        for i, r in enumerate(require_list(obj["repetitions"], "repetitions"))
    ]
    unknown = [
        _parse_unknown(u, f"unknown[{i}]", coverage)
        for i, u in enumerate(require_list(obj.get("unknown", []), "unknown"))
    ]
    _check_ordered(reps, "repetitions")
    _check_ordered(unknown, "unknown")
    for i, r in enumerate(reps):
        for j, u in enumerate(unknown):
            if r.start < u.end and u.start < r.end:
                raise ContractError(
                    f"repetitions[{i}]",
                    f"overlaps unknown[{j}] [{u.start}, {u.end}); a span cannot be both labeled and unknown",
                )
    return Annotation(
        recording_id=require_id(obj["recordingId"], "recordingId"),
        annotator_id=require_id(obj["annotatorId"], "annotatorId"),
        rubric_version=require_id(obj["rubricVersion"], "rubricVersion"),
        provenance=parse_provenance(obj["provenance"], "provenance"),
        blind=require_bool(obj["blind"], "blind"),
        model_assisted=require_bool(obj["modelAssisted"], "modelAssisted"),
        coverage=coverage,
        repetitions=tuple(reps),
        unknown=tuple(unknown),
    )


def load_annotation(path: Path | str) -> Annotation:
    return parse_annotation(load_json(path), str(path))


def annotation_to_json(a: Annotation) -> dict[str, Any]:
    """Inverse of parse_annotation; write the result with contracts.write_json."""
    unknown = []
    for u in a.unknown:
        item: dict[str, Any] = {"start": u.start, "end": u.end}
        if u.reason is not None:
            item["reason"] = u.reason
        unknown.append(item)
    return {
        "format": ANNOTATION_FORMAT,
        "version": FORMAT_VERSION,
        "recordingId": a.recording_id,
        "annotatorId": a.annotator_id,
        "rubricVersion": a.rubric_version,
        "provenance": provenance_to_json(a.provenance),
        "blind": a.blind,
        "modelAssisted": a.model_assisted,
        "coverage": {"start": a.coverage.start, "end": a.coverage.end},
        "repetitions": [{"start": r.start, "bottom": r.bottom, "end": r.end} for r in a.repetitions],
        "unknown": unknown,
    }


def check_against_duration(annotation: Annotation, duration: float, where: str = "annotation") -> None:
    """Reject coverage that extends past the recording's media duration."""
    if not finite(duration) or duration <= 0:
        raise ContractError(where, f"duration must be a finite positive number, got {duration!r}")
    if annotation.coverage.end > duration:
        raise ContractError(
            f"{where}.coverage", f"ends at {annotation.coverage.end}, after the recording duration {duration}"
        )
