"""Train the compact TCN to predict cycle phase from generic joint angles.

Per frame the network outputs three numbers: a logit for "inside a repetition"
and a (sin, cos) pair for the progress through that repetition (see
`cycle_decode`). It is exercise-agnostic: the input is every channel of the
configured feature set (the five body angles, optionally with joint positions),
their missingness masks and the real time step, with fixed scaling constants
from the config (nothing is fitted to data).

Loss: binary cross-entropy on the inside flag over frames that are labelled
and observed, plus squared error on (sin, cos) over frames inside a
repetition. Frames outside annotated coverage, inside unknown intervals,
padded, or with no observed feature never enter the loss.

Labellers do not agree on where a repetition starts (the top or the bottom of
the movement), so the same motion can carry targets half a turn apart. The
optional `rotation-invariant` phase loss first turns each recording's targets
by the one constant angle that best matches the prediction, so only the rate
of progress is learned and the network keeps its own consistent start point.

A trained model is an experiment artefact. Its scores describe the dataset it
was evaluated on; they are not a validated accuracy claim.
"""
from __future__ import annotations

import copy
import platform
import random
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Sequence

import numpy as np
import torch
from torch import nn

from ..contracts import Annotation, ContractError, FeatureSequence, RepPredictions, load_json, write_json
from .cycle_decode import check_params, cycle_targets, decode_cycles
from .inputs import ModelInputSpec, encode_sequence
from .tcn import CompactTCN

CONFIG_FORMAT = "gymbro.cycle-tcn-config"
RUN_FORMAT = "gymbro.cycle-tcn-run"
PHASE_LOSSES = ("fixed-origin", "rotation-invariant")
Item = tuple[FeatureSequence, Annotation]


@dataclass(frozen=True)
class CycleConfig:
    raw: dict[str, Any]
    spec: ModelInputSpec

    @property
    def name(self) -> str:
        return self.raw["name"]

    def build_model(self) -> CompactTCN:
        m = self.raw["model"]
        return CompactTCN(self.spec.in_channels, m["hiddenChannels"], m["levels"], m["kernelSize"], m["dropout"],
                          num_classes=3)


def parse_cycle_config(obj: Any, where: str = "config") -> CycleConfig:
    if not isinstance(obj, dict) or obj.get("format") != CONFIG_FORMAT or obj.get("version") != 1:
        raise ContractError(where, f"expected a {CONFIG_FORMAT} version 1 object")
    try:
        i, m, t = obj["input"], obj["model"], obj["training"]
        spec = ModelInputSpec(i["featureSet"], i["featureVersion"], tuple(i["channels"]), tuple(i["offsets"]),
                              tuple(i["scales"]), i["dtMax"])
        for key in ("hiddenChannels", "levels", "kernelSize"):
            if not isinstance(m[key], int) or m[key] < 1:
                raise ContractError(f"{where}.model.{key}", "must be a positive integer")
        if not isinstance(t["epochs"], int) or t["epochs"] < 1 or not isinstance(t["batchSize"], int) or t["batchSize"] < 1:
            raise ContractError(f"{where}.training", "epochs and batchSize must be positive integers")
        if not (t["learningRate"] > 0 and t["phaseWeight"] >= 0 and 0 <= m["dropout"] < 1):
            raise ContractError(f"{where}", "learningRate must be > 0, phaseWeight >= 0 and dropout in [0, 1)")
        if t.get("phaseLoss", PHASE_LOSSES[0]) not in PHASE_LOSSES:
            raise ContractError(f"{where}.training.phaseLoss", f"must be one of {PHASE_LOSSES}")
        check_params(obj["decoder"])
        if not isinstance(obj["name"], str) or not isinstance(obj["status"], str):
            raise ContractError(where, "name and status must be strings")
    except KeyError as exc:
        raise ContractError(where, f"missing field {exc.args[0]!r}") from None
    return CycleConfig(copy.deepcopy(obj), spec)


def load_cycle_config(path: Path | str) -> CycleConfig:
    return parse_cycle_config(load_json(path), str(path))


def set_seed(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.use_deterministic_algorithms(True)


def encode_item(fs: FeatureSequence, annotation: Annotation, spec: ModelInputSpec) -> dict[str, torch.Tensor]:
    if fs.recording_id != annotation.recording_id:
        raise ContractError("item", f"features are for {fs.recording_id!r} but the annotation is for {annotation.recording_id!r}")
    x, valid = encode_sequence(fs, spec)
    sin, cos, inside, known = cycle_targets(annotation, fs.times)
    return {"x": x, "sin": torch.tensor(sin, dtype=torch.float32), "cos": torch.tensor(cos, dtype=torch.float32),
            "inside": torch.tensor(inside, dtype=torch.float32),
            # Learn only from frames that are both labelled and observed.
            "use": torch.tensor(known, dtype=torch.bool) & valid}


def _batch(items: Sequence[dict[str, torch.Tensor]]) -> dict[str, torch.Tensor]:
    longest = max(it["x"].shape[1] for it in items)
    out = {"x": torch.zeros(len(items), items[0]["x"].shape[0], longest),
           "lengths": torch.tensor([it["x"].shape[1] for it in items], dtype=torch.long)}
    for key, dtype in (("sin", torch.float32), ("cos", torch.float32), ("inside", torch.float32), ("use", torch.bool)):
        out[key] = torch.zeros(len(items), longest, dtype=dtype)
    for b, it in enumerate(items):
        n = it["x"].shape[1]
        out["x"][b, :, :n] = it["x"]
        for key in ("sin", "cos", "inside", "use"):
            out[key][b, :n] = it[key]
    return out


def cycle_loss(output: torch.Tensor, batch: dict[str, torch.Tensor], phase_weight: float,
               phase_loss: str = "fixed-origin") -> tuple[torch.Tensor, int]:
    """output [B, 3, T]. Returns (loss, number of frames that entered it). With no
    usable frame the loss is a zero that still carries gradient history."""
    if phase_loss not in PHASE_LOSSES:
        raise ContractError("phase_loss", f"must be one of {PHASE_LOSSES}")
    use = batch["use"]
    counted = int(use.sum())
    if counted == 0:
        return output.sum() * 0.0, 0
    inside_loss = nn.functional.binary_cross_entropy_with_logits(output[:, 0][use], batch["inside"][use])
    in_rep = use & (batch["inside"] > 0.5)
    if int(in_rep.sum()) == 0:
        return inside_loss, counted
    vec = torch.tanh(output[:, 1:3])
    sin, cos = batch["sin"], batch["cos"]
    if phase_loss == "rotation-invariant":
        # Per recording, the constant turn that best aligns targets with predictions:
        # the direction of sum(prediction * conjugate(target)) as complex numbers.
        weight = in_rep.to(vec.dtype)
        real = ((vec[:, 1] * cos + vec[:, 0] * sin) * weight).sum(dim=1, keepdim=True)
        imag = ((vec[:, 0] * cos - vec[:, 1] * sin) * weight).sum(dim=1, keepdim=True)
        length = torch.sqrt(real ** 2 + imag ** 2)
        aligned = length > 1e-6
        turn_cos = torch.where(aligned, real / length.clamp_min(1e-6), torch.ones_like(real)).detach()
        turn_sin = torch.where(aligned, imag / length.clamp_min(1e-6), torch.zeros_like(imag)).detach()
        sin, cos = sin * turn_cos + cos * turn_sin, cos * turn_cos - sin * turn_sin
    phase = ((vec[:, 0][in_rep] - sin[in_rep]) ** 2 + (vec[:, 1][in_rep] - cos[in_rep]) ** 2).mean()
    return inside_loss + phase_weight * phase, counted


@dataclass
class CycleRun:
    model: CompactTCN
    config: CycleConfig
    metadata: dict[str, Any]
    checkpoint_path: Path


def train_cycle_model(config: CycleConfig, train_items: Sequence[Item], out_dir: Path | str, seed: int | None = None,
                      dev_items: Sequence[Item] = ()) -> CycleRun:
    """Train on `train_items` only. `dev_items` are used solely to log a dev loss
    per epoch; nothing is selected or stopped on them."""
    if not train_items:
        raise ContractError("training data", "no training items")
    overlap = {f.recording_id for f, _ in train_items} & {f.recording_id for f, _ in dev_items}
    if overlap:
        raise ContractError("training data", f"recordings in both train and dev: {sorted(overlap)[:5]}")
    t = config.raw["training"]
    seed = t["seed"] if seed is None else seed
    set_seed(seed)
    train = [encode_item(f, a, config.spec) for f, a in train_items]
    dev = [encode_item(f, a, config.spec) for f, a in dev_items]
    if not any(int(it["use"].sum()) for it in train):
        raise ContractError("training data", "no labelled and observed frame in the training items")
    model = config.build_model()
    optimizer = torch.optim.Adam(model.parameters(), lr=t["learningRate"])
    generator = torch.Generator().manual_seed(seed)
    history = []
    for _epoch in range(t["epochs"]):
        model.train()
        order = torch.randperm(len(train), generator=generator).tolist()
        total, frames = 0.0, 0
        for start in range(0, len(order), t["batchSize"]):
            batch = _batch([train[i] for i in order[start:start + t["batchSize"]]])
            loss, counted = cycle_loss(model(batch["x"], batch["lengths"]), batch, t["phaseWeight"],
                                       t.get("phaseLoss", PHASE_LOSSES[0]))
            if counted:
                optimizer.zero_grad()
                loss.backward()
                optimizer.step()
                total, frames = total + float(loss.detach()) * counted, frames + counted
        entry: dict[str, Any] = {"trainLoss": total / frames if frames else None}
        if dev:
            entry["devLoss"] = _mean_loss(model, dev, t["batchSize"], t["phaseWeight"],
                                           t.get("phaseLoss", PHASE_LOSSES[0]))
        history.append(entry)

    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    checkpoint = out / "checkpoint.pt"
    torch.save({"format": "gymbro.cycle-tcn-checkpoint", "version": 1, "config": config.raw,
                "stateDict": model.state_dict()}, checkpoint)
    kinds = sorted({a.provenance.kind for _, a in train_items})
    metadata = {
        "format": RUN_FORMAT, "version": 1, "config": config.raw, "seed": seed,
        "torchVersion": torch.__version__, "pythonVersion": platform.python_version(),
        "parameterCount": model.parameter_count(), "receptiveFieldFrames": model.receptive_field(),
        "trainRecordings": len(train_items), "devRecordings": len(dev_items), "trainProvenanceKinds": kinds,
        "history": history,
        "evidenceNote": ("Trained on synthetic data: mechanics only." if kinds == ["synthetic"] else
                         "Experiment artefact. Scores describe the dataset it was evaluated on and are not a validated "
                         "accuracy claim. Not for shipping: check the training data's licence and provenance."),
    }
    write_json(out / "metadata.json", metadata)
    model.eval()
    return CycleRun(model, config, metadata, checkpoint)


def _mean_loss(model: CompactTCN, items: Sequence[dict[str, torch.Tensor]], batch_size: int, phase_weight: float,
               phase_loss: str = "fixed-origin") -> float | None:
    model.eval()
    total, frames = 0.0, 0
    with torch.no_grad():
        for start in range(0, len(items), batch_size):
            batch = _batch(items[start:start + batch_size])
            loss, counted = cycle_loss(model(batch["x"], batch["lengths"]), batch, phase_weight, phase_loss)
            total, frames = total + float(loss.detach()) * counted, frames + counted
    return total / frames if frames else None


def load_cycle_checkpoint(path: Path | str) -> tuple[CompactTCN, CycleConfig]:
    try:
        payload = torch.load(path, weights_only=True)
    except Exception as exc:
        raise ContractError(str(path), f"cannot read checkpoint ({type(exc).__name__})") from exc
    if not isinstance(payload, dict) or payload.get("format") != "gymbro.cycle-tcn-checkpoint" or payload.get("version") != 1:
        raise ContractError(str(path), "not a gymbro.cycle-tcn-checkpoint version 1 file")
    config = parse_cycle_config(payload["config"], str(path))
    model = config.build_model()
    try:
        model.load_state_dict(payload["stateDict"])
    except RuntimeError as exc:
        raise ContractError(str(path), f"weights do not fit the configured model ({exc})") from None
    model.eval()
    return model, config


def predict_cycles(model: CompactTCN, config: CycleConfig, fs: FeatureSequence,
                   identity: dict[str, Any] | None = None) -> RepPredictions:
    """Repetitions for one recording. Frames with no observed feature are never
    predicted from placeholders: they are reported unavailable and break a cycle,
    unless the decoder settings carry it across a short run of them."""
    x, valid = encode_sequence(fs, config.spec)
    model.eval()
    with torch.no_grad():
        out = model(x[None])[0]
    result = decode_cycles(fs.recording_id, fs.times, torch.tanh(out[1]).tolist(), torch.tanh(out[2]).tolist(),
                           torch.sigmoid(out[0]).tolist(), valid.tolist(), config.raw["decoder"])
    params = {"status": config.raw["status"], "decoder": copy.deepcopy(config.raw["decoder"]),
              "model": {"config": config.name, "featureSet": config.spec.feature_set,
                        "featureVersion": config.spec.feature_version, **(identity or {})}}
    return RepPredictions(result.recording_id, result.method, result.method_version, params, result.repetitions,
                          result.unavailable, result.status, result.unavailable_reason)
