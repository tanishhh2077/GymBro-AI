"""Cycle-phase targets and decoding (standard library only).

Some datasets label only where each repetition starts and ends, with no
turnaround, so eccentric/concentric phase targets cannot be built. Instead
every frame inside a labelled repetition gets its progress through that
repetition as an angle (0 at the start, 2*pi at the end), represented by its
sine and cosine so the target has no jump at the wrap. A model also predicts
whether a frame is inside any repetition.

Decoding counts one repetition per full turn of the predicted angle inside a
stretch of consecutive "inside" frames. In version 1, frames the model could
not see (no observed feature) and time gaps break a stretch; a turn is never
completed across them. They are always reported as unavailable. Repetitions
carry no turnaround (`bottom` is None).

Version 2 adds optional settings, each off by default so version 1 results stay
reproducible; the method version is "2" when any is set.

- `max_unobserved_seconds` carries a stretch across a short run of unobserved
  frames (a pose detector commonly misses single frames). The run is still
  reported as unavailable.
- `max_hole_seconds` carries it across a short run of observed frames that are
  not usable: the inside flag dipped, or the (sin, cos) pair is shorter than
  `min_phase_length` and so names no angle.
- Neither bridges a single time step longer than `max_gap_seconds`.
- `turn_origin: "stretch-start"` counts turns from the first angle of the
  stretch instead of from angle zero. A network trained without a fixed start
  point (rotation-invariant loss) has an arbitrary zero; counting from zero
  would split every repetition into two partial turns.
"""
from __future__ import annotations

import copy
import math
from typing import Any, Sequence

from ..contracts import Annotation, ContractError, Interval, RepPredictions, Repetition, finite

METHOD = "tcn-cycle-phase"
METHOD_VERSION = "1"
METHOD_VERSION_TOLERANT = "2"
TOLERANCES = ("max_unobserved_seconds", "max_hole_seconds", "min_phase_length")
TURN_ORIGINS = ("zero", "stretch-start")
TWO_PI = 2 * math.pi
_EPS = 1e-6
REASON_UNOBSERVED = "no observed feature"
REASON_GAP = "time gap longer than max_gap_seconds"


def cycle_targets(annotation: Annotation, times: Sequence[float]) -> tuple[list[float], list[float], list[int], list[bool]]:
    """Per frame: sin and cos of the cycle angle, whether the frame is inside a
    repetition, and whether the annotation says anything about it (False outside
    coverage and inside unknown intervals; such frames must not enter a loss)."""
    sin, cos, inside, known = [], [], [], []
    for t in times:
        if not finite(t):
            raise ContractError("times", f"non-finite time {t!r}")
        is_known = annotation.coverage.start <= t < annotation.coverage.end and not any(
            u.start <= t < u.end for u in annotation.unknown)
        rep = next((r for r in annotation.repetitions if r.start <= t < r.end), None) if is_known else None
        angle = TWO_PI * (t - rep.start) / (rep.end - rep.start) if rep else 0.0
        sin.append(math.sin(angle) if rep else 0.0)
        cos.append(math.cos(angle) if rep else 0.0)
        inside.append(1 if rep else 0)
        known.append(is_known)
    return sin, cos, inside, known


def check_params(params: Any) -> dict[str, Any]:
    if not isinstance(params, dict):
        raise ContractError("params", "must be an object")
    for key in ("inside_threshold", "min_phase_advance", "max_gap_seconds", "min_rep_seconds", "max_rep_seconds"):
        if not finite(params.get(key)):
            raise ContractError(f"params.{key}", "must be a finite number")
    if not 0 < params["inside_threshold"] < 1 or not 0 < params["min_phase_advance"] <= 1:
        raise ContractError("params", "inside_threshold must be in (0, 1) and min_phase_advance in (0, 1]")
    if params["max_gap_seconds"] <= 0 or not 0 <= params["min_rep_seconds"] < params["max_rep_seconds"]:
        raise ContractError("params", "need max_gap_seconds > 0 and 0 <= min_rep_seconds < max_rep_seconds")
    for key in TOLERANCES:
        if key in params and (not finite(params[key]) or params[key] < 0):
            raise ContractError(f"params.{key}", "must be a finite number of at least 0")
    if params.get("min_phase_length", 0) >= 1:
        raise ContractError("params.min_phase_length", "must be below 1")
    if params.get("turn_origin", TURN_ORIGINS[0]) not in TURN_ORIGINS:
        raise ContractError("params.turn_origin", f"must be one of {TURN_ORIGINS}")
    return params


def _merge(intervals: list[Interval]) -> tuple[Interval, ...]:
    merged: list[Interval] = []
    for iv in sorted(intervals, key=lambda i: (i.start, i.end)):
        if merged and iv.start <= merged[-1].end:
            last = merged[-1]
            reasons = last.reason if iv.reason in (last.reason or "") else f"{last.reason}; {iv.reason}"
            merged[-1] = Interval(last.start, max(last.end, iv.end), reasons)
        else:
            merged.append(iv)
    return tuple(merged)


def decode_cycles(recording_id: str, times: Sequence[float], sin: Sequence[float], cos: Sequence[float],
                  inside_prob: Sequence[float], valid: Sequence[bool], params: dict[str, Any]) -> RepPredictions:
    p = check_params(params)
    n = len(times)
    if not (len(sin) == len(cos) == len(inside_prob) == len(valid) == n) or n == 0:
        raise ContractError("inputs", "times, sin, cos, inside_prob and valid must be non-empty and equally long")
    for i in range(n):
        if not finite(times[i]) or (i and times[i] <= times[i - 1]):
            raise ContractError(f"times[{i}]", "times must be finite and strictly increasing")
    echo = copy.deepcopy(p)
    max_unobserved, max_hole, min_length = (p.get(key, 0) for key in TOLERANCES)
    from_stretch_start = p.get("turn_origin", TURN_ORIGINS[0]) == "stretch-start"
    tolerant = max_unobserved or max_hole or min_length or from_stretch_start
    version = METHOD_VERSION_TOLERANT if tolerant else METHOD_VERSION
    if not any(valid):
        span = (Interval(times[0], times[-1], REASON_UNOBSERVED),) if n > 1 else ()
        return RepPredictions(recording_id, METHOD, version, echo, (), span, "unavailable", REASON_UNOBSERVED)

    unavailable: list[Interval] = []
    step = times[1] - times[0] if n > 1 else 0.0
    i = 0
    while i < n:  # runs of unobserved frames
        if valid[i]:
            i += 1
            continue
        j = i
        while j + 1 < n and not valid[j + 1]:
            j += 1
        unavailable.append(Interval(times[i], times[j + 1] if j + 1 < n else times[j] + step, REASON_UNOBSERVED))
        i = j + 1
    for i in range(1, n):
        if valid[i] and valid[i - 1] and times[i] - times[i - 1] > p["max_gap_seconds"]:
            unavailable.append(Interval(times[i - 1], times[i], REASON_GAP))

    def usable(k: int) -> bool:
        return (bool(valid[k]) and inside_prob[k] >= p["inside_threshold"]
                and math.hypot(sin[k], cos[k]) >= min_length)

    def next_member(j: int) -> int | None:
        """The usable frame that continues a stretch after usable frame j, if any."""
        m = j + 1
        while m < n and not usable(m):
            m += 1
        if m >= n:
            return None
        span = times[m] - times[j]
        between = range(j + 1, m)
        if not between:
            return m if span <= p["max_gap_seconds"] else None
        if any(times[k + 1] - times[k] > p["max_gap_seconds"] for k in range(j, m)):
            return None
        if any(not valid[k] for k in between) and span > max_unobserved:
            return None
        if any(valid[k] for k in between) and span > max_hole:
            return None
        return m

    reps: list[Repetition] = []
    i = 0
    while i < n:
        if not usable(i):
            i += 1
            continue
        members = [i]  # usable frames of one stretch, bridged over tolerated runs
        while (m := next_member(members[-1])) is not None:
            members.append(m)
        j = members[-1]
        # The stretch ends at the next frame's time when that frame directly follows it.
        contiguous_end = j + 1 < n and valid[j + 1] and times[j + 1] - times[j] <= p["max_gap_seconds"]
        stretch_end = times[j + 1] if contiguous_end else times[j]
        # Unwrapped angle: each step is taken as the shortest way round, so a small
        # backward wobble does not look like a whole turn.
        previous = math.atan2(sin[i], cos[i]) % TWO_PI
        total = seg_start_total = 0.0 if from_stretch_start else previous
        seg_start_time, turns = times[i], 0
        for k in members[1:]:
            angle = math.atan2(sin[k], cos[k]) % TWO_PI
            total += (angle - previous + math.pi) % TWO_PI - math.pi
            previous = angle
            while total >= TWO_PI * (turns + 1) - _EPS:  # crossed into the next turn at frame k
                turns += 1
                _add(reps, seg_start_time, times[k], TWO_PI * turns - seg_start_total, p)
                seg_start_time, seg_start_total = times[k], TWO_PI * turns
        _add(reps, seg_start_time, stretch_end, total - seg_start_total, p)
        i = j + 1
    return RepPredictions(recording_id, METHOD, version, echo, tuple(reps), _merge(unavailable), "ok")


def _add(reps: list[Repetition], start: float, end: float, advance: float, p: dict[str, Any]) -> None:
    """Keep the segment as a repetition when it covers enough of a turn and has a plausible length."""
    if advance >= p["min_phase_advance"] * TWO_PI - _EPS and p["min_rep_seconds"] <= end - start <= p["max_rep_seconds"]:
        reps.append(Repetition(start=start, end=end, bottom=None))
