"""Where a method's input channel was unobserved.

The evaluator only sees predictions and references. A reference annotator may
label straight through a stretch where the pose was lost, so a method that
joins observations across that stretch and happens to land near the true event
earns a match for motion it never saw. `unobserved_intervals` reports those
stretches so the evaluator can count such matches beside TP/FP/FN.

Intervals are half-open [start, end) in media time, built from actual frame
times: a masked run spans from the last observation before it to the first
observation after it (or from the first frame / to the last frame when there
is none), and two consecutive observations further apart than `max_gap_s`
span the gap between them. Touching intervals are merged.
"""
from __future__ import annotations

from ..contracts import ContractError, FeatureSequence, Interval, finite
from .baselines import _channel_samples

MASKED = "masked-observation"
GAP = "observation-gap"


def unobserved_intervals(fs: FeatureSequence, channel: str, max_gap_s: float) -> list[Interval]:
    if not finite(max_gap_s) or max_gap_s <= 0:
        raise ContractError("max_gap_s", f"must be a finite number > 0, got {max_gap_s!r}")
    samples = _channel_samples(fs, {"channel": channel})
    if not samples:
        return []
    raw: list[Interval] = []
    last_obs: float | None = None
    run_start: float | None = None  # start of the current masked run
    for t, v in samples:
        if v is None:
            if run_start is None:
                run_start = last_obs if last_obs is not None else t
            continue
        if run_start is not None:
            raw.append(Interval(run_start, t, MASKED))
            run_start = None
        elif last_obs is not None and t - last_obs > max_gap_s:
            raw.append(Interval(last_obs, t, GAP))
        last_obs = t
    if run_start is not None:
        raw.append(Interval(run_start, samples[-1][0], MASKED))

    merged: list[Interval] = []
    for iv in raw:
        if iv.end <= iv.start:
            continue
        if merged and iv.start <= merged[-1].end:
            last = merged[-1]
            reason = last.reason if iv.reason == last.reason else f"{last.reason}; {iv.reason}"
            merged[-1] = Interval(last.start, max(last.end, iv.end), reason)
        else:
            merged.append(iv)
    return merged
