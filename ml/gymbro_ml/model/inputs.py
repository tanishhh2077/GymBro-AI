"""Explicit model input contract: FeatureSequence -> tensors.

The encoding uses fixed per-channel offset/scale constants from the versioned
model config. They are deliberately not fit on data: statistics computed from
a training split would leak into evaluation and could silently differ between
training and serving (risks R05, R09). Changing a constant means a new config.

Input channels, in order, for C feature channels:

1. C scaled feature values, (value - offset) / scale, with 0.0 where the
   feature is missing. The 0.0 is only a placeholder; the mask channel below
   is what tells the model the value is absent.
2. C mask channels, 1.0 observed / 0.0 missing.
3. One dt channel: min(dt, dt_max) / dt_max, so 0 < dt <= 1 for every frame
   after the first. The first frame has no previous observation (dt[0] is
   None) and gets exactly 0.0, which no later frame can have because media
   times strictly increase. 0.0 therefore means "no previous observation".

Padded batch positions are all-zero in every channel and are excluded through
`lengths`, never through the values themselves.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Sequence

import torch

from ..contracts import IGNORE_INDEX, Annotation, ContractError, FeatureSequence, finite, phase_targets


@dataclass(frozen=True)
class ModelInputSpec:
    feature_set: str
    feature_version: int
    channels: tuple[str, ...]
    offsets: tuple[float, ...]
    scales: tuple[float, ...]
    dt_max: float

    def __post_init__(self) -> None:
        where = "input spec"
        if not self.channels:
            raise ContractError(where, "at least one channel is required")
        if len(set(self.channels)) != len(self.channels):
            raise ContractError(where, f"duplicate channel names {list(self.channels)}")
        if not (len(self.offsets) == len(self.scales) == len(self.channels)):
            raise ContractError(where, "offsets and scales need one entry per channel")
        if not all(finite(o) for o in self.offsets):
            raise ContractError(where, "offsets must be finite numbers")
        if not all(finite(s) and s > 0 for s in self.scales):
            raise ContractError(where, "scales must be finite positive numbers")
        if not (finite(self.dt_max) and self.dt_max > 0):
            raise ContractError(where, "dt_max must be a finite positive number of seconds")

    @property
    def in_channels(self) -> int:
        return 2 * len(self.channels) + 1

    def to_dict(self) -> dict[str, Any]:
        return {
            "featureSet": self.feature_set,
            "featureVersion": self.feature_version,
            "channels": [
                {"name": n, "offset": o, "scale": s} for n, o, s in zip(self.channels, self.offsets, self.scales)
            ],
            "dtMaxSeconds": self.dt_max,
        }

    @classmethod
    def from_dict(cls, obj: Any, where: str = "input") -> "ModelInputSpec":
        if not isinstance(obj, dict):
            raise ContractError(where, "expected an object")
        try:
            channels = obj["channels"]
            if not isinstance(channels, list):
                raise ContractError(f"{where}.channels", "expected a list")
            fset, fver, dt_max = obj["featureSet"], obj["featureVersion"], obj["dtMaxSeconds"]
        except KeyError as exc:
            raise ContractError(where, f"missing field {exc.args[0]!r}") from exc
        if not isinstance(fset, str) or not isinstance(fver, int) or isinstance(fver, bool):
            raise ContractError(where, "featureSet must be a string and featureVersion an integer")
        names, offsets, scales = [], [], []
        for i, ch in enumerate(channels):
            if not isinstance(ch, dict) or not isinstance(ch.get("name"), str):
                raise ContractError(f"{where}.channels[{i}]", "expected {name, offset, scale}")
            names.append(ch["name"])
            offsets.append(ch.get("offset"))
            scales.append(ch.get("scale"))
        return cls(fset, fver, tuple(names), tuple(offsets), tuple(scales), dt_max)


def check_sequence(fs: FeatureSequence, spec: ModelInputSpec) -> None:
    """Reject a FeatureSequence the spec cannot encode, naming what differs."""
    where = f"features {fs.recording_id!r}"
    if fs.feature_set != spec.feature_set or fs.feature_version != spec.feature_version:
        raise ContractError(
            where,
            f"feature set {fs.feature_set!r} v{fs.feature_version} does not match the model's "
            f"{spec.feature_set!r} v{spec.feature_version}",
        )
    if tuple(fs.channels) != spec.channels:
        raise ContractError(where, f"channels {list(fs.channels)} do not match the model's {list(spec.channels)} (names and order)")
    n = len(fs.times)
    if n == 0:
        raise ContractError(where, "sequence is empty")
    if not (len(fs.dt) == len(fs.values) == len(fs.mask) == n):
        raise ContractError(
            where, f"inconsistent lengths: times {n}, dt {len(fs.dt)}, values {len(fs.values)}, mask {len(fs.mask)}"
        )
    c = len(spec.channels)
    for t in range(n):
        if not finite(fs.times[t]) or (t > 0 and fs.times[t] <= fs.times[t - 1]):
            raise ContractError(f"{where}.times[{t}]", "times must be finite and strictly increasing")
        if len(fs.values[t]) != c or len(fs.mask[t]) != c:
            raise ContractError(f"{where} frame {t}", f"expected {c} values and {c} mask entries")
        if t == 0:
            if fs.dt[0] is not None:
                raise ContractError(f"{where}.dt[0]", "the first frame has no previous observation; expected None")
        elif not (finite(fs.dt[t]) and fs.dt[t] > 0):
            raise ContractError(f"{where}.dt[{t}]", f"expected a positive number of seconds, got {fs.dt[t]!r}")
        for ch in range(c):
            observed = fs.mask[t][ch]
            if not isinstance(observed, bool):
                raise ContractError(f"{where}.mask[{t}][{ch}]", "mask entries must be booleans")
            if observed and not finite(fs.values[t][ch]):
                raise ContractError(f"{where}.values[{t}][{ch}]", "an observed value must be a finite number")


def encode_sequence(fs: FeatureSequence, spec: ModelInputSpec) -> tuple[torch.Tensor, torch.Tensor]:
    """Return (x float32 [in_channels, T], valid bool [T]).

    `valid[t]` is True when at least one feature is observed at frame t, so a
    consumer can report frames with no pose as unavailable instead of trusting
    a prediction made from placeholders. Values at masked positions are never
    read.
    """
    check_sequence(fs, spec)
    c, n = len(spec.channels), len(fs.times)
    x = torch.zeros((spec.in_channels, n), dtype=torch.float32)
    valid = torch.zeros(n, dtype=torch.bool)
    for t in range(n):
        for ch in range(c):
            if fs.mask[t][ch]:
                x[ch, t] = (fs.values[t][ch] - spec.offsets[ch]) / spec.scales[ch]
                x[c + ch, t] = 1.0
                valid[t] = True
        if t > 0:
            x[2 * c, t] = min(fs.dt[t], spec.dt_max) / spec.dt_max
    return x, valid


def targets_for(annotation: Annotation, fs: FeatureSequence) -> torch.Tensor:
    """Per-frame phase targets (LongTensor [T]) with IGNORE_INDEX where unlabeled."""
    if annotation.recording_id != fs.recording_id:
        raise ContractError(
            "targets", f"annotation is for {annotation.recording_id!r}, features are for {fs.recording_id!r}"
        )
    return torch.tensor(phase_targets(annotation, fs.times), dtype=torch.long)


def collate(batch: Sequence[tuple[torch.Tensor, torch.Tensor]]) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
    """Pad (x [C, T_i], targets [T_i]) pairs to (x [B, C, Tmax], targets [B, Tmax], lengths [B]).

    Padded inputs are 0.0 and padded targets are IGNORE_INDEX.
    """
    if not batch:
        raise ContractError("collate", "batch is empty")
    c = batch[0][0].shape[0]
    for i, (x, y) in enumerate(batch):
        if x.dim() != 2 or x.shape[0] != c:
            raise ContractError(f"collate[{i}]", f"expected x of shape [{c}, T], got {list(x.shape)}")
        if y.dim() != 1 or y.shape[0] != x.shape[1] or x.shape[1] == 0:
            raise ContractError(f"collate[{i}]", "targets must be 1-D with the same non-zero length as x")
    lengths = torch.tensor([x.shape[1] for x, _ in batch], dtype=torch.long)
    t_max = int(lengths.max())
    xs = torch.zeros((len(batch), c, t_max), dtype=torch.float32)
    ys = torch.full((len(batch), t_max), IGNORE_INDEX, dtype=torch.long)
    for i, (x, y) in enumerate(batch):
        xs[i, :, : x.shape[1]] = x
        ys[i, : y.shape[0]] = y
    return xs, ys, lengths
