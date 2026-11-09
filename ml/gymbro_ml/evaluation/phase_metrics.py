"""Frame-level phase metrics, for comparing baselines with a later sequence
model (TCN) on the same frames.

Targets come from contracts.phase_targets on the feature times. Frames whose
target is IGNORE_INDEX (outside coverage, unknown time, or a repetition with
no observable bottom) are excluded and counted. A predicted label of None
means the method abstained: it is not a prediction for precision, but it is a
miss for recall and for `accuracy`; `accuracyOnAvailable` excludes it. Per
class values with a zero denominator are None with a reason, as in metrics.py.

Optional unobserved input time (see observation.py) removes frames whose time
lies in it from scoring for every method alike, and counts them
(`excludedUnobservedFrames`). Without it, a method that labels frames inside
a masked gap from a bridged repetition gains accuracy over one that abstains
there, although neither saw the motion. Frames already ignored by the
reference count once, as ignored.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Sequence

from ..contracts import IGNORE_INDEX, PHASE_LABELS, Annotation, ContractError, Interval, RepPredictions, finite, phase_targets
from .metrics import _check_unobserved, rates

ABSTAINED = "abstained"


def predicted_phase_labels(predictions: RepPredictions, times: Sequence[float]) -> list[int | None]:
    """Turn predicted repetitions into per-frame labels; None where the method
    declared itself unavailable or a predicted rep has no bottom."""
    labels: list[int | None] = []
    for t in times:
        if not finite(t):
            raise ContractError("times", f"non-finite time {t!r}")
        if predictions.status == "unavailable" or any(u.start <= t < u.end for u in predictions.unavailable):
            labels.append(None)
            continue
        rep = next((r for r in predictions.repetitions if r.start <= t < r.end), None)
        if rep is None:
            labels.append(PHASE_LABELS.index("other"))
        elif rep.bottom is None:
            labels.append(None)
        else:
            labels.append(PHASE_LABELS.index("eccentric" if t < rep.bottom else "concentric"))
    return labels


@dataclass(frozen=True)
class PhaseCounts:
    # confusion[true_label][predicted label name or "abstained"]
    confusion: dict[str, dict[str, int]]
    ignored: int
    excluded_unobserved: int | None = None  # None = unobserved input not provided

    def to_json(self) -> dict[str, Any]:
        return {**_summarize(self.confusion, self.ignored),
                "unobservedInput": "not-provided" if self.excluded_unobserved is None else "provided",
                "excludedUnobservedFrames": self.excluded_unobserved}


def _empty_confusion() -> dict[str, dict[str, int]]:
    return {t: {p: 0 for p in (*PHASE_LABELS, ABSTAINED)} for t in PHASE_LABELS}


def _summarize(confusion: dict[str, dict[str, int]], ignored: int) -> dict[str, Any]:
    scored = sum(sum(row.values()) for row in confusion.values())
    abstained = sum(row[ABSTAINED] for row in confusion.values())
    correct = sum(confusion[c][c] for c in PHASE_LABELS)
    per_class = {}
    for c in PHASE_LABELS:
        tp = confusion[c][c]
        fp = sum(confusion[t][c] for t in PHASE_LABELS if t != c)
        fn = sum(n for p, n in confusion[c].items() if p != c)
        per_class[c] = {"support": tp + fn, "truePositives": tp, "falsePositives": fp, "falseNegatives": fn,
                        **rates(tp, fp, fn)}
    return {
        "scoredFrames": scored,
        "ignoredFrames": ignored,
        "abstainedFrames": abstained,
        "accuracy": correct / scored if scored else None,
        "accuracyOnAvailable": correct / (scored - abstained) if scored - abstained else None,
        "perClass": per_class,
        "confusion": confusion,
    }


def phase_frame_metrics(reference: Annotation, times: Sequence[float], predicted: Sequence[int | None],
                        unobserved: Sequence[Interval] | None = None) -> PhaseCounts:
    hidden = None if unobserved is None else _check_unobserved(unobserved)
    if len(times) != len(predicted):
        raise ContractError("predicted", f"length {len(predicted)} does not match times length {len(times)}")
    targets = phase_targets(reference, list(times))
    confusion = _empty_confusion()
    ignored = 0
    excluded = 0
    for i, (t, target, p) in enumerate(zip(times, targets, predicted)):
        if p is not None and (isinstance(p, bool) or not isinstance(p, int) or not 0 <= p < len(PHASE_LABELS)):
            raise ContractError(f"predicted[{i}]", f"label must be an index into {PHASE_LABELS} or None, got {p!r}")
        if target == IGNORE_INDEX:
            ignored += 1
            continue
        if hidden is not None and any(s <= t < e for s, e in hidden):
            excluded += 1
            continue
        confusion[PHASE_LABELS[target]][ABSTAINED if p is None else PHASE_LABELS[p]] += 1
    return PhaseCounts(confusion=confusion, ignored=ignored, excluded_unobserved=None if hidden is None else excluded)


def aggregate_phase_metrics(results: Sequence[PhaseCounts]) -> dict[str, Any]:
    """Pool frames across recordings by summing confusion counts."""
    total = _empty_confusion()
    for r in results:
        for t, row in r.confusion.items():
            for p, n in row.items():
                total[t][p] += n
    provided = [r for r in results if r.excluded_unobserved is not None]
    return {**_summarize(total, sum(r.ignored for r in results)),
            "recordingsWithUnobservedInput": len(provided),
            "excludedUnobservedFrames": sum(r.excluded_unobserved for r in provided) if provided else None}
