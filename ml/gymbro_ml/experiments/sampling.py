"""Sampling-rate sensitivity of features, baseline events and evaluation (R07, E4/E6).

For each recording the full trace is run once (the "source" run). Then, for
every rate and phase offset, the trace is reduced with
`features.sampling.subsample_trace`, which only selects existing
observations (nothing is interpolated or invented), features are extracted,
the configured baseline predicts repetitions, and the predictions are scored
against the same reference annotations as the source run.

Why phase offsets: a 10 Hz grid over a 30 Hz source can start at 0, 1/30 or
2/30 s, and which frames survive decides where a turnaround lands. By default
every phase the source rate allows is run.

Paired differences compare each condition with the source run of the same
recording: for every reference repetition matched in both runs, the shift of
the predicted start, bottom and end (condition minus source). Lost and gained
matches are counted separately rather than folded into the shift.

The body side is chosen once per recording on the full trace ("auto") and
reused for every condition, so a sampling change cannot silently switch arms.
Arm-length normalization is recomputed from the observations each condition
keeps; that is part of what is being measured.

Methods are scored on the dev partition when a split is given. The test
partition is used only when asked for by name. Reports are deterministic:
no wall-clock time, sorted recordings, sorted JSON keys.
"""
from __future__ import annotations

import hashlib
import json
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from ..contracts import Annotation, ContractError, PoseTrace, RepPredictions, finite, write_json
from ..data.annotations import check_against_duration, load_annotation
from ..data.manifest import load_manifest, resolve_path
from ..data.privacy import check_dataset_location, check_file_provenance, check_output_location
from ..data.splits import load_split, validate_split
from ..evaluation.baselines import (
    PEAK_COUNT_METHOD,
    STATE_MACHINE_METHOD,
    load_baseline_config,
    peak_count_baseline,
    state_machine_baseline,
)
from ..evaluation.metrics import BOUNDARIES, timing_summary
from ..evaluation.report import build_evaluation_report
from ..features.extract import extract_features
from ..features.pose_trace import load_pose_trace
from ..features.sampling import subsample_trace

SAMPLING_SENSITIVITY_FORMAT = "gymbro.sampling-sensitivity"
ML_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_BASELINE_CONFIG = ML_ROOT / "configs" / "baselines" / "state-machine-v1.json"
_BASELINES = {STATE_MACHINE_METHOD: state_machine_baseline, PEAK_COUNT_METHOD: peak_count_baseline}

EVIDENCE_NOTE_SYNTHETIC = (
    "Synthetic traces have idealized timing: every observation sits exactly on its nominal frame time and "
    "subsampling only drops observations. This shows how the method's events and scores respond to a lower "
    "sampling rate and phase (the mechanics of the sensitivity), not real decoder, seek or frame-timing "
    "accuracy, real-lifter accuracy or any feasibility gate."
)
EVIDENCE_NOTE_REAL = (
    "Subsampling selects existing observations, so this measures sensitivity to dropping observations from "
    "the recorded trace. It does not reproduce a phone's real capture or decode timing, and results are only "
    "as valid as the reference annotations, split and stated tolerance."
)


def _positive_rate(value: Any, where: str) -> float:
    if not finite(value) or value <= 0:
        raise ValueError(f"{where} must be a positive finite number of hertz, got {value!r}")
    return value


def _check_rates(rates: Sequence[Any]) -> list[float]:
    checked = [_positive_rate(r, "rate") for r in rates]
    if not checked:
        raise ValueError("rates must list at least one sampling rate")
    if len(set(checked)) != len(checked):
        raise ValueError(f"rates must not repeat, got {list(rates)!r}")
    return checked


def _offsets(rates: list[float], offsets_per_rate: Mapping[Any, Sequence[Any]] | None,
             traces: dict[str, PoseTrace]) -> dict[float, list[float]]:
    if offsets_per_rate is None:
        source_rates = {t.target_fps for t in traces.values()}
        if len(source_rates) != 1:
            raise ValueError(f"recordings have different source rates {sorted(source_rates)}; "
                             "give offsets_per_rate explicitly")
        src = source_rates.pop()
        # Every distinct phase the source frames allow: k / source for each
        # source frame that falls inside one new interval.
        return {r: [k / src for k in range(max(1, round(src / r)))] for r in rates}
    if sorted(offsets_per_rate) != sorted(rates):
        raise ValueError(f"offsets_per_rate keys {sorted(offsets_per_rate)} must equal rates {sorted(rates)}")
    out: dict[float, list[float]] = {}
    for r in rates:
        offs = list(offsets_per_rate[r])
        if not offs or not all(finite(o) for o in offs) or len(set(offs)) != len(offs):
            raise ValueError(f"offsets for {r!r} Hz must be distinct finite seconds, got {offs!r}")
        out[r] = offs
    return out


def _select_ids(manifest, manifest_ids: list[str], partition_ids, split_path, partition: str):
    if partition_ids is not None and split_path is not None:
        raise ValueError("give either partition_ids or split_path, not both")
    if partition_ids is not None:
        ids = list(partition_ids)
        unknown = sorted(set(ids) - set(manifest_ids))
        if unknown or len(set(ids)) != len(ids) or not ids:
            raise ValueError(f"partition_ids must be distinct manifest recording IDs; unknown: {unknown}")
        return sorted(ids), None, None
    if split_path is not None:
        split = load_split(split_path)
        validate_split(split, manifest)
        if partition not in split["partitions"]:
            raise ValueError(f"split has no partition {partition!r}")
        return sorted(split["partitions"][partition]), partition, split.get("seed")
    return sorted(manifest_ids), None, None


def _paired(source: RepPredictions, cond: RepPredictions, source_eval: dict, cond_eval: dict) -> dict[str, Any]:
    src = {m["referenceIndex"]: source.repetitions[m["predictedIndex"]] for m in source_eval["matches"]}
    got = {m["referenceIndex"]: cond.repetitions[m["predictedIndex"]] for m in cond_eval["matches"]}
    both = sorted(set(src) & set(got))
    shifts: dict[str, list[float]] = {b: [] for b in BOUNDARIES}
    for i in both:
        for b in BOUNDARIES:
            a, c = getattr(src[i], b), getattr(got[i], b)
            if a is not None and c is not None:
                shifts[b].append(c - a)
    return {
        "matchedInBoth": len(both),
        "lostMatches": len(set(src) - set(got)),
        "gainedMatches": len(set(got) - set(src)),
        "shifts": shifts,
    }


def _label(rate: float, offset: float) -> str:
    return f"{rate:g}hz-offset-{offset:.6f}s"


def run_sampling_sensitivity(
    manifest_path: Path | str,
    out_dir: Path | str,
    rates: Sequence[float] = (30, 15, 10),
    offsets_per_rate: Mapping[float, Sequence[float]] | None = None,
    baseline_config_path: Path | str = DEFAULT_BASELINE_CONFIG,
    tolerance_s: float = 0.25,
    anchor: str = "end",
    partition_ids: Sequence[str] | None = None,
    *,
    reference_annotator: str,
    split_path: Path | str | None = None,
    partition: str = "dev",
    repo_root: Path | None = None,
) -> dict[str, Any]:
    """Write `sampling-sensitivity.json` and per-condition evaluation reports
    into `out_dir` and return the summary report."""
    checked_rates = _check_rates(rates)
    manifest = load_manifest(manifest_path, check_files=True)
    location = check_dataset_location(manifest, Path(manifest_path), repo_root)
    check_output_location(Path(out_dir), location["synthetic"], repo_root)
    by_id = {r.recording_id: r for r in manifest.recordings}
    ids, used_partition, split_seed = _select_ids(manifest, list(by_id), partition_ids, split_path, partition)

    traces: dict[str, PoseTrace] = {}
    references: dict[str, Annotation] = {}
    for rid in ids:
        rec = by_id[rid]
        trace = load_pose_trace(resolve_path(manifest, rec.pose_trace))
        check_file_provenance(rec, trace.provenance, rec.pose_trace)
        if trace.recording_id != rid:
            raise ContractError(rec.pose_trace, f"trace recordingId {trace.recording_id!r} != manifest {rid!r}")
        traces[rid] = trace
        for rel in rec.annotations:
            ann = load_annotation(resolve_path(manifest, rel))
            check_file_provenance(rec, ann.provenance, rel)
            if ann.annotator_id != reference_annotator:
                continue
            if ann.recording_id != rid:
                raise ContractError(rel, f"annotation recordingId {ann.recording_id!r} != manifest {rid!r}")
            if rid in references:
                raise ContractError(rel, f"second annotation by reference annotator {reference_annotator!r}")
            check_against_duration(ann, trace.duration, where=rel)
            references[rid] = ann
        if rid not in references:
            raise ContractError(rid, f"no annotation by reference annotator {reference_annotator!r}")
    for r in checked_rates:
        for rid, trace in traces.items():
            if r > trace.target_fps:
                raise ValueError(f"rate {r!r} Hz is above the source rate {trace.target_fps!r} Hz of {rid}; "
                                 "subsampling cannot create observations")
    offsets = _offsets(checked_rates, offsets_per_rate, traces)

    config = load_baseline_config(baseline_config_path)
    if config["method"] not in _BASELINES:
        raise ValueError(f"no baseline implementation for method {config['method']!r}")
    predict = _BASELINES[config["method"]]

    dataset_info = {
        "datasetId": manifest.dataset_id,
        "synthetic": manifest.synthetic,
        "manifestSha256": hashlib.sha256(Path(manifest_path).read_bytes()).hexdigest(),
        "referenceAnnotator": reference_annotator,
        "partition": used_partition,
        "splitSeed": split_seed,
        "recordingIds": ids,
    }
    out = Path(out_dir)

    source_features = {rid: extract_features(traces[rid]) for rid in ids}
    sides = {rid: fs.side for rid, fs in source_features.items()}
    source_preds = {rid: predict(source_features[rid], config) for rid in ids}
    source_report = build_evaluation_report(references, source_preds, tolerance_s, anchor,
                                            {**dataset_info, "condition": "source"})
    write_json(out / "evaluation" / "source.json", source_report)
    source_eval = {r["recordingId"]: r for r in source_report["perRecording"]}

    conditions = []
    for rate in checked_rates:
        for offset in offsets[rate]:
            subs = {rid: subsample_trace(traces[rid], rate, offset) for rid in ids}
            preds = {rid: predict(extract_features(subs[rid], side=sides[rid]), config) for rid in ids}
            label = _label(rate, offset)
            report = build_evaluation_report(references, preds, tolerance_s, anchor,
                                             {**dataset_info, "condition": label})
            write_json(out / "evaluation" / f"{label}.json", report)
            cond_eval = {r["recordingId"]: r for r in report["perRecording"]}
            per_recording = []
            pooled: dict[str, list[float]] = {b: [] for b in BOUNDARIES}
            totals = {"matchedInBoth": 0, "lostMatches": 0, "gainedMatches": 0}
            for rid in ids:
                pair = _paired(source_preds[rid], preds[rid], source_eval[rid], cond_eval[rid])
                for b in BOUNDARIES:
                    pooled[b].extend(pair["shifts"][b])
                for key in totals:
                    totals[key] += pair[key]
                per_recording.append({
                    "recordingId": rid,
                    "observations": len(subs[rid].frames),
                    "sourceObservations": len(traces[rid].frames),
                    "predictedCount": cond_eval[rid]["predictedCount"],
                    "predictedCountChange": cond_eval[rid]["predictedCount"] - source_eval[rid]["predictedCount"],
                    "truePositivesChange": cond_eval[rid]["truePositives"] - source_eval[rid]["truePositives"],
                    "coverageFraction": cond_eval[rid]["coverage"]["fraction"],
                    "matchedInBoth": pair["matchedInBoth"],
                    "lostMatches": pair["lostMatches"],
                    "gainedMatches": pair["gainedMatches"],
                    "pairedShift": {b: timing_summary(pair["shifts"][b]) for b in BOUNDARIES},
                })
            conditions.append({
                "label": label,
                "rateHz": rate,
                "phaseOffsetS": offset,
                "aggregate": report["aggregate"],
                "pairedShift": {b: timing_summary(pooled[b]) for b in BOUNDARIES},
                **totals,
                "perRecording": per_recording,
            })

    summary = {
        "format": SAMPLING_SENSITIVITY_FORMAT,
        "version": 1,
        "configuration": {
            "method": config["method"],
            "methodVersion": config["methodVersion"],
            "baselineConfig": config,
            "toleranceSeconds": tolerance_s,
            "anchor": anchor,
            "rates": checked_rates,
            "phaseOffsets": [{"rateHz": r, "offsetsS": offsets[r]} for r in checked_rates],
            "featureSet": "bench-side-2d v1",
            "sideSelection": "auto on the full-rate trace, then fixed for every condition",
            "selection": "nearest existing observation strictly within half the new interval; no interpolation",
            "pairedShiftDefinition": "condition prediction minus source prediction, per reference repetition "
                                     "matched in both runs",
        },
        "dataset": dataset_info,
        "source": {
            "aggregate": source_report["aggregate"],
            "sides": sides,
            "sourceRatesHz": {rid: traces[rid].target_fps for rid in ids},
        },
        "conditions": conditions,
        "evidenceNote": EVIDENCE_NOTE_SYNTHETIC if manifest.synthetic else EVIDENCE_NOTE_REAL,
    }
    write_json(out / "sampling-sensitivity.json", summary)
    # Return exactly what was written (lists, not tuples), so callers and the
    # file never disagree.
    return json.loads(json.dumps(summary, sort_keys=True, allow_nan=False))
