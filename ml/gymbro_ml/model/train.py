"""Seeded CPU training, run metadata and checkpoints for the compact TCN.

A run writes `metadata.json` (everything needed to reproduce and audit the run,
with no wall-clock values so two identical runs give identical files) and
`checkpoint.pt` (weights plus the config, input spec and contract versions
they were trained against). Loading refuses a checkpoint whose input spec or
phase labels differ from what the caller expects, rather than producing
silently wrong predictions (R09, R17).
"""
from __future__ import annotations

import copy
import platform
import random
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Sequence

import numpy as np
import torch

from ..contracts import (
    FEATURES_FORMAT,
    FORMAT_VERSION,
    IGNORE_INDEX,
    PHASE_LABELS,
    Annotation,
    ContractError,
    FeatureSequence,
    RepPredictions,
    check_header,
    load_json,
    write_json,
)
from .decode import phases_to_repetitions
from .inputs import ModelInputSpec, collate, encode_sequence, targets_for
from .loss import class_weight_tensor, masked_cross_entropy
from .tcn import CompactTCN

CONFIG_FORMAT = "gymbro.tcn-config"
RUN_FORMAT = "gymbro.tcn-run"
CHECKPOINT_FORMAT = "gymbro.tcn-checkpoint"
CHECKPOINT_VERSION = 1
EVIDENCE_NOTE = (
    "Trained on the listed data only. On synthetic data this verifies training mechanics "
    "(encoding, loss, optimization, checkpointing); it is not accuracy evidence, not a GymBro "
    "result and not a G4 decision."
)

Item = tuple[FeatureSequence, Annotation]
# Applied to one encoded input [in_channels, T] after encode_sequence and
# before the model, identically in training and prediction (for example an
# ablation). It must return a tensor of the same shape and dtype.
InputTransform = Callable[[torch.Tensor], torch.Tensor]


@dataclass(frozen=True)
class TCNConfig:
    name: str
    status: str
    spec: ModelInputSpec
    hidden_channels: int
    levels: int
    kernel_size: int
    dropout: float
    causal: bool
    class_weights: tuple[float, ...] | None
    learning_rate: float
    epochs: int
    batch_size: int
    seed: int
    raw: dict[str, Any] = field(compare=False)

    def build_model(self) -> CompactTCN:
        return CompactTCN(
            in_channels=self.spec.in_channels, hidden_channels=self.hidden_channels, levels=self.levels,
            kernel_size=self.kernel_size, dropout=self.dropout, num_classes=len(PHASE_LABELS), causal=self.causal,
        )


def parse_config(obj: Any, where: str = "tcn config") -> TCNConfig:
    """Validate a `gymbro.tcn-config` v1 object. Unknown versions are rejected."""
    check_header(obj, CONFIG_FORMAT, where)
    try:
        model, loss, training = obj["model"], obj["loss"], obj["training"]
        if training["optimizer"] != "adam":
            raise ContractError(f"{where}.training.optimizer", "only 'adam' is supported")
        cfg = TCNConfig(
            name=_typed(obj["name"], str, f"{where}.name"),
            status=_typed(obj["status"], str, f"{where}.status"),
            spec=ModelInputSpec.from_dict(obj["input"], f"{where}.input"),
            hidden_channels=_typed(model["hiddenChannels"], int, f"{where}.model.hiddenChannels"),
            levels=_typed(model["levels"], int, f"{where}.model.levels"),
            kernel_size=_typed(model["kernelSize"], int, f"{where}.model.kernelSize"),
            dropout=float(_typed(model["dropout"], (int, float), f"{where}.model.dropout")),
            causal=_typed(model["causal"], bool, f"{where}.model.causal"),
            class_weights=None if loss["classWeights"] is None else tuple(loss["classWeights"]),
            learning_rate=float(_typed(training["learningRate"], (int, float), f"{where}.training.learningRate")),
            epochs=_typed(training["epochs"], int, f"{where}.training.epochs"),
            batch_size=_typed(training["batchSize"], int, f"{where}.training.batchSize"),
            seed=_typed(training["seed"], int, f"{where}.training.seed"),
            raw=copy.deepcopy(obj),
        )
    except KeyError as exc:
        raise ContractError(where, f"missing field {exc.args[0]!r}") from exc
    except TypeError as exc:
        raise ContractError(where, f"malformed section ({exc})") from exc
    if cfg.epochs < 1 or cfg.batch_size < 1 or not cfg.learning_rate > 0:
        raise ContractError(f"{where}.training", "epochs and batchSize must be >= 1 and learningRate > 0")
    class_weight_tensor(cfg.class_weights, len(PHASE_LABELS))
    return cfg


def load_config(path: Path | str) -> TCNConfig:
    return parse_config(load_json(path), str(path))


def _typed(value: Any, kind: Any, where: str) -> Any:
    if isinstance(value, bool) and kind is not bool:
        raise ContractError(where, f"expected {kind}, got a boolean")
    if not isinstance(value, kind):
        raise ContractError(where, f"expected {kind}, got {value!r}")
    return value


def set_seed(seed: int) -> None:
    """Seed Python, NumPy and PyTorch and require deterministic PyTorch kernels."""
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.use_deterministic_algorithms(True)


@dataclass
class RunResult:
    model: CompactTCN
    spec: ModelInputSpec
    metadata: dict[str, Any]
    metadata_path: Path
    checkpoint_path: Path
    # Wall-clock training time; deliberately not written to metadata.json.
    elapsed_seconds: float


def _check_transform_name(transform: InputTransform | None, name: str | None) -> None:
    if (transform is None) != (name is None):
        raise ContractError("input transform", "pass input_transform and input_transform_name together, or neither")
    if name is not None and (not isinstance(name, str) or not name):
        raise ContractError("input transform", "input_transform_name must be a non-empty string")


def _transformed(x: torch.Tensor, transform: InputTransform | None) -> torch.Tensor:
    if transform is None:
        return x
    y = transform(x)
    if not isinstance(y, torch.Tensor) or y.shape != x.shape or y.dtype != x.dtype:
        raise ContractError("input transform", f"must return a {x.dtype} tensor of shape {list(x.shape)}")
    return y


def _encode_items(items: Sequence[Item], spec: ModelInputSpec,
                  transform: InputTransform | None = None) -> list[tuple[torch.Tensor, torch.Tensor]]:
    return [(_transformed(encode_sequence(fs, spec)[0], transform), targets_for(ann, fs)) for fs, ann in items]


def _data_summary(items: Sequence[Item], encoded: list[tuple[torch.Tensor, torch.Tensor]]) -> dict[str, Any]:
    return {
        "recordingIds": [fs.recording_id for fs, _ in items],
        "frames": sum(int(y.numel()) for _, y in encoded),
        "countedFrames": sum(int((y != IGNORE_INDEX).sum()) for _, y in encoded),
        "provenanceKinds": sorted({ann.provenance.kind for _, ann in items}),
    }


def evaluate(model: CompactTCN, encoded: list[tuple[torch.Tensor, torch.Tensor]], class_weights: torch.Tensor | None = None,
             batch_size: int = 8) -> dict[str, Any]:
    """Loss, frame accuracy and per-class recall over non-ignored frames (eval mode).

    Values are None when no frame carries a label; nothing is reported as 0.
    """
    model.eval()
    total_loss, counted, correct = 0.0, 0, 0
    per_class_total = [0] * len(PHASE_LABELS)
    per_class_hit = [0] * len(PHASE_LABELS)
    with torch.no_grad():
        for i in range(0, len(encoded), batch_size):
            x, y, lengths = collate(encoded[i : i + batch_size])
            logits = model(x, lengths)
            loss, n = masked_cross_entropy(logits, y, class_weights)
            total_loss += loss.item() * n
            counted += n
            pred = logits.argmax(1)
            keep = y != IGNORE_INDEX
            correct += int((pred[keep] == y[keep]).sum())
            for k in range(len(PHASE_LABELS)):
                in_k = y == k
                per_class_total[k] += int(in_k.sum())
                per_class_hit[k] += int((pred[in_k] == k).sum())
    return {
        "loss": total_loss / counted if counted else None,
        "frameAccuracy": correct / counted if counted else None,
        "countedFrames": counted,
        "perClassRecall": {
            PHASE_LABELS[k]: (per_class_hit[k] / per_class_total[k] if per_class_total[k] else None)
            for k in range(len(PHASE_LABELS))
        },
    }


def train_model(config: TCNConfig, train_items: Sequence[Item], dev_items: Sequence[Item], out_dir: Path | str,
                input_transform: InputTransform | None = None, input_transform_name: str | None = None) -> RunResult:
    """Train on CPU with the config's seed and write metadata.json and checkpoint.pt.

    `input_transform` (with its caller-chosen `input_transform_name`, recorded
    in metadata and the checkpoint) is applied to every encoded input, train
    and dev, before the model sees it.
    """
    _check_transform_name(input_transform, input_transform_name)
    out = Path(out_dir)
    if not train_items:
        raise ContractError("train", "no training items")
    train_ids = {fs.recording_id for fs, _ in train_items}
    shared = sorted(train_ids & {fs.recording_id for fs, _ in dev_items})
    if shared:
        raise ContractError("train", f"recordings appear in both train and dev: {shared}")
    spec = config.spec
    train_enc = _encode_items(train_items, spec, input_transform)
    dev_enc = _encode_items(dev_items, spec, input_transform)
    weights = class_weight_tensor(config.class_weights, len(PHASE_LABELS))
    if sum(int((y != IGNORE_INDEX).sum()) for _, y in train_enc) == 0:
        raise ContractError("train", "training items carry no labeled frames")

    set_seed(config.seed)
    model = config.build_model()
    optimizer = torch.optim.Adam(model.parameters(), lr=config.learning_rate)
    order_rng = torch.Generator().manual_seed(config.seed)
    initial = evaluate(model, train_enc, weights)

    started = time.perf_counter()
    history = []
    for epoch in range(1, config.epochs + 1):
        model.train()
        order = torch.randperm(len(train_enc), generator=order_rng).tolist()
        epoch_loss, epoch_counted = 0.0, 0
        for i in range(0, len(order), config.batch_size):
            x, y, lengths = collate([train_enc[j] for j in order[i : i + config.batch_size]])
            loss, n = masked_cross_entropy(model(x, lengths), y, weights)
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
            epoch_loss += loss.item() * n
            epoch_counted += n
        dev = evaluate(model, dev_enc, weights) if dev_enc else None
        history.append({
            "epoch": epoch,
            "trainLoss": epoch_loss / epoch_counted if epoch_counted else None,
            "devLoss": dev["loss"] if dev else None,
            "devFrameAccuracy": dev["frameAccuracy"] if dev else None,
        })
    elapsed = time.perf_counter() - started
    final_train = evaluate(model, train_enc, weights)
    final_dev = evaluate(model, dev_enc, weights) if dev_enc else None

    metadata = {
        "format": RUN_FORMAT,
        "version": 1,
        "status": config.status,
        "evidenceNote": EVIDENCE_NOTE,
        "config": config.raw,
        "seed": config.seed,
        "torchVersion": torch.__version__,
        "pythonVersion": platform.python_version(),
        "device": "cpu",
        "optimizer": _optimizer_settings(optimizer),
        "featureSet": spec.feature_set,
        "featureVersion": spec.feature_version,
        "channels": list(spec.channels),
        "inputChannels": spec.in_channels,
        "inputTransform": input_transform_name,
        "phaseLabels": list(PHASE_LABELS),
        "ignoreIndex": IGNORE_INDEX,
        "parameterCount": model.parameter_count(),
        "receptiveFieldFrames": model.receptive_field(),
        "causal": model.causal,
        "data": {"train": _data_summary(train_items, train_enc), "dev": _data_summary(dev_items, dev_enc)},
        "initialTrainLoss": initial["loss"],
        "history": history,
        "finalTrain": final_train,
        "finalDev": final_dev,
        "checkpoint": "checkpoint.pt",
    }
    out.mkdir(parents=True, exist_ok=True)
    metadata_path, checkpoint_path = out / "metadata.json", out / "checkpoint.pt"
    write_json(metadata_path, metadata)
    torch.save(_checkpoint_payload(model, config, input_transform_name), checkpoint_path)
    model.eval()
    return RunResult(model, spec, metadata, metadata_path, checkpoint_path, elapsed)


def _optimizer_settings(optimizer: torch.optim.Adam) -> dict[str, Any]:
    """The values Adam actually used, including PyTorch defaults the config does not set."""
    group = optimizer.param_groups[0]
    return {
        "name": "adam",
        "learningRate": float(group["lr"]),
        "betas": [float(b) for b in group["betas"]],
        "eps": float(group["eps"]),
        "weightDecay": float(group["weight_decay"]),
        "amsgrad": bool(group["amsgrad"]),
    }


def _checkpoint_payload(model: CompactTCN, config: TCNConfig, input_transform_name: str | None) -> dict[str, Any]:
    return {
        "format": CHECKPOINT_FORMAT,
        "version": CHECKPOINT_VERSION,
        "stateDict": model.state_dict(),
        "config": config.raw,
        "inputSpec": config.spec.to_dict(),
        "inputTransform": input_transform_name,
        "contract": {
            "featuresFormat": FEATURES_FORMAT,
            "formatVersion": FORMAT_VERSION,
            "phaseLabels": list(PHASE_LABELS),
            "ignoreIndex": IGNORE_INDEX,
        },
    }


def load_checkpoint(path: Path | str, expected_spec: ModelInputSpec | None = None,
                    expected_input_transform: str | None = None) -> tuple[CompactTCN, ModelInputSpec, TCNConfig]:
    """Rebuild a model in eval mode, rejecting incompatible checkpoints with ContractError.

    `expected_spec` is the input contract the caller's features follow; when
    given, the checkpoint's feature set, version, channels and constants must
    match it exactly. `expected_input_transform` is the transform name the
    caller will apply when predicting; it must equal the name recorded at
    training (None for no transform), because a transform cannot be stored.
    """
    where = str(path)
    try:
        payload = torch.load(path, map_location="cpu", weights_only=True)
    except FileNotFoundError as exc:
        raise ContractError(where, "checkpoint file not found") from exc
    except Exception as exc:  # torch raises several unrelated types for corrupt files
        raise ContractError(where, f"cannot read checkpoint ({type(exc).__name__})") from exc
    if not isinstance(payload, dict) or payload.get("format") != CHECKPOINT_FORMAT:
        raise ContractError(where, f"not a {CHECKPOINT_FORMAT} file")
    if payload.get("version") != CHECKPOINT_VERSION:
        raise ContractError(where, f"unsupported checkpoint version {payload.get('version')!r}")
    contract = payload.get("contract") or {}
    if contract.get("phaseLabels") != list(PHASE_LABELS) or contract.get("ignoreIndex") != IGNORE_INDEX:
        raise ContractError(
            where, f"checkpoint phase labels {contract.get('phaseLabels')!r} do not match this code's {list(PHASE_LABELS)}"
        )
    if contract.get("featuresFormat") != FEATURES_FORMAT or contract.get("formatVersion") != FORMAT_VERSION:
        raise ContractError(where, "checkpoint was trained against a different features format version")
    spec = ModelInputSpec.from_dict(payload.get("inputSpec"), f"{where}.inputSpec")
    config = parse_config(payload.get("config"), f"{where}.config")
    if config.spec != spec:
        raise ContractError(where, "checkpoint input spec disagrees with its own config")
    if expected_spec is not None and spec != expected_spec:
        raise ContractError(
            where,
            f"checkpoint expects {spec.feature_set!r} v{spec.feature_version} channels {list(spec.channels)} "
            f"with its own constants; caller has {expected_spec.feature_set!r} v{expected_spec.feature_version} "
            f"channels {list(expected_spec.channels)}",
        )
    if payload.get("inputTransform") != expected_input_transform:
        raise ContractError(
            where,
            f"checkpoint was trained with input transform {payload.get('inputTransform')!r}; "
            f"caller expects {expected_input_transform!r}",
        )
    model = config.build_model()
    try:
        model.load_state_dict(payload["stateDict"], strict=True)
    except (KeyError, RuntimeError) as exc:
        raise ContractError(where, f"weights do not fit the configured model ({exc})") from exc
    model.eval()
    return model, spec, config


def predict_phases(model: CompactTCN, spec: ModelInputSpec, fs: FeatureSequence,
                   input_transform: InputTransform | None = None) -> list[int | None]:
    """Per-frame phase index into PHASE_LABELS, or None for frames with no
    observed feature (a prediction there would come only from placeholders
    and context, so it is reported as unavailable). Availability comes from
    the FeatureSequence mask, never from the transformed tensor."""
    x, valid = encode_sequence(fs, spec)
    x = _transformed(x, input_transform)
    model.eval()
    with torch.no_grad():
        pred = model(x[None])[0].argmax(0)
    return [int(p) if ok else None for p, ok in zip(pred.tolist(), valid.tolist())]


def predict_repetitions(model: CompactTCN, spec: ModelInputSpec, fs: FeatureSequence, decoder_params: dict[str, Any],
                        model_identity: dict[str, Any] | None = None, input_transform: InputTransform | None = None,
                        input_transform_name: str | None = None) -> RepPredictions:
    """predict_phases followed by the phase decoder. The echoed params gain a
    `model` entry with the input contract, the input transform name and
    caller-supplied identity (for example checkpoint path and config name) so
    predictions stay traceable."""
    _check_transform_name(input_transform, input_transform_name)
    if "model" in decoder_params:
        raise ContractError("decoder params", "the 'model' key is reserved for model identity")
    params = dict(decoder_params)
    params["model"] = {
        "featureSet": spec.feature_set,
        "featureVersion": spec.feature_version,
        "channels": list(spec.channels),
        "inputTransform": input_transform_name,
        **(model_identity or {}),
    }
    return phases_to_repetitions(fs.recording_id, fs.times, predict_phases(model, spec, fs, input_transform), params)
