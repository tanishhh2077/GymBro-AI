"""Score the exercise-agnostic detector on a labelled dataset, per exercise.

For every recording of one partition: generic joint angles -> relative state
machine (main angle and direction from the exercise catalog) -> comparison with
the reference cycles. Reported per exercise and overall:

- count metrics used in the repetition-counting literature: normalized count
  error mean(|predicted - reference| / reference) and off-by-one accuracy
  (share of recordings with |predicted - reference| <= 1);
- our stricter event metrics: one-to-one matching of repetition END times
  within a tolerance, precision/recall/F1, and matches credited through
  unobserved input;
- how many recordings the method declared unavailable. Those count as zero
  predicted repetitions in every metric; abstaining is not success.

The dev partition is scored unless test is requested by name. Results are only
as valid as the labels, the split and the camera views; see the dataset's
conversion report.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any, Mapping, Sequence

from ..contracts import Annotation, ContractError, FeatureSequence, RepPredictions, write_json
from ..data.annotations import load_annotation
from ..data.manifest import load_manifest, resolve_path
from ..data.privacy import check_dataset_location, check_file_provenance, check_output_location
from ..data.splits import load_split, validate_split
from ..evaluation.baselines import load_baseline_config
from ..evaluation.metrics import aggregate_results, evaluate_recording
from ..evaluation.observation import unobserved_intervals
from ..evaluation.relative import DEFAULT_CONFIG_PATH, relative_state_machine
from ..exercises import EXERCISES, Exercise, primary_channel
from ..features.body_angles import extract_body_angles
from ..features.body_pose import extract_body_pose
from ..features.pose_trace import load_pose_trace

REPORT_FORMAT = "gymbro.exercise-eval"
# Both sets carry the same joint angles under the same names, so the rule-based
# detector reads its main angle from either.
EXTRACTORS = {"body-angles-2d": extract_body_angles, "body-pose-2d": extract_body_pose}
UNOBSERVED_MAX_GAP_S = 0.25


def count_metrics(pairs: Sequence[tuple[int, int]]) -> dict[str, Any]:
    """`pairs` are (predicted, reference) counts per recording. Recordings with a
    reference of 0 are left out of the normalized error (division by zero) and
    counted separately."""
    usable = [(p, r) for p, r in pairs if r > 0]
    return {
        "recordings": len(pairs),
        "normalizedCountError": sum(abs(p - r) / r for p, r in usable) / len(usable) if usable else None,
        "offByOneAccuracy": sum(1 for p, r in pairs if abs(p - r) <= 1) / len(pairs) if pairs else None,
        "exactCountAccuracy": sum(1 for p, r in pairs if p == r) / len(pairs) if pairs else None,
        "zeroReferenceRecordings": len(pairs) - len(usable),
    }


@dataclass(frozen=True)
class EvalItem:
    recording_id: str
    entry: Exercise
    features: FeatureSequence
    reference: Annotation


def load_items(
    manifest_path: Path | str, split_path: Path | str, partition: str, *, reference_annotator: str,
    extra_exercises: Mapping[str, Exercise] | None = None, repo_root: Path | None = None,
    out_dir: Path | str | None = None, feature_set: str = "body-angles-2d",
) -> tuple[Any, dict[str, Any], list[EvalItem]]:
    """Validated manifest and split plus one item per recording of `partition`
    (generic joint angles and the reference annotation), sorted by recording ID."""
    if partition not in ("dev", "test", "train"):
        raise ContractError("partition", f"must be dev, test or train, got {partition!r}")
    if feature_set not in EXTRACTORS:
        raise ContractError("feature_set", f"must be one of {sorted(EXTRACTORS)}, got {feature_set!r}")
    manifest = load_manifest(Path(manifest_path), check_files=True)
    location = check_dataset_location(manifest, Path(manifest_path), repo_root)
    if out_dir is not None:
        check_output_location(Path(out_dir), location["synthetic"], repo_root)
    split = load_split(split_path)
    validate_split(split, manifest)
    catalog = {**EXERCISES, **(extra_exercises or {})}
    wanted = set(split["partitions"][partition])
    items = []
    for rec in sorted((r for r in manifest.recordings if r.recording_id in wanted), key=lambda r: r.recording_id):
        entry = catalog.get(rec.exercise)
        if entry is None:
            raise ContractError(rec.recording_id, f"exercise {rec.exercise!r} is not in the catalog")
        trace = load_pose_trace(resolve_path(manifest, rec.pose_trace))
        check_file_provenance(rec, trace.provenance, rec.pose_trace)
        references = [load_annotation(resolve_path(manifest, rel)) for rel in rec.annotations]
        for rel, loaded in zip(rec.annotations, references):
            check_file_provenance(rec, loaded.provenance, rel)
        reference = next((a for a in references if a.annotator_id == reference_annotator), None)
        if reference is None:
            raise ContractError(rec.recording_id, f"no annotation by {reference_annotator!r}")
        items.append(EvalItem(rec.recording_id, entry, EXTRACTORS[feature_set](trace), reference))
    return manifest, split, items


def score(items: Sequence[EvalItem], predictions: Mapping[str, RepPredictions], tolerance_s: float) -> dict[str, Any]:
    """Overall, per-exercise and per-recording results for one method. Every
    method is scored here, so comparisons use identical rules."""
    per_exercise: dict[str, dict[str, Any]] = {}
    per_recording = []
    for item in items:
        prediction = predictions[item.recording_id]
        unobserved = unobserved_intervals(item.features, primary_channel(item.entry), UNOBSERVED_MAX_GAP_S)
        result = evaluate_recording(item.reference, prediction, tolerance_s, "end", unobserved)
        bucket = per_exercise.setdefault(item.entry.id, {"results": [], "pairs": [], "unavailable": 0})
        bucket["results"].append(result)
        bucket["pairs"].append((result.predicted_count, result.reference_count))
        bucket["unavailable"] += prediction.status == "unavailable"
        per_recording.append({
            "recordingId": item.recording_id, "exercise": item.entry.id, "side": item.features.side,
            "status": prediction.status, "unavailableReason": prediction.unavailable_reason,
            "referenceCount": result.reference_count, "predictedCount": result.predicted_count,
        })

    def block(results: list, pairs: list, unavailable: int) -> dict[str, Any]:
        events = aggregate_results(results)
        return {"counts": count_metrics(pairs), "unavailableRecordings": unavailable,
                "events": {k: events[k] for k in ("truePositives", "falsePositives", "falseNegatives", "rates",
                                                  "matchedThroughUnobservedTime", "coverage")}}

    everything: dict[str, Any] = {"results": [], "pairs": [], "unavailable": 0}
    for bucket in per_exercise.values():
        everything["results"] += bucket["results"]
        everything["pairs"] += bucket["pairs"]
        everything["unavailable"] += bucket["unavailable"]
    return {"overall": block(**everything) if per_recording else None,
            "perExercise": {eid: block(**bucket) for eid, bucket in sorted(per_exercise.items())},
            "perRecording": per_recording}


def evidence_note(synthetic: bool, separation: str) -> str:
    if synthetic:
        return "Synthetic data: mechanics check only, not accuracy."
    return ("Real recordings with third-party cycle labels. Thresholds are unvalidated and were not tuned on this "
            f"partition unless stated elsewhere. Participant separation is {separation!r}; camera views are "
            "uncontrolled. This is a measurement on this dataset, not a validated accuracy claim and not a "
            "feasibility gate result.")


def run_exercise_eval(
    manifest_path: Path | str, split_path: Path | str, out_dir: Path | str, *, reference_annotator: str,
    partition: str = "dev", config_path: Path | str = DEFAULT_CONFIG_PATH, tolerance_s: float = 0.5,
    extra_exercises: Mapping[str, Exercise] | None = None, repo_root: Path | None = None,
) -> dict[str, Any]:
    manifest, split, items = load_items(manifest_path, split_path, partition, reference_annotator=reference_annotator,
                                        extra_exercises=extra_exercises, repo_root=repo_root, out_dir=out_dir)
    config = load_baseline_config(config_path)
    predictions = {item.recording_id: relative_state_machine(item.features, item.entry, config) for item in items}
    report = {
        "format": REPORT_FORMAT, "version": 1,
        "dataset": {"datasetId": manifest.dataset_id, "synthetic": manifest.synthetic, "partition": partition,
                    "participantSeparation": split["participantSeparation"], "referenceAnnotator": reference_annotator},
        "configuration": {"method": config["method"], "methodVersion": config["methodVersion"], "status": config["status"],
                          "params": config["params"], "toleranceSeconds": tolerance_s, "anchor": "end",
                          "features": "body-angles-2d v1", "unobservedMaxGapSeconds": UNOBSERVED_MAX_GAP_S},
        **score(items, predictions, tolerance_s),
        "evidenceNote": evidence_note(manifest.synthetic, split["participantSeparation"]),
    }
    write_json(Path(out_dir) / f"exercise-eval-{partition}.json", report)
    return report
