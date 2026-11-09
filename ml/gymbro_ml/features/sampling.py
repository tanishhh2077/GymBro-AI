"""Lower the sampling rate of a pose trace by selecting existing observations.

Used to measure how 10/15/30 Hz sampling changes features and event timing
(risk R07, experiments E4-E6). It never creates an observation: no
interpolation, and the selected observations keep their original index and
real media time rather than the grid time. A grid point with no source
observation strictly closer than half the new interval is skipped, so a
missing source frame stays a gap instead of being replaced by a neighbor
half an interval away. A selected frame without a pose stays a frame without
a pose; a pose failure is an observation, not an absence.
"""
from __future__ import annotations

import bisect
import math
from dataclasses import replace

from ..contracts import PoseTrace, Provenance, finite

# Distances within this many seconds of half the new interval count as "at the
# boundary" and are excluded, so floating-point noise on grid times such as
# 2/15 versus 4/30 cannot decide whether a gap gets filled.
_BOUNDARY_TOLERANCE_S = 1e-9
# Candidates whose distances differ by less than this are a tie (earlier wins).
_TIE_TOLERANCE_S = 1e-12


def _describe(trace: PoseTrace, target_fps: float, phase_offset_s: float) -> Provenance:
    note = (f"subsampled to {target_fps:g} Hz from {trace.target_fps:g} Hz with phase offset "
            f"{phase_offset_s!r} s by selecting the nearest existing observation strictly within "
            "half the new interval; nothing interpolated")
    notes = note if trace.provenance.notes is None else f"{trace.provenance.notes}; {note}"
    return replace(trace.provenance, notes=notes)


def subsample_trace(trace: PoseTrace, target_fps: float, phase_offset_s: float = 0.0) -> PoseTrace:
    """Select at most one existing observation per grid time
    k / target_fps + phase_offset_s inside [0, duration]."""
    if not finite(target_fps) or target_fps <= 0:
        raise ValueError(f"target_fps must be a positive finite number, got {target_fps!r}")
    if target_fps > trace.target_fps:
        raise ValueError(f"target_fps {target_fps!r} cannot exceed the trace's targetFps "
                         f"{trace.target_fps!r}; subsampling cannot create observations")
    if not finite(phase_offset_s):
        raise ValueError(f"phase_offset_s must be a finite number of seconds, got {phase_offset_s!r}")

    times = [f.time for f in trace.frames]
    half = 0.5 / target_fps
    first_k = math.floor(-phase_offset_s * target_fps) - 1
    last_k = math.ceil((trace.duration - phase_offset_s) * target_fps) + 1
    chosen: list[int] = []
    used: set[int] = set()
    for k in range(first_k, last_k + 1):
        grid = k / target_fps + phase_offset_s
        if grid < 0 or grid > trace.duration:
            continue
        best: int | None = None
        best_distance = math.inf
        lo = bisect.bisect_left(times, grid - half)
        hi = bisect.bisect_right(times, grid + half)
        for i in range(lo, hi):
            distance = abs(times[i] - grid)
            if distance >= half - _BOUNDARY_TOLERANCE_S or i in used:
                continue
            if distance < best_distance - _TIE_TOLERANCE_S:  # ties keep the earlier one
                best, best_distance = i, distance
        if best is not None:
            used.add(best)
            chosen.append(best)

    return replace(
        trace,
        target_fps=target_fps,
        provenance=_describe(trace, target_fps, phase_offset_s),
        frames=tuple(trace.frames[i] for i in sorted(chosen)),
    )
