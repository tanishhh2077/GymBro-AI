"""One end-to-end offline run: dataset -> location/contract validation ->
participant-separated split -> features -> baselines (and optionally the TCN)
-> evaluation and annotation agreement -> deterministic reports.

Methods are scored on the dev partition. The test partition is scored only
when explicitly requested, so routine runs cannot be used to tune against it.
Every output says where its evidence came from: a synthetic dataset checks
that the tooling works and is never a measurement of real-lifter accuracy.
"""
from __future__ import annotations

import hashlib
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .contracts import Annotation, ContractError, FeatureSequence, write_json
from .data.annotations import check_against_duration, load_annotation
from .data.manifest import load_manifest, resolve_path
from .data.privacy import check_dataset_location, check_file_provenance, check_output_location
from .data.splits import load_split, make_split, validate_split, write_split
from .data.summary import summarize_dataset
from .evaluation.agreement import annotation_agreement
from .evaluation.observation import unobserved_intervals
from .evaluation.baselines import load_baseline_config, peak_count_baseline, state_machine_baseline
from .evaluation.report import build_evaluation_report, predictions_to_json
from .features.extract import extract_features
from .features.pose_trace import load_pose_trace
from .features.serialize import features_to_json
from .features.summary import feature_mask_summary

ML_ROOT = Path(__file__).resolve().parent.parent
BASELINES = {
    "peak-count": (peak_count_baseline, ML_ROOT / "configs" / "baselines" / "peak-count-v2.json"),
    "state-machine": (state_machine_baseline, ML_ROOT / "configs" / "baselines" / "state-machine-v1.json"),
}
# Every method's report is told where the shared elbow-angle input was
# unobserved (masked, or a gap longer than this), so a match credited through
# hidden motion is counted beside TP/FP/FN instead of passing unnoticed. One
# value for all methods keeps the comparison like for like.
UNOBSERVED_CHANNEL = "elbow_angle_deg"
UNOBSERVED_MAX_GAP_S = 0.25
TCN_CONFIG = ML_ROOT / "configs" / "tcn" / "tiny-v1.json"
TCN_DECODER = ML_ROOT / "configs" / "tcn" / "decoder-v2.json"


@dataclass(frozen=True)
class PipelineOptions:
    manifest: Path
    out_dir: Path
    reference_annotator: str
    split_seed: int = 0
    fractions: tuple[float, float, float] = (0.5, 0.25, 0.25)
    tolerance_s: float = 0.25
    anchor: str = "end"
    allow_unknown_participants: bool = False
    split_file: Path | None = None
    evaluate_test: bool = False
    train_tcn: bool = False
    repo_root: Path | None = None


# Everything run_pipeline writes. A rerun into a folder holding any of these is
# refused so reports from an earlier split or partition cannot sit beside new ones.
OUTPUT_NAMES = ("split.json", "features", "predictions", "evaluation", "tcn", "agreement.json", "summary.json")


def _require_fresh_outputs(out: Path) -> None:
    used = sorted(name for name in OUTPUT_NAMES if (out / name).exists())
    if used:
        raise ContractError(str(out), f"already contains pipeline outputs {used}; choose a new --out folder")


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _load_recordings(manifest, reference_annotator: str):
    features: dict[str, FeatureSequence] = {}
    references: dict[str, Annotation] = {}
    others: dict[str, list[Annotation]] = {}
    for rec in manifest.recordings:
        trace = load_pose_trace(resolve_path(manifest, rec.pose_trace))
        check_file_provenance(rec, trace.provenance, rec.pose_trace)
        if trace.recording_id != rec.recording_id:
            raise ContractError(rec.pose_trace, f"trace recordingId {trace.recording_id!r} != manifest {rec.recording_id!r}")
        features[rec.recording_id] = extract_features(trace)
        for rel in rec.annotations:
            ann = load_annotation(resolve_path(manifest, rel))
            check_file_provenance(rec, ann.provenance, rel)
            if ann.recording_id != rec.recording_id:
                raise ContractError(rel, f"annotation recordingId {ann.recording_id!r} != manifest {rec.recording_id!r}")
            check_against_duration(ann, trace.duration, where=rel)
            if ann.annotator_id == reference_annotator:
                if rec.recording_id in references:
                    raise ContractError(rel, f"second annotation by reference annotator {reference_annotator!r}")
                references[rec.recording_id] = ann
            else:
                others.setdefault(rec.recording_id, []).append(ann)
        if rec.recording_id not in references:
            raise ContractError(rec.recording_id, f"no annotation by reference annotator {reference_annotator!r}")
    return features, references, others


def _evaluate(name: str, preds: dict, ids: list[str], references, features, opts, dataset_info, out: Path,
              partition: str):
    for rid, p in preds.items():
        write_json(out / "predictions" / name / f"{rid}.json", predictions_to_json(p))
    unobserved = {rid: unobserved_intervals(features[rid], UNOBSERVED_CHANNEL, UNOBSERVED_MAX_GAP_S) for rid in ids}
    report = build_evaluation_report({rid: references[rid] for rid in ids}, preds, opts.tolerance_s, opts.anchor,
                                     {**dataset_info, "partition": partition}, unobserved)
    write_json(out / "evaluation" / f"{name}-{partition}.json", report)
    return report["aggregate"]


def run_pipeline(opts: PipelineOptions) -> dict[str, Any]:
    out = opts.out_dir
    _require_fresh_outputs(out)
    manifest = load_manifest(opts.manifest, check_files=True)
    location = check_dataset_location(manifest, opts.manifest, opts.repo_root)
    output_location = check_output_location(out, location["synthetic"], opts.repo_root)

    if opts.split_file is not None:
        split = load_split(opts.split_file)
    else:
        train, dev, test = opts.fractions
        split = make_split(manifest, {"train": train, "dev": dev, "test": test}, opts.split_seed,
                           allow_unknown_participants=opts.allow_unknown_participants)
    validate_split(split, manifest)
    write_split(out / "split.json", split)

    features, references, others = _load_recordings(manifest, opts.reference_annotator)
    for rid, fs in features.items():
        write_json(out / "features" / f"{rid}.json", features_to_json(fs))

    dataset_info = {
        "datasetId": manifest.dataset_id,
        "synthetic": manifest.synthetic,
        "manifestSha256": _sha256(Path(opts.manifest)),
        "participantSeparation": split["participantSeparation"],
        "splitSeed": split["seed"],
        "referenceAnnotator": opts.reference_annotator,
    }
    partitions = ["dev"] + (["test"] if opts.evaluate_test else [])
    evaluation: dict[str, Any] = {}
    for name, (fn, config_path) in BASELINES.items():
        config = load_baseline_config(config_path)
        for partition in partitions:
            ids = split["partitions"][partition]
            preds = {rid: fn(features[rid], config) for rid in ids}
            evaluation[f"{name}/{partition}"] = _evaluate(name, preds, ids, references, features, opts, dataset_info, out, partition)

    tcn_summary = None
    if opts.train_tcn:
        # Imported here so the rest of the pipeline runs without PyTorch.
        from .model.decode import load_decoder_params
        from .model.experiment import run_synthetic_experiment
        from .model.train import load_checkpoint, predict_repetitions

        train_items = [(features[r], references[r]) for r in split["partitions"]["train"]]
        dev_ids = split["partitions"]["dev"]
        dev_items = [(features[r], references[r]) for r in dev_ids]
        tcn_dir = out / "tcn"
        tcn_summary = run_synthetic_experiment(train_items, dev_items, TCN_CONFIG, tcn_dir)
        model, spec, cfg = load_checkpoint(tcn_dir / "checkpoint.pt")
        decoder = load_decoder_params(str(TCN_DECODER))
        identity = {"config": TCN_CONFIG.name, "trainRecordings": sorted(split["partitions"]["train"])}
        preds = {rid: predict_repetitions(model, spec, features[rid], decoder, identity) for rid in dev_ids}
        evaluation["tcn/dev"] = _evaluate("tcn", preds, dev_ids, references, features, opts, dataset_info, out, "dev")

    agreements = {}
    for rid in sorted(others):
        for other in others[rid]:
            agreements[f"{rid}/{other.annotator_id}"] = annotation_agreement(
                references[rid], other, opts.tolerance_s, anchor=opts.anchor)
    write_json(out / "agreement.json", {"reference": opts.reference_annotator, "recordings": agreements})

    summary = {
        "format": "gymbro.pipeline-summary",
        "version": 1,
        "dataset": dataset_info,
        "datasetLocation": location,
        "outputLocation": output_location,
        "datasetSummary": summarize_dataset(manifest),
        "split": {k: sorted(v) for k, v in split["partitions"].items()},
        "evaluatedPartitions": partitions,
        "toleranceSeconds": opts.tolerance_s,
        "unobservedInput": {"channel": UNOBSERVED_CHANNEL, "maxGapSeconds": UNOBSERVED_MAX_GAP_S},
        "anchor": opts.anchor,
        "featureCoverage": {rid: feature_mask_summary(fs) for rid, fs in sorted(features.items())},
        "evaluation": evaluation,
        "tcn": tcn_summary,
        "agreementPairs": len(agreements),
        "evidenceNote": (
            "Synthetic data: these numbers check that the tooling computes what it claims. They are not "
            "real-lifter accuracy, compare no methods on real data and pass no feasibility gate."
            if manifest.synthetic else
            "Results are only as valid as the reference annotations, split and capture scope recorded here; "
            "thresholds are unvalidated and no gate is passed by this run alone."
        ),
    }
    write_json(out / "summary.json", summary)
    return summary
