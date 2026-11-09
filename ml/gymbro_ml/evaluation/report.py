"""Prediction files (gymbro.rep-predictions v1) and evaluation reports
(gymbro.evaluation-report v1).

A report evaluates one method configuration against reference annotations.
It is deterministic: recordings are sorted, there is no wall-clock time in the
body, and contracts.write_json sorts keys, so identical inputs give
byte-identical files. Recordings missing a prediction or a reference are
listed as errors rather than silently skipped.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Mapping, Sequence

from ..contracts import (
    EVALUATION_REPORT_FORMAT,
    FORMAT_VERSION,
    PREDICTIONS_FORMAT,
    Annotation,
    ContractError,
    Interval,
    RepPredictions,
    Repetition,
    check_header,
    finite,
    load_json,
)
from .metrics import ANCHORS, aggregate_results, evaluate_recording

_PRED_KEYS = {"format", "version", "recordingId", "method", "methodVersion", "params", "status",
              "unavailableReason", "repetitions", "unavailable"}


def predictions_to_json(p: RepPredictions) -> dict[str, Any]:
    return {
        "format": PREDICTIONS_FORMAT,
        "version": FORMAT_VERSION,
        "recordingId": p.recording_id,
        "method": p.method,
        "methodVersion": p.method_version,
        "params": p.params,
        "status": p.status,
        "unavailableReason": p.unavailable_reason,
        "repetitions": [{"start": r.start, "bottom": r.bottom, "end": r.end} for r in p.repetitions],
        "unavailable": [{"start": u.start, "end": u.end, "reason": u.reason} for u in p.unavailable],
    }


def _text(obj: dict, key: str, where: str) -> str:
    v = obj.get(key)
    if not isinstance(v, str) or not v:
        raise ContractError(f"{where}.{key}", "must be a non-empty string")
    return v


def _time(obj: dict, key: str, where: str, nullable: bool = False) -> float | None:
    v = obj.get(key)
    if v is None and nullable and key in obj:
        return None
    if not finite(v):
        raise ContractError(f"{where}.{key}", f"must be a finite number, got {v!r}")
    return float(v)


def parse_predictions(obj: Any, where: str = "predictions") -> RepPredictions:
    check_header(obj, PREDICTIONS_FORMAT, where)
    unknown = set(obj) - _PRED_KEYS
    if unknown:
        raise ContractError(where, f"unknown fields {sorted(unknown)}")
    recording_id = _text(obj, "recordingId", where)
    method = _text(obj, "method", where)
    method_version = _text(obj, "methodVersion", where)
    params = obj.get("params")
    if not isinstance(params, dict):
        raise ContractError(f"{where}.params", "must be an object")
    status = obj.get("status")
    if status not in ("ok", "unavailable"):
        raise ContractError(f"{where}.status", f"must be 'ok' or 'unavailable', got {status!r}")
    reason = obj.get("unavailableReason")
    if status == "unavailable" and (not isinstance(reason, str) or not reason):
        raise ContractError(f"{where}.unavailableReason", "is required when status is 'unavailable'")
    if status == "ok" and reason is not None:
        raise ContractError(f"{where}.unavailableReason", "must be null when status is 'ok'")

    reps_in = obj.get("repetitions")
    if not isinstance(reps_in, list):
        raise ContractError(f"{where}.repetitions", "must be a list")
    reps = []
    for i, r in enumerate(reps_in):
        w = f"{where}.repetitions[{i}]"
        if not isinstance(r, dict) or set(r) != {"start", "bottom", "end"}:
            raise ContractError(w, "must be an object with start, bottom and end")
        start, end = _time(r, "start", w), _time(r, "end", w)
        bottom = _time(r, "bottom", w, nullable=True)
        if not start < end:
            raise ContractError(w, f"requires start < end, got {start} and {end}")
        if bottom is not None and not start < bottom < end:
            raise ContractError(w, f"bottom {bottom} must lie strictly between start and end")
        reps.append(Repetition(start=start, bottom=bottom, end=end))

    un_in = obj.get("unavailable")
    if not isinstance(un_in, list):
        raise ContractError(f"{where}.unavailable", "must be a list")
    unavailable = []
    for i, u in enumerate(un_in):
        w = f"{where}.unavailable[{i}]"
        if not isinstance(u, dict) or set(u) != {"start", "end", "reason"}:
            raise ContractError(w, "must be an object with start, end and reason")
        start, end = _time(u, "start", w), _time(u, "end", w)
        if not start < end:
            raise ContractError(w, f"requires start < end, got {start} and {end}")
        if u["reason"] is not None and not isinstance(u["reason"], str):
            raise ContractError(f"{w}.reason", "must be a string or null")
        unavailable.append(Interval(start, end, u["reason"]))

    return RepPredictions(
        recording_id=recording_id, method=method, method_version=method_version, params=params,
        repetitions=tuple(reps), unavailable=tuple(unavailable), status=status, unavailable_reason=reason,
    )


def load_predictions(path: Path | str) -> RepPredictions:
    return parse_predictions(load_json(path), str(path))


def parameter_statuses(params: Any) -> list[dict[str, str]]:
    """Every string `status` at the top level of params or one level down
    (for example params.decoderConfig.status), sorted by path. Deeper
    nesting is not searched."""
    found = []
    if isinstance(params, dict):
        if isinstance(params.get("status"), str):
            found.append({"path": "params.status", "status": params["status"]})
        for key, value in params.items():
            if isinstance(value, dict) and isinstance(value.get("status"), str):
                found.append({"path": f"params.{key}.status", "status": value["status"]})
    return sorted(found, key=lambda f: f["path"])


def _evidence_note(synthetic: bool, incomplete: bool, statuses: list[dict[str, str]] | None,
                   separation: Any, aggregate: dict[str, Any]) -> str:
    parts = [
        "Results are only as valid as the reference annotations, the data split and the stated tolerance; "
        "they are not by themselves a feasibility gate pass or a measure of bench technique."
    ]
    if synthetic:
        parts.append("References are synthetic: these numbers check evaluator and baseline mechanics only "
                     "and must not be reported as accuracy on real people or footage.")
    if separation != "participant":
        parts.append(f"Participant separation was not established (participantSeparation: "
                     f"{separation if separation is not None else 'not stated'}); the same person may appear in "
                     "more than one partition, so results may overstate performance on new people.")
    if statuses is not None:
        flagged = [f for f in statuses if "unvalidated" in f["status"]]
        if flagged:
            listed = ", ".join(f"{f['path']} = {f['status']}" for f in flagged)
            parts.append(f"Method parameters are unvalidated ({listed}): engineering placeholders or "
                         "development-tuned values, not validated thresholds.")
        elif not statuses:
            parts.append("Method parameters carry no validation status; treat them as unvalidated.")
    if incomplete:
        parts.append("The report is incomplete: some recordings lack predictions or references and are "
                     "excluded from the aggregate.")
    if aggregate["recordings"]:
        bridged = aggregate["matchedThroughUnobservedTime"]
        if bridged is None:
            parts.append("Unobserved input time was not provided, so matches credited for motion the method "
                         "could not see are not identified.")
        elif bridged:
            noun = "repetition overlaps" if bridged == 1 else "repetitions overlap"
            parts.append(f"{bridged} matched {noun} time when the method's input was unobserved; those matches "
                         "were credited although the motion was hidden from the method (bridged or guessed).")
        if aggregate["recordingsWithUnobservedInput"] not in (0, aggregate["recordings"]):
            parts.append("Unobserved input time was provided for only some recordings.")
    return " ".join(parts)


def build_evaluation_report(
    references: Mapping[str, Annotation],
    predictions: Mapping[str, RepPredictions],
    tolerance_s: float,
    anchor: str,
    dataset_info: dict[str, Any],
    unobserved: Mapping[str, Sequence[Interval]] | None = None,
) -> dict[str, Any]:
    """`unobserved` optionally maps recording IDs to intervals where the
    method's input was unobserved (see observation.unobserved_intervals)."""
    if anchor not in ANCHORS:
        raise ContractError("anchor", f"must be one of {ANCHORS}, got {anchor!r}")
    if not finite(tolerance_s) or tolerance_s < 0:
        raise ContractError("tolerance", f"must be a finite number >= 0, got {tolerance_s!r}")
    if not isinstance(dataset_info, dict):
        raise ContractError("dataset", "dataset_info must be an object")
    try:
        dataset = json.loads(json.dumps(dataset_info, sort_keys=True, allow_nan=False))
    except (TypeError, ValueError) as exc:
        raise ContractError("dataset", f"dataset_info must be plain JSON data ({exc})") from exc
    for key, a in references.items():
        if a.recording_id != key:
            raise ContractError(f"references[{key!r}]", f"holds recording {a.recording_id!r}")
    for key, p in predictions.items():
        if p.recording_id != key:
            raise ContractError(f"predictions[{key!r}]", f"holds recording {p.recording_id!r}")

    configs = {json.dumps([p.method, p.method_version, p.params], sort_keys=True) for p in predictions.values()}
    if len(configs) > 1:
        raise ContractError("predictions", "all predictions in one report must come from the same method, "
                            "version and params")
    first = next(iter(predictions.values()), None)

    ids = sorted(set(references) | set(predictions))
    unobserved = unobserved or {}
    stray = sorted(set(unobserved) - set(ids))
    if stray:
        raise ContractError("unobserved", f"intervals given for recordings not in this report: {stray}")
    per_recording = []
    results = []
    missing_pred, missing_ref = [], []
    for rid in ids:
        if rid not in predictions:
            missing_pred.append(rid)
            per_recording.append({"recordingId": rid, "error": "missing-predictions"})
        elif rid not in references:
            missing_ref.append(rid)
            per_recording.append({"recordingId": rid, "error": "missing-reference"})
        else:
            res = evaluate_recording(references[rid], predictions[rid], tolerance_s, anchor, unobserved.get(rid))
            results.append(res)
            per_recording.append(res.to_json())

    provenance: dict[str, int] = {}
    for a in references.values():
        provenance[a.provenance.kind] = provenance.get(a.provenance.kind, 0) + 1
    synthetic = dataset.get("synthetic") is True or "synthetic" in provenance
    params = first.params if first else None
    statuses = parameter_statuses(params) if first else None
    incomplete = bool(missing_pred or missing_ref)
    aggregate = aggregate_results(results)

    return {
        "format": EVALUATION_REPORT_FORMAT,
        "version": FORMAT_VERSION,
        "configuration": {
            "method": first.method if first else None,
            "methodVersion": first.method_version if first else None,
            "params": params,
            "parameterStatus": statuses,
            "toleranceSeconds": tolerance_s,
            "anchor": anchor,
        },
        "dataset": dataset,
        "referenceProvenance": provenance,
        "complete": not incomplete,
        "missingPredictions": missing_pred,
        "missingReferences": missing_ref,
        "perRecording": per_recording,
        "aggregate": aggregate,
        "evidenceNote": _evidence_note(synthetic, incomplete, statuses, dataset.get("participantSeparation"),
                                       aggregate),
    }
