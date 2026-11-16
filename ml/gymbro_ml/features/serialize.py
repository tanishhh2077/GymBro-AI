"""Write and read `gymbro.features` version 1 files.

The file names its feature set and version, lists channel names and units in
order, and stores per-observation `times`, `dt`, `values` and `mask`. The
reader checks the channels against the registry so a consumer can never read
a file whose channels mean something else under the same name.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

from ..contracts import FEATURES_FORMAT, ContractError, FeatureSequence, check_header, check_keys, finite, load_json
from .feature_sets import FEATURE_SETS, feature_set_spec

# dt is stored rounded the same way it was computed, so only representation
# noise from another writer needs tolerating.
_DT_TOLERANCE = 1e-9


def features_to_json(seq: FeatureSequence) -> dict[str, Any]:
    spec = feature_set_spec(seq.feature_set, seq.feature_version)
    if spec is None:
        raise ContractError("features", f"unknown feature set {seq.feature_set!r} version {seq.feature_version!r}")
    obj = {
        "format": FEATURES_FORMAT, "version": 1, "recordingId": seq.recording_id,
        "featureSet": seq.feature_set, "featureVersion": seq.feature_version,
        "side": seq.side, "sideSelection": seq.side_selection,
        "channels": list(seq.channels), "units": list(spec.channel_units),
        "times": list(seq.times), "dt": list(seq.dt),
        "values": [list(row) for row in seq.values], "mask": [list(row) for row in seq.mask],
        "normalization": seq.normalization,
    }
    # Refuse to write anything the reader would refuse.
    parse_features(obj, "features")
    return obj


def _list(obj: dict[str, Any], key: str, where: str) -> list[Any]:
    value = obj.get(key)
    if not isinstance(value, list):
        raise ContractError(where, f"{key} must be a list")
    return value


def parse_features(obj: Any, where: str) -> FeatureSequence:
    check_header(obj, FEATURES_FORMAT, where)
    check_keys(obj, {"format", "version", "recordingId", "featureSet", "featureVersion", "side", "sideSelection",
                     "channels", "units", "times", "dt", "values", "mask", "normalization"}, where)
    recording_id = obj.get("recordingId")
    if not isinstance(recording_id, str) or not recording_id:
        raise ContractError(where, "recordingId must be a non-empty string")
    name, version = obj.get("featureSet"), obj.get("featureVersion")
    spec = feature_set_spec(name, version) if isinstance(name, str) and isinstance(version, int) and not isinstance(version, bool) else None
    if spec is None:
        raise ContractError(where, f"unknown feature set {name!r} version {version!r}; this tool reads {sorted(FEATURE_SETS)}")
    if obj.get("channels") != list(spec.channel_names):
        raise ContractError(where, f"channels must be {list(spec.channel_names)} for {name} v{version}, got {obj.get('channels')!r}")
    if obj.get("units") != list(spec.channel_units):
        raise ContractError(where, f"units must be {list(spec.channel_units)} for {name} v{version}, got {obj.get('units')!r}")
    if obj.get("side") not in ("left", "right"):
        raise ContractError(where, f"side must be 'left' or 'right', got {obj.get('side')!r}")
    if not isinstance(obj.get("sideSelection"), str) or not obj["sideSelection"]:
        raise ContractError(where, "sideSelection must be a non-empty string")
    if not isinstance(obj.get("normalization"), dict):
        raise ContractError(where, "normalization must be an object")

    times, dt = _list(obj, "times", where), _list(obj, "dt", where)
    values, mask = _list(obj, "values", where), _list(obj, "mask", where)
    n, width = len(times), len(spec.channels)
    for key, seq in (("dt", dt), ("values", values), ("mask", mask)):
        if len(seq) != n:
            raise ContractError(where, f"{key} has {len(seq)} entries but times has {n}")
    for i, t in enumerate(times):
        if not finite(t) or t < 0:
            raise ContractError(f"{where}: times[{i}]", f"must be a non-negative finite number, got {t!r}")
        if i and t <= times[i - 1]:
            raise ContractError(f"{where}: times[{i}]", f"times must strictly increase ({times[i - 1]} then {t})")
    for i, d in enumerate(dt):
        if i == 0:
            if d is not None:
                raise ContractError(f"{where}: dt[0]", f"must be null (no previous observation), got {d!r}")
            continue
        actual = times[i] - times[i - 1]
        if not finite(d) or abs(d - actual) > _DT_TOLERANCE:
            raise ContractError(f"{where}: dt[{i}]", f"must equal times[{i}] - times[{i - 1}] = {actual!r}, got {d!r}")
    for i, (row, mrow) in enumerate(zip(values, mask)):
        here = f"{where}: values[{i}]"
        if not isinstance(row, list) or len(row) != width:
            raise ContractError(here, f"expected a list of {width} channel values")
        if not isinstance(mrow, list) or len(mrow) != width or not all(isinstance(m, bool) for m in mrow):
            raise ContractError(f"{where}: mask[{i}]", f"expected a list of {width} booleans")
        for c, (v, m) in enumerate(zip(row, mrow)):
            channel = spec.channels[c].name
            if m and v is None:
                raise ContractError(here, f"{channel} is null but its mask is true")
            if not m and v is not None:
                raise ContractError(here, f"{channel} has value {v!r} but its mask is false")
            if m and not finite(v):
                raise ContractError(here, f"{channel} must be a finite number, got {v!r}")

    return FeatureSequence(
        recording_id=recording_id, feature_set=name, feature_version=version,
        side=obj["side"], side_selection=obj["sideSelection"], channels=spec.channel_names,
        times=tuple(times), dt=tuple(dt), values=tuple(tuple(r) for r in values),
        mask=tuple(tuple(m) for m in mask), normalization=obj["normalization"],
    )


def load_features(path: Path | str) -> FeatureSequence:
    return parse_features(load_json(path), str(path))
