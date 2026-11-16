"""Exercise-agnostic repetition detector.

The fixed-degree thresholds of `state_machine_baseline` suit one joint in one
exercise. Here each recording's main joint angle (named by the exercise
catalog) is rescaled to its own observed range, with 1 at the start position
and 0 at the turnaround, and the same validity-aware state machine runs on
fractions of that range. One config therefore serves every exercise.

Rescaling uses the whole clip, so this is a full-clip method, like the app's
analysis of an uploaded video. A recording whose angle barely moves is
reported unavailable instead of being stretched into repetitions. Thresholds
are unvalidated placeholders.
"""
from __future__ import annotations

import copy
import math
from pathlib import Path
from typing import Any

from ..contracts import ContractError, FeatureSequence, Interval, RepPredictions
from ..exercises import Exercise, primary_channel
from .baselines import STATE_MACHINE_METHOD, _check_config_shape, state_machine_baseline

METHOD = "relative-state-machine"
DEFAULT_CONFIG_PATH = Path(__file__).resolve().parent.parent.parent / "configs" / "baselines" / "relative-state-machine-v1.json"
_NORMALIZED = "primary_normalized"


def _percentile(sorted_values: list[float], percent: float) -> float:
    """Nearest-rank percentile of an ascending list."""
    rank = max(1, math.ceil(percent / 100 * len(sorted_values)))
    return sorted_values[rank - 1]


def _unavailable(seq: FeatureSequence, params: dict[str, Any], version: str, reason: str) -> RepPredictions:
    span = (Interval(seq.times[0], seq.times[-1], reason),) if len(seq.times) > 1 else ()
    return RepPredictions(seq.recording_id, METHOD, version, params, (), span, "unavailable", reason)


def relative_state_machine(seq: FeatureSequence, entry: Exercise, config: dict[str, Any]) -> RepPredictions:
    _check_config_shape(config, "config")
    if config["method"] != METHOD:
        raise ContractError("config.method", f"expected {METHOD!r}, got {config['method']!r}")
    p = config["params"]
    for key in ("low_percentile", "high_percentile", "min_range", "min_observed_samples"):
        if not isinstance(p.get(key), (int, float)) or isinstance(p.get(key), bool):
            raise ContractError(f"config.params.{key}", "must be a number")
    if not 0 <= p["low_percentile"] < p["high_percentile"] <= 100:
        raise ContractError("config.params", "need 0 <= low_percentile < high_percentile <= 100")

    channel = primary_channel(entry)
    echo = copy.deepcopy(config)
    echo["params"].update(channel=channel, turnaround=entry.turnaround, exercise=entry.id)
    version = config["methodVersion"]
    if channel not in seq.channels:
        raise ContractError("features", f"channel {channel!r} for {entry.id} is not in {list(seq.channels)}")
    c = seq.channels.index(channel)
    observed = sorted(row[c] for row, m in zip(seq.values, seq.mask) if m[c])
    if len(observed) < p["min_observed_samples"]:
        return _unavailable(seq, echo, version, f"only {len(observed)} observed samples of {channel}")
    lo, hi = _percentile(observed, p["low_percentile"]), _percentile(observed, p["high_percentile"])
    echo["params"].update(observedLow=lo, observedHigh=hi)
    if hi - lo < p["min_range"]:
        return _unavailable(seq, echo, version,
                            f"{channel} range {hi - lo:.1f} is below min_range {p['min_range']}; no repetitive motion to count")

    # 1 at the start position, 0 at the turnaround, whichever way the angle moves.
    def scale(x: float) -> float:
        return (x - lo) / (hi - lo) if entry.turnaround == "min" else (hi - x) / (hi - lo)

    values = tuple((scale(row[c]),) if m[c] else (None,) for row, m in zip(seq.values, seq.mask))
    scaled = FeatureSequence(
        recording_id=seq.recording_id, feature_set="derived", feature_version=0, side=seq.side,
        side_selection=seq.side_selection, channels=(_NORMALIZED,), times=seq.times, dt=seq.dt, values=values,
        mask=tuple((v[0] is not None,) for v in values), normalization={"scheme": "per-recording-percentile-range"})
    inner = {"method": STATE_MACHINE_METHOD, "methodVersion": version, "status": config["status"], "note": "", "params": {
        "channel": _NORMALIZED, "bottom_is": "min",
        **{k: p[k] for k in ("top_threshold", "descend_threshold", "bottom_threshold", "ascend_threshold",
                             "max_gap_s", "min_rep_duration_s", "max_rep_duration_s")}}}
    result = state_machine_baseline(scaled, inner)
    return RepPredictions(seq.recording_id, METHOD, version, echo, result.repetitions, result.unavailable,
                          result.status, result.unavailable_reason)
