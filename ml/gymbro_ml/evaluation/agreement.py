"""Describe how two annotators' labels for one recording agree
(gymbro.annotation-agreement v1).

This feeds experiment E2 / gate G2. It reports numbers only: no agreement
threshold has been accepted, so it never says pass or fail. Independence
(different people, blind, not model-assisted, same rubric) is reported as data
because agreement between non-independent labels says little about label
reliability.

Matching reuses the evaluator's one-to-one matcher with annotation A as the
reference side; counts are reported for both sides (matched, only in A, only
in B) and timing differences are B minus A.
"""
from __future__ import annotations

from typing import Any

from ..contracts import AGREEMENT_REPORT_FORMAT, FORMAT_VERSION, Annotation, ContractError, finite
from .matching import match_events
from .metrics import ANCHORS, BOUNDARIES, _length, _subtract, _union, timing_summary

NO_CRITERIA_NOTE = (
    "No agreement criteria or tolerances have been accepted; gate G2 is NOT RUN. These numbers describe "
    "agreement under the stated tolerance and are not a pass or fail."
)


def _overlap(a: list[tuple[float, float]], b: list[tuple[float, float]], empty_reason: str) -> dict[str, Any]:
    a, b = _union(a), _union(b)
    both = _subtract(a, _subtract(a, b))
    either = _union(a + b)
    out: dict[str, Any] = {
        "secondsA": _length(a),
        "secondsB": _length(b),
        "secondsBoth": _length(both),
        "secondsEither": _length(either),
    }
    if out["secondsEither"] > 0:
        out["jaccard"] = out["secondsBoth"] / out["secondsEither"]
    else:
        out["jaccard"] = None
        out["undefinedReason"] = empty_reason
    return out


def _unseen_by(ann: Annotation, t: float) -> bool:
    """True when `ann` did not label time t (outside coverage or unknown)."""
    if t < ann.coverage.start or t > ann.coverage.end:
        return True
    return any(u.start < t < u.end for u in ann.unknown)


def annotation_agreement(a: Annotation, b: Annotation, tolerance_s: float, anchor: str = "end") -> dict[str, Any]:
    if a.recording_id != b.recording_id:
        raise ContractError("recordingId", f"annotations are for different recordings: {a.recording_id!r} and {b.recording_id!r}")
    if anchor not in ANCHORS:
        raise ContractError("anchor", f"must be one of {ANCHORS}, got {anchor!r}")
    if not finite(tolerance_s) or tolerance_s < 0:
        raise ContractError("tolerance", f"must be a finite number >= 0, got {tolerance_s!r}")

    checks = {
        "differentAnnotators": a.annotator_id != b.annotator_id,
        "bothBlind": a.blind and b.blind,
        "neitherModelAssisted": not a.model_assisted and not b.model_assisted,
        "sameRubricVersion": a.rubric_version == b.rubric_version,
    }
    reason_names = {"differentAnnotators": "same-annotator", "bothBlind": "not-blind",
                    "neitherModelAssisted": "model-assisted", "sameRubricVersion": "rubric-mismatch"}
    reasons = [reason_names[k] for k, ok in checks.items() if not ok]

    def anchor_of(r):
        return r.end if anchor == "end" else r.bottom

    ra, rb = a.repetitions, b.repetitions
    ia = [i for i, r in enumerate(ra) if anchor_of(r) is not None]
    ib = [j for j, r in enumerate(rb) if anchor_of(r) is not None]
    m = match_events([anchor_of(ra[i]) for i in ia], [anchor_of(rb[j]) for j in ib], tolerance_s)
    pairs = [(ia[x], ib[y]) for x, y, _ in m.pairs]
    only_a = [ia[x] for x in m.unmatched_reference]
    only_b = [ib[y] for y in m.unmatched_predicted]

    errors: dict[str, list[float]] = {k: [] for k in BOUNDARIES}
    skipped = 0
    for i, j in pairs:
        errors["start"].append(rb[j].start - ra[i].start)
        errors["end"].append(rb[j].end - ra[i].end)
        if ra[i].bottom is None or rb[j].bottom is None:
            skipped += 1
        else:
            errors["bottom"].append(rb[j].bottom - ra[i].bottom)
    timing = {k: timing_summary(v) for k, v in errors.items()}
    timing["bottom"]["skippedMissingBottom"] = skipped

    def frac(n_matched: int, n: int) -> float | None:
        return n_matched / n if n else None

    return {
        "format": AGREEMENT_REPORT_FORMAT,
        "version": FORMAT_VERSION,
        "recordingId": a.recording_id,
        "annotators": {"a": a.annotator_id, "b": b.annotator_id},
        "rubricVersions": {"a": a.rubric_version, "b": b.rubric_version},
        "provenanceKinds": {"a": a.provenance.kind, "b": b.provenance.kind},
        "toleranceSeconds": tolerance_s,
        "anchor": anchor,
        "independence": {**checks, "independent": not reasons, "reasons": reasons},
        "counts": {"a": len(ra), "b": len(rb)},
        "unmatchableA": len(ra) - len(ia),
        "unmatchableB": len(rb) - len(ib),
        "matched": len(pairs),
        "onlyInA": len(only_a),
        "onlyInB": len(only_b),
        "unmatchedA": only_a,
        "unmatchedB": only_b,
        "onlyInAWhereBUnknownOrUncovered": sum(1 for i in only_a if _unseen_by(b, anchor_of(ra[i]))),
        "onlyInBWhereAUnknownOrUncovered": sum(1 for j in only_b if _unseen_by(a, anchor_of(rb[j]))),
        "matchedFractionOfA": frac(len(pairs), len(ia)),
        "matchedFractionOfB": frac(len(pairs), len(ib)),
        "matches": [{"aIndex": i, "bIndex": j} for i, j in pairs],
        "timing": timing,
        "unknownOverlap": _overlap([(u.start, u.end) for u in a.unknown], [(u.start, u.end) for u in b.unknown],
                                   "no-unknown-in-either"),
        "coverageOverlap": _overlap([(a.coverage.start, a.coverage.end)], [(b.coverage.start, b.coverage.end)],
                                    "no-coverage-in-either"),
        "criteria": None,
        "note": NO_CRITERIA_NOTE,
    }
