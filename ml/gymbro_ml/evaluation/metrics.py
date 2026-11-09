"""Repetition metrics for one recording and micro-aggregates across recordings.

Definitions (all times in seconds on the media timeline):

- Each repetition is reduced to one *anchor* time for matching: its `end`
  (default, always defined) or its `bottom`. Under the bottom anchor a
  repetition whose bottom is None cannot be matched; it is counted as
  *unmatchable* and excluded from TP/FP/FN instead of silently dropped.
- Matching is one-to-one under an inclusive tolerance (see matching.py).
  TP = matched pairs, FN = unmatched matchable references, FP = unmatched
  matchable predictions in known time.
- A prediction that matches nothing and whose anchor lies inside an annotated
  unknown interval or outside annotated coverage is not a false positive: the
  reference does not say what happened there. Such predictions are reported
  (`predictionsInUnknown`, `predictionsOutsideCoverage`) and left out of the
  predicted count. Boundary instants count as known time, because reference
  repetitions may legitimately end exactly where unknown time starts.
- Precision = TP/(TP+FP), recall = TP/(TP+FN), F1 = 2TP/(2TP+FP+FN). A value
  whose denominator is zero is None with a machine-readable reason; it is never
  silently 0 or 1. F1 is therefore defined (possibly 0.0) whenever any
  reference or prediction exists, even if precision or recall is None, and is
  None only when TP = FP = FN = 0.
- Method coverage = known annotated time the method declared available,
  divided by known annotated time. A reference repetition overlapping
  method-unavailable time still counts as a miss when unmatched (abstaining is
  not success) and is also reported separately.
- Optional unobserved input time (see observation.py) is where the method's
  input channel was masked or had a long gap. A reference repetition
  overlapping it is counted in `referenceInUnobserved`, and a TP whose
  reference repetition overlaps it in `matchedThroughUnobservedTime`: the
  method was credited for motion it could not see (bridged or guessed). These
  are reported beside TP/FP/FN and do not change them. Without that input the
  fields are None and `unobservedInput` is "not-provided", never 0.
- Aggregates sum TP/FP/FN across recordings (micro-averaging), so a recording
  with many repetitions weighs more than one with few.
"""
from __future__ import annotations

import statistics
from dataclasses import dataclass, field
from typing import Any, Sequence

from ..contracts import Annotation, ContractError, Interval, RepPredictions, Repetition, finite
from .matching import match_events

ANCHORS = ("end", "bottom")
BOUNDARIES = ("start", "bottom", "end")


def rates(tp: int, fp: int, fn: int) -> dict[str, Any]:
    """Precision, recall and F1 with explicit reasons for undefined values."""
    reasons: dict[str, str] = {}
    if tp + fp == 0 and tp + fn == 0:
        both = "no-reference-and-no-predictions"
        return {"precision": None, "recall": None, "f1": None,
                "undefinedReasons": {"precision": both, "recall": both, "f1": both}}
    precision = tp / (tp + fp) if tp + fp else None
    recall = tp / (tp + fn) if tp + fn else None
    if precision is None:
        reasons["precision"] = "no-predictions"
    if recall is None:
        reasons["recall"] = "no-reference"
    # Both-empty returned above, so this denominator is positive.
    f1 = 2 * tp / (2 * tp + fp + fn)
    return {"precision": precision, "recall": recall, "f1": f1, "undefinedReasons": reasons}


def timing_summary(errors: Sequence[float]) -> dict[str, Any]:
    """Signed timing error statistics; None (not 0) when there is no pair."""
    if not errors:
        return {"n": 0, "mean": None, "median": None, "meanAbs": None, "maxAbs": None}
    abs_errors = [abs(e) for e in errors]
    return {
        "n": len(errors),
        "mean": sum(errors) / len(errors),
        "median": statistics.median(errors),
        "meanAbs": sum(abs_errors) / len(errors),
        "maxAbs": max(abs_errors),
    }


# ---- interval arithmetic on half-open [start, end) intervals ---------------

def _union(intervals: Sequence[tuple[float, float]]) -> list[tuple[float, float]]:
    merged: list[tuple[float, float]] = []
    for s, e in sorted(i for i in intervals if i[1] > i[0]):
        if merged and s <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], e))
        else:
            merged.append((s, e))
    return merged


def _subtract(base: list[tuple[float, float]], cut: list[tuple[float, float]]) -> list[tuple[float, float]]:
    out: list[tuple[float, float]] = []
    for s, e in base:
        pieces = [(s, e)]
        for cs, ce in cut:
            nxt = []
            for ps, pe in pieces:
                if ce <= ps or cs >= pe:
                    nxt.append((ps, pe))
                    continue
                if cs > ps:
                    nxt.append((ps, cs))
                if ce < pe:
                    nxt.append((ce, pe))
            pieces = nxt
        out.extend(pieces)
    return out


def _length(intervals: Sequence[tuple[float, float]]) -> float:
    return sum(e - s for s, e in intervals)


def _overlaps(start: float, end: float, intervals: Sequence[tuple[float, float]]) -> bool:
    return any(s < end and start < e for s, e in intervals)


def known_time(annotation: Annotation) -> list[tuple[float, float]]:
    """Annotated coverage minus annotated unknown intervals."""
    cov = [(annotation.coverage.start, annotation.coverage.end)]
    return _subtract(cov, _union([(u.start, u.end) for u in annotation.unknown]))


# ---- per-recording evaluation ---------------------------------------------

def _anchor(rep: Repetition, anchor: str) -> float | None:
    return rep.end if anchor == "end" else rep.bottom


def _check_reps(repetitions: Sequence[Repetition], where: str) -> None:
    for i, r in enumerate(repetitions):
        for name in ("start", "end"):
            if not finite(getattr(r, name)):
                raise ContractError(f"{where}[{i}].{name}", f"must be a finite number, got {getattr(r, name)!r}")
        if r.bottom is not None and not finite(r.bottom):
            raise ContractError(f"{where}[{i}].bottom", f"must be a finite number or None, got {r.bottom!r}")


@dataclass(frozen=True)
class RecordingResult:
    recording_id: str
    tp: int
    fp: int
    fn: int
    reference_count: int
    predicted_count: int
    known_seconds: float
    available_seconds: float
    timing_errors: dict[str, list[float]]
    skipped_missing_bottom: int
    details: dict[str, Any] = field(default_factory=dict)

    def to_json(self) -> dict[str, Any]:
        timing = {b: timing_summary(self.timing_errors[b]) for b in BOUNDARIES}
        timing["bottom"]["skippedMissingBottom"] = self.skipped_missing_bottom
        count_error = self.predicted_count - self.reference_count
        return {
            "recordingId": self.recording_id,
            "referenceCount": self.reference_count,
            "predictedCount": self.predicted_count,
            "countError": count_error,
            "absCountError": abs(count_error),
            "truePositives": self.tp,
            "falsePositives": self.fp,
            "falseNegatives": self.fn,
            "rates": rates(self.tp, self.fp, self.fn),
            "timing": timing,
            "coverage": _coverage_json(self.known_seconds, self.available_seconds),
            **self.details,
        }


def _coverage_json(known: float, available: float) -> dict[str, Any]:
    if known <= 0:
        return {"knownSeconds": known, "availableSeconds": available, "fraction": None,
                "undefinedReason": "no-known-annotated-time"}
    return {"knownSeconds": known, "availableSeconds": available, "fraction": available / known}


def _check_unobserved(intervals: Sequence[Interval]) -> list[tuple[float, float]]:
    out = []
    for k, iv in enumerate(intervals):
        if not isinstance(iv, Interval) or not finite(iv.start) or not finite(iv.end) or not iv.start < iv.end:
            raise ContractError(f"unobserved[{k}]", f"must be an Interval with finite start < end, got {iv!r}")
        out.append((float(iv.start), float(iv.end)))
    return _union(out)


def evaluate_recording(
    reference: Annotation,
    predictions: RepPredictions,
    tolerance_s: float,
    anchor: str = "end",
    unobserved: Sequence[Interval] | None = None,
) -> RecordingResult:
    """Compare one recording's predicted repetitions with its reference.

    `unobserved` (optional) lists half-open intervals where the method's input
    was unobserved, for example from observation.unobserved_intervals.
    """
    if anchor not in ANCHORS:
        raise ContractError("anchor", f"must be one of {ANCHORS}, got {anchor!r}")
    if not finite(tolerance_s) or tolerance_s < 0:
        raise ContractError("tolerance", f"must be a finite number >= 0, got {tolerance_s!r}")
    if reference.recording_id != predictions.recording_id:
        raise ContractError(
            "recordingId",
            f"reference recording {reference.recording_id!r} != predictions recording {predictions.recording_id!r}",
        )
    _check_reps(reference.repetitions, "reference.repetitions")
    _check_reps(predictions.repetitions, "predictions.repetitions")
    hidden = None if unobserved is None else _check_unobserved(unobserved)

    refs = reference.repetitions
    preds = predictions.repetitions
    ref_ok = [i for i, r in enumerate(refs) if _anchor(r, anchor) is not None]
    pred_ok = [j for j, p in enumerate(preds) if _anchor(p, anchor) is not None]
    m = match_events([_anchor(refs[i], anchor) for i in ref_ok], [_anchor(preds[j], anchor) for j in pred_ok], tolerance_s)
    pairs = [(ref_ok[a], pred_ok[b]) for a, b, _ in m.pairs]
    unmatched_ref = [ref_ok[a] for a in m.unmatched_reference]

    cov = reference.coverage
    unknown = [(u.start, u.end) for u in reference.unknown]
    in_unknown: list[int] = []
    outside: list[int] = []
    false_pos: list[int] = []
    for b in m.unmatched_predicted:
        j = pred_ok[b]
        t = _anchor(preds[j], anchor)
        if t < cov.start or t > cov.end:
            outside.append(j)
        elif any(s < t < e for s, e in unknown):
            in_unknown.append(j)
        else:
            false_pos.append(j)
    # Unmatchable predictions are located by their end, which always exists.
    pred_unmatchable = [j for j in range(len(preds)) if j not in set(pred_ok)]
    excused_unmatchable = 0
    for j in pred_unmatchable:
        t = preds[j].end
        if t < cov.start or t > cov.end or any(s < t < e for s, e in unknown):
            excused_unmatchable += 1
    predicted_count = len(preds) - len(in_unknown) - len(outside) - excused_unmatchable

    known = known_time(reference)
    if predictions.status == "unavailable":
        unavailable = list(known)
    else:
        unavailable = _union([(u.start, u.end) for u in predictions.unavailable])
    available = _subtract(known, unavailable)
    ref_in_unavailable = [i for i, r in enumerate(refs) if _overlaps(r.start, r.end, unavailable)]
    missed_in_unavailable = [i for i in unmatched_ref if i in set(ref_in_unavailable)]

    errors: dict[str, list[float]] = {b: [] for b in BOUNDARIES}
    skipped = 0
    for i, j in pairs:
        errors["start"].append(preds[j].start - refs[i].start)
        errors["end"].append(preds[j].end - refs[i].end)
        if refs[i].bottom is None or preds[j].bottom is None:
            skipped += 1
        else:
            errors["bottom"].append(preds[j].bottom - refs[i].bottom)

    details = {
        "anchor": anchor,
        "toleranceSeconds": tolerance_s,
        "status": predictions.status,
        "unavailableReason": predictions.unavailable_reason,
        "matches": [
            {"referenceIndex": i, "predictedIndex": j,
             "anchorError": _anchor(preds[j], anchor) - _anchor(refs[i], anchor)}
            for i, j in pairs
        ],
        "unmatchedReference": unmatched_ref,
        "unmatchedPredicted": false_pos,
        "referenceUnmatchable": len(refs) - len(ref_ok),
        "predictedUnmatchable": len(pred_unmatchable),
        "predictionsInUnknown": len(in_unknown),
        "predictionsOutsideCoverage": len(outside),
        "referenceInUnavailable": len(ref_in_unavailable),
        "missedInUnavailable": len(missed_in_unavailable),
    }
    if hidden is None:
        details.update(unobservedInput="not-provided", unobservedKnownSeconds=None,
                       referenceInUnobserved=None, matchedThroughUnobservedTime=None)
    else:
        details.update(
            unobservedInput="provided",
            unobservedKnownSeconds=_length(_subtract(known, _subtract(known, hidden))),
            referenceInUnobserved=sum(1 for r in refs if _overlaps(r.start, r.end, hidden)),
            matchedThroughUnobservedTime=sum(1 for i, _ in pairs if _overlaps(refs[i].start, refs[i].end, hidden)),
        )
    return RecordingResult(
        recording_id=reference.recording_id,
        tp=len(pairs),
        fp=len(false_pos),
        fn=len(unmatched_ref),
        reference_count=len(refs),
        predicted_count=predicted_count,
        known_seconds=_length(known),
        available_seconds=_length(available),
        timing_errors=errors,
        skipped_missing_bottom=skipped,
        details=details,
    )


def aggregate_results(results: Sequence[RecordingResult]) -> dict[str, Any]:
    """Micro-aggregate: sum counts and pool timing errors across recordings."""
    tp = sum(r.tp for r in results)
    fp = sum(r.fp for r in results)
    fn = sum(r.fn for r in results)
    count_errors = [r.predicted_count - r.reference_count for r in results]
    timing = {b: timing_summary([e for r in results for e in r.timing_errors[b]]) for b in BOUNDARIES}
    timing["bottom"]["skippedMissingBottom"] = sum(r.skipped_missing_bottom for r in results)
    known = sum(r.known_seconds for r in results)
    available = sum(r.available_seconds for r in results)

    def total(key: str) -> int:
        return sum(r.details.get(key, 0) for r in results)

    return {
        "recordings": len(results),
        "referenceCount": sum(r.reference_count for r in results),
        "predictedCount": sum(r.predicted_count for r in results),
        "sumCountError": sum(count_errors),
        "sumAbsCountError": sum(abs(e) for e in count_errors),
        "meanAbsCountError": sum(abs(e) for e in count_errors) / len(results) if results else None,
        "recordingsWithExactCount": sum(1 for e in count_errors if e == 0),
        "truePositives": tp,
        "falsePositives": fp,
        "falseNegatives": fn,
        "rates": rates(tp, fp, fn),
        "timing": timing,
        "coverage": _coverage_json(known, available),
        "referenceUnmatchable": total("referenceUnmatchable"),
        "predictedUnmatchable": total("predictedUnmatchable"),
        "predictionsInUnknown": total("predictionsInUnknown"),
        "predictionsOutsideCoverage": total("predictionsOutsideCoverage"),
        "referenceInUnavailable": total("referenceInUnavailable"),
        "missedInUnavailable": total("missedInUnavailable"),
        **_unobserved_totals(results),
    }


def _unobserved_totals(results: Sequence[RecordingResult]) -> dict[str, Any]:
    provided = [r for r in results if r.details.get("unobservedInput") == "provided"]
    keys = ("unobservedKnownSeconds", "referenceInUnobserved", "matchedThroughUnobservedTime")
    out: dict[str, Any] = {"recordingsWithUnobservedInput": len(provided)}
    for key in keys:
        out[key] = sum(r.details[key] for r in provided) if provided else None
    return out
