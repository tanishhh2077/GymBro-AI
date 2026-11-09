"""Decode per-frame phase predictions into the shared RepPredictions record.

Standard library only, so baselines and the TCN are scored by one evaluator
on the same record type. The rules are working defaults, not a validated
repetition definition.

1. Frames are split into available segments. A frame whose phase is None
   (no observed feature) or a time step longer than `max_gap_seconds` ends a
   segment. Motion is never bridged across hidden time. The hidden time is
   reported as an unavailable interval:
   - a run of None frames i..j covers [times[i], times[j+1]); at the end of
     the recording the last frame covers one more previous time step;
   - a gap between frames i-1 and i covers [times[i-1], times[i]).
2. Inside each segment, runs shorter than `min_run_frames` (isolated flicker)
   take the label of the previous (already smoothed) run; at a segment start
   they take the label of the first run that is long enough.
3. A repetition is an eccentric run immediately followed by a concentric run
   and then by an observed non-concentric frame in the same segment:
   start = first eccentric frame time, bottom = first concentric frame time,
   end = time of the first frame after the concentric run. It is kept only
   when min_rep_seconds <= end - start <= max_rep_seconds.
4. A cycle still in progress (eccentric, or eccentric then concentric) when
   its segment ends, including at the end of the recording, is not a
   repetition. Its span is reported as unavailable ("cycle incomplete"),
   because the model cannot say whether it finished. A concentric run with no
   eccentric run before it is not a repetition and is not reported.
5. Touching or overlapping unavailable intervals are merged; reasons are kept.
6. Method version 2 (`require_observed_top: true`, decoder-v2): an eccentric
   run starts a cycle only when the run directly before it, in the same
   segment, is an observed "other" (top) run of at least `min_run_frames`
   frames. An eccentric run at the start of a segment (the start of the
   recording, after unavailable frames or after a time gap) or straight after
   a concentric run has no confirmed top, so its cycle is not a repetition:
   the span from that eccentric run to the first frame after the cycle (the
   end of an immediately following concentric run), or to the segment end, is
   reported as unavailable ("cycle start not observed"). The recording start
   is treated like any other segment start, as the state-machine baseline
   does: motion already under way when observation begins has no observed
   top. Version 1 (flag absent or false) keeps the original behavior so
   earlier runs stay reproducible.
"""
from __future__ import annotations

import copy
from typing import Any, Sequence

from ..contracts import PHASE_LABELS, ContractError, Interval, Repetition, RepPredictions, check_header, finite, load_json

METHOD = "tcn-phase-decoder"
METHOD_VERSION = "1"  # without require_observed_top
METHOD_VERSION_OBSERVED_TOP = "2"
DECODER_CONFIG_FORMAT = "gymbro.tcn-decoder-config"

OTHER, ECCENTRIC, CONCENTRIC = (PHASE_LABELS.index(n) for n in ("other", "eccentric", "concentric"))

REASON_UNOBSERVED = "no observed feature"
REASON_GAP = "time gap exceeds max_gap_seconds"
REASON_INCOMPLETE = "cycle incomplete before unavailable time or end of recording"
REASON_START_UNOBSERVED = "cycle start not observed (no confirmed top before the eccentric run)"


def check_params(params: Any) -> dict[str, Any]:
    if not isinstance(params, dict):
        raise ContractError("decoder params", "expected an object")
    try:
        min_run, min_rep, max_rep, max_gap = (
            params["min_run_frames"], params["min_rep_seconds"], params["max_rep_seconds"], params["max_gap_seconds"]
        )
    except KeyError as exc:
        raise ContractError("decoder params", f"missing field {exc.args[0]!r}") from exc
    if not (isinstance(min_run, int) and not isinstance(min_run, bool) and min_run >= 1):
        raise ContractError("decoder params.min_run_frames", "expected an integer >= 1")
    if not (finite(min_rep) and min_rep >= 0 and finite(max_rep) and max_rep > min_rep):
        raise ContractError("decoder params", "need 0 <= min_rep_seconds < max_rep_seconds (finite)")
    if not (finite(max_gap) and max_gap > 0):
        raise ContractError("decoder params.max_gap_seconds", "expected a positive number of seconds")
    if not isinstance(params.get("require_observed_top", False), bool):
        raise ContractError("decoder params.require_observed_top", "expected true or false")
    return params


def method_version(params: dict[str, Any]) -> str:
    return METHOD_VERSION_OBSERVED_TOP if params.get("require_observed_top", False) else METHOD_VERSION


def load_decoder_params(path: str) -> dict[str, Any]:
    """Read a `gymbro.tcn-decoder-config` v1 file and return its validated params,
    with the config's name and status added so they are echoed in predictions."""
    obj = check_header(load_json(path), DECODER_CONFIG_FORMAT, str(path))
    params = dict(check_params(obj.get("params")))
    params["decoderConfig"] = {"name": obj.get("name"), "status": obj.get("status")}
    return params


def phases_to_repetitions(
    recording_id: str, times: Sequence[float], phases: Sequence[int | None], params: dict[str, Any]
) -> RepPredictions:
    """Decode phases (indices into PHASE_LABELS, None = unavailable) into repetitions.

    `params` is echoed unchanged in the result, so callers can add checkpoint
    and config identity next to the decoder settings.
    """
    check_params(params)
    version = method_version(params)
    require_top = params.get("require_observed_top", False)
    n = len(times)
    if n == 0 or len(phases) != n:
        raise ContractError("decoder input", f"need equal non-zero lengths; times {n}, phases {len(phases)}")
    for i, t in enumerate(times):
        if not finite(t) or (i > 0 and t <= times[i - 1]):
            raise ContractError(f"decoder input.times[{i}]", "times must be finite and strictly increasing")
    for i, p in enumerate(phases):
        if p is not None and (isinstance(p, bool) or not isinstance(p, int) or not 0 <= p < len(PHASE_LABELS)):
            raise ContractError(f"decoder input.phases[{i}]", f"expected None or 0..{len(PHASE_LABELS) - 1}, got {p!r}")

    def frame_end(i: int) -> float:
        if i + 1 < n:
            return times[i + 1]
        return times[i] + (times[i] - times[i - 1]) if i > 0 else times[i]

    unavailable: list[Interval] = []
    segments: list[list[int]] = []
    current: list[int] = []
    for i in range(n):
        if phases[i] is None:
            if current:
                segments.append(current)
                current = []
            unavailable.append(Interval(times[i], frame_end(i), REASON_UNOBSERVED))
            continue
        if current and times[i] - times[current[-1]] > params["max_gap_seconds"]:
            segments.append(current)
            current = []
            unavailable.append(Interval(times[i - 1], times[i], REASON_GAP))
        current.append(i)
    if current:
        segments.append(current)

    if not segments:
        return RepPredictions(
            recording_id, METHOD, version, copy.deepcopy(params), (), tuple(_merge(unavailable)),
            "unavailable", "no frame has an observed feature",
        )

    reps: list[Repetition] = []
    for seg in segments:
        runs = _smooth_runs(_runs([phases[i] for i in seg]), params["min_run_frames"])
        # runs: (label, first offset, length) within the segment
        k = 0
        while k < len(runs):
            label, first, _ = runs[k]
            if label != ECCENTRIC:
                k += 1
                continue
            start = times[seg[first]]
            if require_top and not (k > 0 and runs[k - 1][0] == OTHER and runs[k - 1][2] >= params["min_run_frames"]):
                after = k + 2 if k + 1 < len(runs) and runs[k + 1][0] == CONCENTRIC else k + 1
                stop = times[seg[runs[after][1]]] if after < len(runs) else frame_end(seg[-1])
                unavailable.append(Interval(start, stop, REASON_START_UNOBSERVED))
                k = after
                continue
            if k + 1 == len(runs):
                unavailable.append(Interval(start, frame_end(seg[-1]), REASON_INCOMPLETE))
                break
            if runs[k + 1][0] != CONCENTRIC:
                k += 1
                continue
            if k + 2 == len(runs):
                unavailable.append(Interval(start, frame_end(seg[-1]), REASON_INCOMPLETE))
                break
            bottom, end = times[seg[runs[k + 1][1]]], times[seg[runs[k + 2][1]]]
            if params["min_rep_seconds"] <= end - start <= params["max_rep_seconds"]:
                reps.append(Repetition(start=start, bottom=bottom, end=end))
            k += 2
    return RepPredictions(recording_id, METHOD, version, copy.deepcopy(params), tuple(reps),
                          tuple(_merge(unavailable)), "ok")


def _runs(labels: list[int]) -> list[tuple[int, int, int]]:
    runs: list[tuple[int, int, int]] = []
    for i, label in enumerate(labels):
        if runs and runs[-1][0] == label:
            runs[-1] = (label, runs[-1][1], runs[-1][2] + 1)
        else:
            runs.append((label, i, 1))
    return runs


def _smooth_runs(runs: list[tuple[int, int, int]], min_run: int) -> list[tuple[int, int, int]]:
    """Relabel runs shorter than min_run and merge equal neighbors."""
    if len(runs) <= 1:
        return runs
    labels = [r[0] for r in runs]
    for k, (_, _, length) in enumerate(runs):
        if length < min_run:
            labels[k] = labels[k - 1] if k > 0 else _first_long_label(runs, min_run, labels[k])
    merged: list[tuple[int, int, int]] = []
    for label, (_, first, length) in zip(labels, runs):
        if merged and merged[-1][0] == label:
            merged[-1] = (label, merged[-1][1], merged[-1][2] + length)
        else:
            merged.append((label, first, length))
    return merged


def _first_long_label(runs: list[tuple[int, int, int]], min_run: int, fallback: int) -> int:
    return next((label for label, _, length in runs if length >= min_run), fallback)


def _merge(intervals: list[Interval]) -> list[Interval]:
    merged: list[Interval] = []
    for iv in sorted(intervals, key=lambda v: (v.start, v.end)):
        if merged and iv.start <= merged[-1].end:
            last = merged[-1]
            reasons = last.reason.split("; ") if last.reason else []
            if iv.reason and iv.reason not in reasons:
                reasons.append(iv.reason)
            merged[-1] = Interval(last.start, max(last.end, iv.end), "; ".join(reasons) or None)
        else:
            merged.append(iv)
    return merged
