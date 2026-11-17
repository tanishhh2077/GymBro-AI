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

The optional `bridge_masked_s` drops a run of masked samples whose neighbouring
observed samples are at most that far apart, turning it into an ordinary time
gap (which `max_gap_s` tolerates). Without it one missed pose frame abandons
the repetition in progress. A bridged run is still reported as unavailable,
and the setting needs method version 2.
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
REASON_BRIDGED = "masked-observation (bridged)"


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

    bridge = p.get("bridge_masked_s", 0)
    if not isinstance(bridge, (int, float)) or isinstance(bridge, bool) or not 0 <= bridge <= p.get("max_gap_s", 0):
        raise ContractError("config.params.bridge_masked_s", "must be a number from 0 to max_gap_s")
    if bridge and config["methodVersion"] == "1":
        raise ContractError("config.methodVersion", "version 1 never bridges masked samples; use version 2 with bridge_masked_s")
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
    times, dt = seq.times, seq.dt
    bridged: list[Interval] = []
    if bridge:
        if not len(times) == len(dt) == len(values) == len(seq.values) == len(seq.mask):
            raise ContractError("features", "times, dt, values and mask must have equal lengths")
        observed_at = [k for k, v in enumerate(values) if v[0] is not None]
        drop: set[int] = set()
        for a, b in zip(observed_at, observed_at[1:]):
            if b > a + 1 and times[b] - times[a] <= bridge:
                drop.update(range(a + 1, b))
                # Carried across, but still declared: nothing was observed here.
                bridged.append(Interval(times[a], times[b], REASON_BRIDGED))
        keep = [k for k in range(len(times)) if k not in drop]
        times = tuple(times[k] for k in keep)
        values = tuple(values[k] for k in keep)
        dt = tuple(None if k == 0 else times[k] - times[k - 1] for k in range(len(times)))
    scaled = FeatureSequence(
        recording_id=seq.recording_id, feature_set="derived", feature_version=0, side=seq.side,
        side_selection=seq.side_selection, channels=(_NORMALIZED,), times=times, dt=dt, values=values,
        mask=tuple((v[0] is not None,) for v in values), normalization={"scheme": "per-recording-percentile-range"})
    inner = {"method": STATE_MACHINE_METHOD, "methodVersion": version, "status": config["status"], "note": "", "params": {
        "channel": _NORMALIZED, "bottom_is": "min",
        **{k: p[k] for k in ("top_threshold", "descend_threshold", "bottom_threshold", "ascend_threshold",
                             "max_gap_s", "min_rep_duration_s", "max_rep_duration_s")}}}
    result = state_machine_baseline(scaled, inner)
    unavailable = result.unavailable
    if bridged:
        merged: list[Interval] = []
        for interval in sorted(list(unavailable) + bridged, key=lambda u: (u.start, u.end)):
            if merged and interval.start < merged[-1].end:
                last = merged[-1]
                merged[-1] = Interval(last.start, max(last.end, interval.end), last.reason)
            else:
                merged.append(interval)
        unavailable = tuple(merged)
    return RepPredictions(seq.recording_id, METHOD, version, echo, result.repetitions, unavailable,
                          result.status, result.unavailable_reason)
