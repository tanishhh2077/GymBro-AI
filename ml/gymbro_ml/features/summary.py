"""Per-channel coverage of a FeatureSequence, for reports.

For each channel:

- `observed`: observations whose mask is true; `observedFraction` is that over
  all observations, or None when there are none (not 0, which would claim a
  measured absence).
- `longestMaskedRun`: the most consecutive masked observations, and
  `longestMaskedRunSpanS` the time from the first to the last observation of
  that run (0 for a single masked observation; None when nothing is masked).
- `longestGapBetweenObservedS`: the largest time between two consecutive
  observed values, covering both masked observations and observations missing
  from the trace (for example after subsampling). Masked runs at the start or
  end have no observed value on one side and are not counted here; None when
  fewer than two values are observed.
"""
from __future__ import annotations

from typing import Any

from ..contracts import FeatureSequence


def _channel_summary(times: tuple[float, ...], mask: list[bool]) -> dict[str, Any]:
    total = len(mask)
    observed_times = [t for t, m in zip(times, mask) if m]
    best_run, best_span = 0, None
    start = None
    for i, m in enumerate(mask + [True]):  # sentinel closes a trailing run
        if not m and start is None:
            start = i
        elif m and start is not None:
            run = i - start
            if run > best_run:
                best_run, best_span = run, times[i - 1] - times[start]
            start = None
    gaps = [b - a for a, b in zip(observed_times, observed_times[1:])]
    return {
        "observed": len(observed_times),
        "observedFraction": len(observed_times) / total if total else None,
        "longestMaskedRun": best_run,
        "longestMaskedRunSpanS": best_span,
        "longestGapBetweenObservedS": max(gaps) if gaps else None,
    }


def feature_mask_summary(fs: FeatureSequence) -> dict[str, Any]:
    return {
        "recordingId": fs.recording_id,
        "featureSet": fs.feature_set,
        "featureVersion": fs.feature_version,
        "observations": len(fs.times),
        "channels": {
            name: _channel_summary(fs.times, [row[c] for row in fs.mask])
            for c, name in enumerate(fs.channels)
        },
    }
