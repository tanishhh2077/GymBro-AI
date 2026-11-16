"""Cycle-phase targets and decoding (standard library only).

Some datasets label only where each repetition starts and ends, with no
turnaround, so eccentric/concentric phase targets cannot be built. Instead
every frame inside a labelled repetition gets its progress through that
repetition as an angle (0 at the start, 2*pi at the end), represented by its
sine and cosine so the target has no jump at the wrap. A model also predicts
whether a frame is inside any repetition.

Decoding counts one repetition per full turn of the predicted angle inside a
stretch of consecutive "inside" frames. Frames the model could not see (no
observed feature) and time gaps break a stretch and are reported as
unavailable; a turn is never completed across them. Repetitions carry no
turnaround (`bottom` is None).
"""
from __future__ import annotations

import copy
import math
from typing import Any, Sequence

from ..contracts import Annotation, ContractError, Interval, RepPredictions, Repetition, finite

METHOD = "tcn-cycle-phase"
METHOD_VERSION = "1"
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
    if not any(valid):
        span = (Interval(times[0], times[-1], REASON_UNOBSERVED),) if n > 1 else ()
        return RepPredictions(recording_id, METHOD, METHOD_VERSION, echo, (), span, "unavailable", REASON_UNOBSERVED)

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
        return bool(valid[k]) and inside_prob[k] >= p["inside_threshold"]

    reps: list[Repetition] = []
    i = 0
    while i < n:
        if not usable(i):
            i += 1
            continue
        j = i  # stretch i..j of consecutive inside frames with no long gap
        while j + 1 < n and usable(j + 1) and times[j + 1] - times[j] <= p["max_gap_seconds"]:
            j += 1
        # The stretch ends at the next frame's time when that frame directly follows it.
        contiguous_end = j + 1 < n and valid[j + 1] and times[j + 1] - times[j] <= p["max_gap_seconds"]
        stretch_end = times[j + 1] if contiguous_end else times[j]
        # Unwrapped angle: each step is taken as the shortest way round, so a small
        # backward wobble does not look like a whole turn.
        previous = math.atan2(sin[i], cos[i]) % TWO_PI
        total = previous
        seg_start_time, seg_start_total, turns = times[i], previous, 0
        for k in range(i + 1, j + 1):
            angle = math.atan2(sin[k], cos[k]) % TWO_PI
            delta = (angle - previous + math.pi) % TWO_PI - math.pi
            total += delta
            previous = angle
            while total >= TWO_PI * (turns + 1) - _EPS:  # crossed into the next turn at frame k
                turns += 1
                _add(reps, seg_start_time, times[k], TWO_PI * turns - seg_start_total, p)
                seg_start_time, seg_start_total = times[k], TWO_PI * turns
        _add(reps, seg_start_time, stretch_end, total - seg_start_total, p)
        i = j + 1
    return RepPredictions(recording_id, METHOD, METHOD_VERSION, echo, tuple(reps), _merge(unavailable), "ok")


def _add(reps: list[Repetition], start: float, end: float, advance: float, p: dict[str, Any]) -> None:
    """Keep the segment as a repetition when it covers enough of a turn and has a plausible length."""
    if advance >= p["min_phase_advance"] * TWO_PI - _EPS and p["min_rep_seconds"] <= end - start <= p["max_rep_seconds"]:
        reps.append(Repetition(start=start, end=end, bottom=None))
