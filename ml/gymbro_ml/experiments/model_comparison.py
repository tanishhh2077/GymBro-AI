"""E7 protocol shape: compare the compact TCN with both baselines on identical splits.

What one run does:

1. Reads a manifest and a participant-separated split. It refuses a split
   whose test recordings also appear in train or dev, then applies the shared
   split validation (participants/sessions in one partition only). It loads
   pose traces and annotations for train and dev recordings only; the test
   partition's files are never opened.
2. Trains the TCN once per configured seed on train only. No dev data is
   seen during training (there is no early stopping or dev-based selection).
3. Scores every method on dev only with the same evaluator: event matching
   (precision/recall/F1, count error, boundary timing, coverage) and
   frame-level phase metrics. Baselines' frame phases come from their
   predicted repetitions (`predicted_phase_labels`); the TCN reports both
   that and its raw per-frame phases.
4. Reports results per seed, mean/min/max across seeds and per participant,
   so variability across seeds and people stays visible.

Ablation `no-mask-channels` (version 1): the TCN architecture, parameter
count, input spec and seeds are unchanged; after `encode_sequence`, the C
mask channels (rows C..2C-1 of the encoded input) are set to 0.0 for every
frame, in training and in prediction. Missing values remain 0.0 placeholders
in the value channels and the dt channel is unchanged, so the model can no
longer tell a missing value from an observed value equal to the offset.
Frames with no observed feature are still reported unavailable to the
decoder (from the FeatureSequence mask, not the zeroed tensor), so only the
model's inputs differ between the two arms.

There is no useful-improvement criterion (`usefulImprovementCriterion: null`):
no run of this tool can adopt or reject the TCN. On synthetic data the numbers
check mechanics only. This is the shape of the G4 protocol, not a G4 result.

The training loop here mirrors `model.train.train_model` exactly (same seed
handling, batch order and loss) so the ablation can transform encoded inputs;
a test checks that the unablated arm reproduces `train_model`'s model.
"""
from __future__ import annotations

import copy
import hashlib
from pathlib import Path
from typing import Any, Callable, Sequence

import torch

from ..contracts import (
    PHASE_LABELS,
    Annotation,
    ContractError,
    FeatureSequence,
    RepPredictions,
    check_header,
    finite,
    load_json,
    write_json,
)
from ..data.annotations import check_against_duration, load_annotation
from ..data.manifest import DatasetManifest, load_manifest, resolve_path
from ..data.privacy import check_dataset_location
from ..data.splits import load_split, parse_split, validate_split
from ..evaluation.baselines import load_baseline_config, peak_count_baseline, state_machine_baseline
from ..evaluation.metrics import ANCHORS, aggregate_results, evaluate_recording
from ..evaluation.phase_metrics import aggregate_phase_metrics, phase_frame_metrics, predicted_phase_labels
from ..features.extract import extract_features
from ..features.pose_trace import load_pose_trace
from ..model.decode import load_decoder_params, phases_to_repetitions
from ..model.inputs import ModelInputSpec, collate, encode_sequence, targets_for
from ..model.loss import class_weight_tensor, masked_cross_entropy
from ..model.train import TCNConfig, evaluate, parse_config, set_seed

ML_ROOT = Path(__file__).resolve().parents[2]
CONFIG_ROOT = ML_ROOT / "configs"
CONFIG_FORMAT = "gymbro.model-comparison-config"
REPORT_FORMAT = "gymbro.model-comparison"
REPORT_FILE = "model-comparison.json"

BASELINE_METHODS: dict[str, Callable[[FeatureSequence, dict[str, Any]], RepPredictions]] = {
    "peak-count": peak_count_baseline,
    "state-machine": state_machine_baseline,
}
ABLATIONS: dict[str, dict[str, Any]] = {
    "no-mask-channels": {
        "version": 1,
        "description": (
            "After encode_sequence, the C mask channels (rows C..2C-1) are set to 0.0 for every frame in "
            "training and prediction. Architecture, parameter count, input spec, seeds and decoder are "
            "unchanged; value placeholders (0.0) and the dt channel are untouched; frames with no observed "
            "feature are still passed to the decoder as unavailable."
        ),
    },
}
DECISION_NOTE = (
    "No adoption decision can be made: usefulImprovementCriterion is unset (null), so the comparison has no "
    "predeclared threshold; the decision stays pending until an accepted decision sets one before the run."
)
SYNTHETIC_NOTE = (
    "Synthetic data: these numbers check that training, decoding and scoring run on identical splits. They "
    "are not accuracy, not a method ranking on real lifters and not a G4 result."
)
REAL_NOTE = (
    "Results are only as valid as the reference annotations, split and capture scope recorded here; "
    "configs are unvalidated and this run alone passes no gate."
)

Item = tuple[FeatureSequence, Annotation]
Encoded = list[tuple[torch.Tensor, torch.Tensor]]


# ---- configuration ---------------------------------------------------------

def load_comparison_config(config: Path | str | dict[str, Any]) -> dict[str, Any]:
    """Validate a `gymbro.model-comparison-config` v1 object or file."""
    where = "model-comparison config" if isinstance(config, dict) else str(config)
    obj = copy.deepcopy(config) if isinstance(config, dict) else load_json(config)
    check_header(obj, CONFIG_FORMAT, where)
    required = ("name", "status", "referenceAnnotator", "seeds", "tcnConfig", "tcnOverrides", "decoderConfig",
                "baselines", "ablations", "toleranceSeconds", "anchor", "usefulImprovementCriterion")
    missing = [k for k in required if k not in obj]
    if missing:
        raise ContractError(where, f"missing fields {missing}")
    seeds = obj["seeds"]
    if (not isinstance(seeds, list) or not seeds or len(set(seeds)) != len(seeds)
            or not all(isinstance(s, int) and not isinstance(s, bool) for s in seeds)):
        raise ContractError(f"{where}.seeds", "expected a non-empty list of distinct integers")
    if not isinstance(obj["baselines"], dict) or set(obj["baselines"]) != set(BASELINE_METHODS):
        raise ContractError(f"{where}.baselines", f"expected exactly {sorted(BASELINE_METHODS)}")
    unknown = [a for a in obj["ablations"] if a not in ABLATIONS] if isinstance(obj["ablations"], list) else ["?"]
    if unknown:
        raise ContractError(f"{where}.ablations", f"unknown ablations {unknown}; known: {sorted(ABLATIONS)}")
    if not isinstance(obj["tcnOverrides"], dict):
        raise ContractError(f"{where}.tcnOverrides", "expected an object")
    if not (finite(obj["toleranceSeconds"]) and obj["toleranceSeconds"] >= 0) or obj["anchor"] not in ANCHORS:
        raise ContractError(where, f"toleranceSeconds must be >= 0 and anchor one of {ANCHORS}")
    if obj["usefulImprovementCriterion"] is not None:
        raise ContractError(
            f"{where}.usefulImprovementCriterion",
            "v1 supports only null; a criterion must come from an accepted decision and a new config version",
        )
    return obj


def _deep_merge(base: dict[str, Any], over: dict[str, Any]) -> dict[str, Any]:
    out = copy.deepcopy(base)
    for k, v in over.items():
        out[k] = _deep_merge(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else copy.deepcopy(v)
    return out


def _config_path(rel: str) -> Path:
    return CONFIG_ROOT / rel


# ---- data ------------------------------------------------------------------

def _checked_split(split_arg: Path | str | dict[str, Any], manifest: DatasetManifest) -> dict[str, Any]:
    split = parse_split(copy.deepcopy(split_arg), "split") if isinstance(split_arg, dict) else load_split(split_arg)
    parts = split["partitions"]
    leaked = sorted(set(parts["test"]) & (set(parts["train"]) | set(parts["dev"])))
    if leaked:
        raise ContractError("split", f"refusing a split whose test recordings also appear in train/dev: {leaked}")
    validate_split(split, manifest)
    if not parts["train"] or not parts["dev"]:
        raise ContractError("split", "train and dev partitions must each contain at least one recording")
    return split


def _load_items(manifest: DatasetManifest, ids: Sequence[str], reference_annotator: str) -> dict[str, Item]:
    """Load features and the reference annotation for the given recordings only."""
    by_id = {r.recording_id: r for r in manifest.recordings}
    items: dict[str, Item] = {}
    for rid in ids:
        rec = by_id[rid]
        trace = load_pose_trace(resolve_path(manifest, rec.pose_trace))
        if trace.recording_id != rid:
            raise ContractError(rec.pose_trace, f"trace recordingId {trace.recording_id!r} != manifest {rid!r}")
        reference = None
        for rel in rec.annotations:
            ann = load_annotation(resolve_path(manifest, rel))
            if ann.recording_id != rid:
                raise ContractError(rel, f"annotation recordingId {ann.recording_id!r} != manifest {rid!r}")
            if ann.annotator_id == reference_annotator:
                if reference is not None:
                    raise ContractError(rel, f"second annotation by reference annotator {reference_annotator!r}")
                check_against_duration(ann, trace.duration, where=rel)
                reference = ann
        if reference is None:
            raise ContractError(rid, f"no annotation by reference annotator {reference_annotator!r}")
        items[rid] = (extract_features(trace), reference)
    return items


def participant_groups(manifest: DatasetManifest, ids: Sequence[str]) -> dict[str, dict[str, Any]]:
    """Group recordings by participantId. A recording with an unknown participant
    forms its own group keyed "unknown-participant:<recordingId>" with
    participantId None; no identity is invented or merged."""
    by_id = {r.recording_id: r for r in manifest.recordings}
    groups: dict[str, dict[str, Any]] = {}
    for rid in sorted(ids):
        pid = by_id[rid].participant_id
        key = pid if pid is not None else f"unknown-participant:{rid}"
        groups.setdefault(key, {"participantId": pid, "recordings": []})["recordings"].append(rid)
    return dict(sorted(groups.items()))


# ---- TCN training and prediction --------------------------------------------

def _apply_ablation(x: torch.Tensor, spec: ModelInputSpec, ablation: str | None) -> torch.Tensor:
    if ablation is None:
        return x
    if ablation == "no-mask-channels":
        c = len(spec.channels)
        x = x.clone()
        x[c : 2 * c] = 0.0
        return x
    raise ContractError("ablation", f"unknown ablation {ablation!r}")


def _encode(items: Sequence[Item], spec: ModelInputSpec, ablation: str | None) -> Encoded:
    return [(_apply_ablation(encode_sequence(fs, spec)[0], spec, ablation), targets_for(ann, fs)) for fs, ann in items]


def train_tcn(cfg: TCNConfig, train_enc: Encoded, seed: int) -> tuple[torch.nn.Module, dict[str, Any]]:
    """Same steps as model.train.train_model for `seed`, on pre-encoded inputs."""
    weights = class_weight_tensor(cfg.class_weights, len(PHASE_LABELS))
    set_seed(seed)
    model = cfg.build_model()
    optimizer = torch.optim.Adam(model.parameters(), lr=cfg.learning_rate)
    order_rng = torch.Generator().manual_seed(seed)
    initial = evaluate(model, train_enc, weights)["loss"]
    for _ in range(cfg.epochs):
        model.train()
        order = torch.randperm(len(train_enc), generator=order_rng).tolist()
        for i in range(0, len(order), cfg.batch_size):
            x, y, lengths = collate([train_enc[j] for j in order[i : i + cfg.batch_size]])
            loss, _ = masked_cross_entropy(model(x, lengths), y, weights)
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
    final = evaluate(model, train_enc, weights)["loss"]
    model.eval()
    return model, {"initialTrainLoss": initial, "finalTrainLoss": final}


def tcn_frame_phases(model: torch.nn.Module, spec: ModelInputSpec, fs: FeatureSequence, ablation: str | None) -> list[int | None]:
    x, valid = encode_sequence(fs, spec)
    x = _apply_ablation(x, spec, ablation)
    with torch.no_grad():
        pred = model(x[None])[0].argmax(0)
    return [int(p) if ok else None for p, ok in zip(pred.tolist(), valid.tolist())]


# ---- scoring -----------------------------------------------------------------

def _block(rids: Sequence[str], results: dict, phases_rep: dict, phases_frame: dict | None) -> dict[str, Any]:
    return {
        "events": aggregate_results([results[r] for r in rids]),
        "phaseFromRepetitions": aggregate_phase_metrics([phases_rep[r] for r in rids]),
        "framePhase": aggregate_phase_metrics([phases_frame[r] for r in rids]) if phases_frame else None,
    }


def scalars(block: dict[str, Any]) -> dict[str, Any]:
    ev = block["events"]
    return {
        "f1": ev["rates"]["f1"],
        "precision": ev["rates"]["precision"],
        "recall": ev["rates"]["recall"],
        "meanAbsCountError": ev["meanAbsCountError"],
        "endTimingMeanAbs": ev["timing"]["end"]["meanAbs"],
        "coverageFraction": ev["coverage"]["fraction"],
        "phaseAccuracyFromRepetitions": block["phaseFromRepetitions"]["accuracy"],
        "framePhaseAccuracy": block["framePhase"]["accuracy"] if block["framePhase"] else None,
    }


def across(values: Sequence[dict[str, Any]]) -> dict[str, Any]:
    """mean/min/max per scalar over seeds; undefined (None) values are counted, not averaged as 0."""
    out: dict[str, Any] = {}
    for key in values[0]:
        defined = [v[key] for v in values if v[key] is not None]
        out[key] = {
            "mean": sum(defined) / len(defined) if defined else None,
            "min": min(defined) if defined else None,
            "max": max(defined) if defined else None,
            "definedSeeds": len(defined),
            "undefinedSeeds": len(values) - len(defined),
        }
    return out


def _score(preds: dict[str, RepPredictions], frame: dict[str, list[int | None]] | None, items: dict[str, Item],
           dev_ids: Sequence[str], groups: dict[str, dict[str, Any]], tol: float, anchor: str) -> dict[str, Any]:
    results = {r: evaluate_recording(items[r][1], preds[r], tol, anchor) for r in dev_ids}
    rep_phases = {r: phase_frame_metrics(items[r][1], items[r][0].times, predicted_phase_labels(preds[r], items[r][0].times))
                  for r in dev_ids}
    frame_phases = {r: phase_frame_metrics(items[r][1], items[r][0].times, frame[r]) for r in dev_ids} if frame else None
    overall = _block(dev_ids, results, rep_phases, frame_phases)
    return {
        "overall": overall,
        "scalars": scalars(overall),
        "perParticipant": {
            key: scalars(_block(g["recordings"], results, rep_phases, frame_phases)) for key, g in groups.items()
        },
    }


# ---- entry point -------------------------------------------------------------

def run_model_comparison(manifest_path: Path | str, split: Path | str | dict[str, Any], out_dir: Path | str,
                         config: Path | str | dict[str, Any], repo_root: Path | None = None) -> dict[str, Any]:
    cfg = load_comparison_config(config)
    manifest = load_manifest(manifest_path, check_files=True)
    location = check_dataset_location(manifest, Path(manifest_path), repo_root)
    sp = _checked_split(split, manifest)
    train_ids, dev_ids = list(sp["partitions"]["train"]), list(sp["partitions"]["dev"])
    items = _load_items(manifest, [*train_ids, *dev_ids], cfg["referenceAnnotator"])
    groups = participant_groups(manifest, dev_ids)
    tol, anchor = cfg["toleranceSeconds"], cfg["anchor"]

    methods: dict[str, Any] = {}
    for name in sorted(BASELINE_METHODS):
        bcfg = load_baseline_config(_config_path(cfg["baselines"][name]))
        preds = {r: BASELINE_METHODS[name](items[r][0], bcfg) for r in dev_ids}
        methods[name] = {"kind": "baseline", "config": cfg["baselines"][name], "configStatus": bcfg["status"],
                         "seedDependent": False, **_score(preds, None, items, dev_ids, groups, tol, anchor)}

    tcn_raw = _deep_merge(load_json(_config_path(cfg["tcnConfig"])), cfg["tcnOverrides"])
    tcn_cfg = parse_config(tcn_raw, cfg["tcnConfig"])
    spec = tcn_cfg.spec
    decoder = load_decoder_params(str(_config_path(cfg["decoderConfig"])))
    train_items = [items[r] for r in train_ids]
    for ablation in (None, *cfg["ablations"]):
        key = "tcn" if ablation is None else f"tcn/{ablation}"
        train_enc = _encode(train_items, spec, ablation)
        per_seed: dict[str, Any] = {}
        param_count = rf = None
        for seed in cfg["seeds"]:
            model, losses = train_tcn(tcn_cfg, train_enc, seed)
            param_count, rf = model.parameter_count(), model.receptive_field()
            identity = {"config": cfg["tcnConfig"], "overrides": cfg["tcnOverrides"], "seed": seed,
                        "ablation": ablation, "trainRecordings": sorted(train_ids)}
            frame = {r: tcn_frame_phases(model, spec, items[r][0], ablation) for r in dev_ids}
            preds = {r: phases_to_repetitions(r, items[r][0].times, frame[r], {**decoder, "model": identity})
                     for r in dev_ids}
            per_seed[str(seed)] = {**losses, **_score(preds, frame, items, dev_ids, groups, tol, anchor)}
        methods[key] = {
            "kind": "tcn",
            "ablation": None if ablation is None else {"id": ablation, **ABLATIONS[ablation]},
            "tcnConfig": cfg["tcnConfig"],
            "tcnConfigStatus": tcn_cfg.status,
            "tcnOverrides": cfg["tcnOverrides"],
            "decoderConfig": cfg["decoderConfig"],
            "inputSpec": spec.to_dict(),
            "parameterCount": param_count,
            "receptiveFieldFrames": rf,
            "seedDependent": True,
            "seeds": cfg["seeds"],
            "perSeed": per_seed,
            "acrossSeeds": across([per_seed[str(s)]["scalars"] for s in cfg["seeds"]]),
            "perParticipantAcrossSeeds": {
                g: across([per_seed[str(s)]["perParticipant"][g] for s in cfg["seeds"]]) for g in groups
            },
        }

    report = {
        "format": REPORT_FORMAT,
        "version": 1,
        "status": "synthetic-mechanics-only" if manifest.synthetic else "decision-pending",
        "evidenceNote": SYNTHETIC_NOTE if manifest.synthetic else REAL_NOTE,
        "usefulImprovementCriterion": None,
        "decision": {"adoption": None, "status": "pending", "note": DECISION_NOTE},
        "config": cfg,
        "dataset": {
            "datasetId": manifest.dataset_id,
            "synthetic": manifest.synthetic,
            "manifestSha256": hashlib.sha256(Path(manifest_path).read_bytes()).hexdigest(),
            "provenanceKinds": sorted({r.provenance.kind for r in manifest.recordings}),
            "location": location,
        },
        "split": {
            "seed": sp["seed"],
            "participantSeparation": sp["participantSeparation"],
            "train": sorted(train_ids),
            "dev": sorted(dev_ids),
            "testRecordings": len(sp["partitions"]["test"]),
            "testPartitionRead": False,
        },
        "trainingUses": "train partition only; dev is used only for scoring",
        "scoredPartition": "dev",
        "toleranceSeconds": tol,
        "anchor": anchor,
        "devParticipants": groups,
        "methods": methods,
    }
    write_json(Path(out_dir) / REPORT_FILE, report)
    return report
