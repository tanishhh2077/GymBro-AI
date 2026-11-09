"""One-to-one matching of reference and predicted event times.

A predicted event may claim at most one reference event and the reverse, so
three predictions near one true repetition earn one match and two extras
(false positives), not three matches.

The matcher maximizes the number of pairs within the tolerance and, among all
maximum matchings, minimizes the total absolute time error. On a line an
optimal matching never needs crossing pairs: if reference r1 <= r2 were paired
with predicted p2 >= p1 crosswise, both uncrossed pairs (r1, p1) and (r2, p2)
are also within tolerance and their total error is no larger. So a dynamic
programme over the two sorted lists (like longest common subsequence) is
exact. Nearest-neighbour greedy is not: it can let one close pair block two
valid ones (see tests).
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Sequence

from ..contracts import ContractError, finite


@dataclass(frozen=True)
class EventMatch:
    # (reference index, predicted index, predicted - reference), indices into
    # the caller's original sequences, ordered by reference time.
    pairs: tuple[tuple[int, int, float], ...]
    unmatched_reference: tuple[int, ...]
    unmatched_predicted: tuple[int, ...]


def _checked_times(times: Sequence[float], where: str) -> list[float]:
    out = []
    for i, t in enumerate(times):
        if not finite(t):
            raise ContractError(f"{where}[{i}]", f"event time must be a finite number, got {t!r}")
        out.append(float(t))
    return out


def match_events(reference: Sequence[float], predicted: Sequence[float], tolerance: float) -> EventMatch:
    """Optimal one-to-one matching with an inclusive tolerance in seconds.

    Ties between equally good matchings go to the earliest predicted event, so
    the result depends only on the inputs.
    """
    if not finite(tolerance) or tolerance < 0:
        raise ContractError("tolerance", f"must be a finite number >= 0, got {tolerance!r}")
    ref = _checked_times(reference, "reference")
    pred = _checked_times(predicted, "predicted")

    r_order = sorted(range(len(ref)), key=lambda i: (ref[i], i))
    p_order = sorted(range(len(pred)), key=lambda i: (pred[i], i))
    rs = [ref[i] for i in r_order]
    ps = [pred[i] for i in p_order]
    n, m = len(rs), len(ps)

    # best[i][j] = (matches, -total_error) using the first i references and
    # first j predictions; move[i][j] records which option produced it.
    best = [[(0, 0.0)] * (m + 1) for _ in range(n + 1)]
    move = [[""] * (m + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        move[i][0] = "skip-ref"
    for j in range(1, m + 1):
        move[0][j] = "skip-pred"
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            # Option order fixes ties: skipping the later prediction first
            # leaves earlier predictions to be matched.
            choice, score = "skip-pred", best[i][j - 1]
            if best[i - 1][j] > score:
                choice, score = "skip-ref", best[i - 1][j]
            err = abs(ps[j - 1] - rs[i - 1])
            if err <= tolerance:
                prev = best[i - 1][j - 1]
                cand = (prev[0] + 1, prev[1] - err)
                if cand > score:
                    choice, score = "match", cand
            best[i][j], move[i][j] = score, choice

    pairs: list[tuple[int, int, float]] = []
    i, j = n, m
    while i > 0 or j > 0:
        step = move[i][j]
        if step == "match":
            pairs.append((r_order[i - 1], p_order[j - 1], ps[j - 1] - rs[i - 1]))
            i, j = i - 1, j - 1
        elif step == "skip-ref":
            i -= 1
        else:
            j -= 1
    pairs.sort(key=lambda p: (ref[p[0]], p[0]))
    matched_r = {p[0] for p in pairs}
    matched_p = {p[1] for p in pairs}
    return EventMatch(
        pairs=tuple(pairs),
        unmatched_reference=tuple(i for i in range(len(ref)) if i not in matched_r),
        unmatched_predicted=tuple(j for j in range(len(pred)) if j not in matched_p),
    )
