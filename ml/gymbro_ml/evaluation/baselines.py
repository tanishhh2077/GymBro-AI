"""Deterministic repetition baselines over one feature channel.

Both methods read a single channel chosen by the config (for example the
projected elbow angle or normalized wrist height) and a direction:
`bottom_is: "min"` when the bottom of the press has the smallest value.
Internally the signal is flipped for `"max"` so one code path serves both.

- `peak_count_baseline` is the raw reference. It joins observed samples
  across masked gaps without interpolating values, so it can invent, merge or
  mistime repetitions through hidden motion. It declares nothing unavailable.
  Version 1 configs time each boundary at the turnaround sample; version 2
  (`top_band_fraction`) times it where the signal enters or leaves a band
  near the top, so jitter during a pause at the top does not move it.
- `state_machine_baseline` is validity-aware. A masked sample or a time gap
  between observations longer than `max_gap_s` aborts the cycle in progress,
  and counting resumes only after a confirmed top. That lost time is reported
  as unavailable instead of being bridged.

Thresholds live in versioned JSON configs under `configs/baselines/`. They
are engineering placeholders tuned on synthetic traces, not scientific
standards; the predictions echo the whole config so a report can be replayed.
"""
from __future__ import annotations

import copy
from pathlib import Path
from typing import Any

from ..contracts import ContractError, FeatureSequence, Interval, RepPredictions, Repetition, finite, load_json

PEAK_COUNT_METHOD = "peak-count"
STATE_MACHINE_METHOD = "hysteresis-state-machine"
_CONFIG_KEYS = ("method", "methodVersion", "status", "note", "params")


def load_baseline_config(path: Path | str) -> dict[str, Any]:
    cfg = load_json(path)
    _check_config_shape(cfg, str(path))
    return cfg


def _check_config_shape(cfg: Any, where: str) -> None:
    if not isinstance(cfg, dict):
        raise ContractError(where, "baseline config must be a JSON object")
    for key in _CONFIG_KEYS:
        if key not in cfg:
            raise ContractError(where, f"baseline config is missing {key!r}")
    if not isinstance(cfg["params"], dict):
        raise ContractError(f"{where}.params", "must be an object")
    if not isinstance(cfg["methodVersion"], str) or not cfg["methodVersion"]:
        raise ContractError(f"{where}.methodVersion", "must be a non-empty string")


def _config(cfg: dict[str, Any], method: str) -> dict[str, Any]:
    _check_config_shape(cfg, "config")
    if cfg["method"] != method:
        raise ContractError("config.method", f"expected {method!r}, got {cfg['method']!r}")
    return cfg["params"]


def _number(params: dict[str, Any], key: str, *, positive: bool = False, non_negative: bool = False) -> float:
    if key not in params:
        raise ContractError(f"params.{key}", "is required")
    v = params[key]
    if not finite(v):
        raise ContractError(f"params.{key}", f"must be a finite number, got {v!r}")
    if positive and v <= 0:
        raise ContractError(f"params.{key}", f"must be > 0, got {v!r}")
    if non_negative and v < 0:
        raise ContractError(f"params.{key}", f"must be >= 0, got {v!r}")
    return float(v)


def _direction(params: dict[str, Any]) -> float:
    b = params.get("bottom_is")
    if b not in ("min", "max"):
        raise ContractError("params.bottom_is", f"must be 'min' or 'max', got {b!r}")
    return 1.0 if b == "min" else -1.0


def _channel_samples(seq: FeatureSequence, params: dict[str, Any]) -> list[tuple[float, float | None]]:
    """Validate the sequence and return (time, value or None when masked)."""
    channel = params.get("channel")
    if not isinstance(channel, str) or channel not in seq.channels:
        raise ContractError("params.channel", f"channel {channel!r} not in sequence channels {list(seq.channels)}")
    c = seq.channels.index(channel)
    n = len(seq.times)
    if len(seq.values) != n or len(seq.mask) != n or len(seq.dt) != n:
        raise ContractError("features", "times, dt, values and mask must have equal lengths")
    out: list[tuple[float, float | None]] = []
    prev = None
    for i, t in enumerate(seq.times):
        if not finite(t):
            raise ContractError(f"features.times[{i}]", f"must be finite, got {t!r}")
        if prev is not None and t <= prev:
            raise ContractError(f"features.times[{i}]", f"times must strictly increase ({prev!r} then {t!r})")
        prev = t
        row, mrow = seq.values[i], seq.mask[i]
        if len(row) != len(seq.channels) or len(mrow) != len(seq.channels):
            raise ContractError(f"features[{i}]", "row length does not match channels")
        m, v = mrow[c], row[c]
        if not isinstance(m, bool):
            raise ContractError(f"features.mask[{i}]", "mask entries must be booleans")
        if m != (v is not None):
            raise ContractError(f"features.values[{i}]", "value must be null exactly where mask is false")
        if v is not None and not finite(v):
            raise ContractError(f"features.values[{i}]", f"observed value must be finite, got {v!r}")
        out.append((float(t), None if v is None else float(v)))
    return out


def _unavailable_everything(seq_samples, cfg, recording_id, method) -> RepPredictions:
    span = () if not seq_samples else (Interval(seq_samples[0][0], seq_samples[-1][0], "no-observed-samples"),)
    return RepPredictions(
        recording_id=recording_id, method=method, method_version=cfg["methodVersion"],
        params=copy.deepcopy(cfg), repetitions=(), unavailable=span,
        status="unavailable", unavailable_reason="no-observed-samples",
    )


# ---- raw peak counter ------------------------------------------------------

def peak_count_baseline(seq: FeatureSequence, config: dict[str, Any]) -> RepPredictions:
    params = _config(config, PEAK_COUNT_METHOD)
    sign = _direction(params)
    prominence = _number(params, "min_prominence", positive=True)
    min_sep = _number(params, "min_separation_s", non_negative=True)
    # Version 2 adds top_band_fraction; without it the version 1 boundaries
    # are kept so committed v1 results stay reproducible.
    band = None
    if "top_band_fraction" in params:
        band = _number(params, "top_band_fraction", positive=True)
        if band >= 1:
            raise ContractError("params.top_band_fraction", f"must be < 1, got {band!r}")
    samples = _channel_samples(seq, params)
    obs = [(t, sign * v) for t, v in samples if v is not None]
    if not obs:
        return _unavailable_everything(samples, config, seq.recording_id, PEAK_COUNT_METHOD)

    # Zigzag turnaround detection: a candidate extremum is confirmed once the
    # signal has moved `prominence` away from it. Plateaus keep their first
    # sample. Masked samples were dropped above, so the walk joins the last
    # sample before a gap to the first one after it.
    ext: list[tuple[float, float, str]] = []  # (time, value, "top"|"bottom")
    hi = lo = obs[0]
    mode = None
    cand = obs[0]
    for t, x in obs[1:]:
        if mode is None:
            if x > hi[1]:
                hi = (t, x)
            if x < lo[1]:
                lo = (t, x)
            if hi[1] - x >= prominence:
                ext.append((hi[0], hi[1], "top"))
                mode, cand = "down", (t, x)
            elif x - lo[1] >= prominence:
                ext.append((lo[0], lo[1], "bottom"))
                mode, cand = "up", (t, x)
        elif mode == "down":
            if x < cand[1]:
                cand = (t, x)
            elif x - cand[1] >= prominence:
                ext.append((cand[0], cand[1], "bottom"))
                mode, cand = "up", (t, x)
        else:
            if x > cand[1]:
                cand = (t, x)
            elif cand[1] - x >= prominence:
                ext.append((cand[0], cand[1], "top"))
                mode, cand = "down", (t, x)
    if mode == "up":
        # The last rise is real but may not have fallen again: its highest
        # point is the final top. A trailing unconfirmed bottom is dropped.
        ext.append((cand[0], cand[1], "top"))

    # Merge bottoms closer than min_sep: keep the deeper one (earlier on a tie)
    # and drop the lower of the two tops around the removed bottom.
    while True:
        bottoms = [k for k, e in enumerate(ext) if e[2] == "bottom"]
        close = [(ext[b2][0] - ext[b1][0], b1, b2) for b1, b2 in zip(bottoms, bottoms[1:]) if ext[b2][0] - ext[b1][0] < min_sep]
        if not close:
            break
        _, b1, b2 = min(close)
        drop = b2 if ext[b2][1] >= ext[b1][1] else b1
        remove = {drop}
        if 0 < drop < len(ext) - 1:
            remove.add(drop - 1 if ext[drop - 1][1] < ext[drop + 1][1] else drop + 1)
        ext = [e for k, e in enumerate(ext) if k not in remove]

    repetitions = []
    for k, (t, x_bottom, kind) in enumerate(ext):
        if kind != "bottom":
            continue
        start, x_start = ext[k - 1][:2] if k > 0 else obs[0]
        end, x_end = ext[k + 1][:2] if k + 1 < len(ext) else obs[-1]
        # A turnaround at the very first or last observation has no observed
        # descent or ascent, so it is not reported as a repetition.
        if not start < t < end:
            continue
        if band is not None:
            # v1 used the turnaround sample, which in a jittery top pause is
            # wherever the noise peaked. v2 takes the last sample still near
            # the preceding top and the first sample back near the next top.
            # The turnaround samples themselves always qualify, so both exist.
            near_start = x_start - band * (x_start - x_bottom)
            near_end = x_end - band * (x_end - x_bottom)
            start = max(ts for ts, xs in obs if start <= ts < t and xs >= near_start)
            end = min(te for te, xe in obs if t < te <= end and xe >= near_end)
        repetitions.append(Repetition(start=start, bottom=t, end=end))
    return RepPredictions(
        recording_id=seq.recording_id, method=PEAK_COUNT_METHOD, method_version=config["methodVersion"],
        params=copy.deepcopy(config), repetitions=tuple(repetitions), unavailable=(), status="ok",
    )


# ---- validity-aware state machine ----------------------------------------

UNKNOWN, TOP, DESCENDING, BOTTOM, ASCENDING = "unknown", "top", "descending", "bottom", "ascending"


def state_machine_baseline(seq: FeatureSequence, config: dict[str, Any]) -> RepPredictions:
    """Hysteresis state machine: TOP -> DESCENDING -> BOTTOM -> ASCENDING -> top.

    Start = last sample at or past the top threshold before the descent;
    bottom = most extreme sample while in BOTTOM; end = first sample back at
    or past the top threshold. Completed cycles outside the duration limits
    are discarded.
    """
    params = _config(config, STATE_MACHINE_METHOD)
    sign = _direction(params)
    top = sign * _number(params, "top_threshold")
    descend = sign * _number(params, "descend_threshold")
    bottom_thr = sign * _number(params, "bottom_threshold")
    ascend = sign * _number(params, "ascend_threshold")
    max_gap = _number(params, "max_gap_s", positive=True)
    min_dur = _number(params, "min_rep_duration_s", non_negative=True)
    max_dur = _number(params, "max_rep_duration_s", positive=True)
    # In the flipped signal the bottom has the smallest values.
    if not (bottom_thr < ascend <= top and bottom_thr < descend < top):
        raise ContractError(
            "params", "thresholds must satisfy bottom < ascend <= top and bottom < descend < top "
            "(in the direction given by bottom_is)")
    if min_dur > max_dur:
        raise ContractError("params", "min_rep_duration_s must not exceed max_rep_duration_s")

    samples = _channel_samples(seq, params)
    if not any(v is not None for _, v in samples):
        return _unavailable_everything(samples, config, seq.recording_id, STATE_MACHINE_METHOD)

    state = UNKNOWN
    lost_since = samples[0][0]
    lost_reason = "awaiting-confirmed-top"
    unavailable: list[Interval] = []
    reps: list[Repetition] = []
    cycle_start = bottom_t = bottom_x = None
    last_obs = None

    def lose(at: float, reason: str) -> None:
        nonlocal state, lost_since, lost_reason
        if state != UNKNOWN:
            state, lost_since, lost_reason = UNKNOWN, at, reason

    for t, v in samples:
        if v is None:
            lose(last_obs if last_obs is not None else t, "masked-observation")
            continue
        x = sign * v
        if last_obs is not None and t - last_obs > max_gap:
            lose(last_obs, "observation-gap")
        last_obs = t

        if state == UNKNOWN:
            if x >= top:
                if t > lost_since:
                    unavailable.append(Interval(lost_since, t, lost_reason))
                state, cycle_start = TOP, t
            continue
        # One sample may pass several thresholds (low frame rate or a fast
        # rep), so transitions are re-evaluated until the state settles.
        while True:
            if state == TOP:
                if x >= top:
                    cycle_start = t
                if x < descend:
                    state = DESCENDING
                    continue
            elif state == DESCENDING:
                if x >= top:  # partial cycle: never reached the bottom
                    state, cycle_start = TOP, t
                elif x <= bottom_thr:
                    state, bottom_t, bottom_x = BOTTOM, t, x
                    continue
            elif state == BOTTOM:
                if x < bottom_x:
                    bottom_t, bottom_x = t, x
                if x >= ascend:
                    state = ASCENDING
                    continue
            elif state == ASCENDING:
                if x <= bottom_thr:  # bounced back down: same repetition
                    state = BOTTOM
                    continue
                if x >= top:
                    if min_dur <= t - cycle_start <= max_dur:
                        reps.append(Repetition(start=cycle_start, bottom=bottom_t, end=t))
                    state, cycle_start = TOP, t
            break

    if state == UNKNOWN and samples[-1][0] > lost_since:
        unavailable.append(Interval(lost_since, samples[-1][0], lost_reason))
    return RepPredictions(
        recording_id=seq.recording_id, method=STATE_MACHINE_METHOD, method_version=config["methodVersion"],
        params=copy.deepcopy(config), repetitions=tuple(reps), unavailable=tuple(unavailable), status="ok",
    )
