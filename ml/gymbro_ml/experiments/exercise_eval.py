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

from pathlib import Path
from typing import Any, Mapping, Sequence

from ..contracts import ContractError, write_json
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
from ..features.pose_trace import load_pose_trace

REPORT_FORMAT = "gymbro.exercise-eval"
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


def run_exercise_eval(
    manifest_path: Path | str, split_path: Path | str, out_dir: Path | str, *, reference_annotator: str,
    partition: str = "dev", config_path: Path | str = DEFAULT_CONFIG_PATH, tolerance_s: float = 0.5,
    extra_exercises: Mapping[str, Exercise] | None = None, repo_root: Path | None = None,
) -> dict[str, Any]:
    if partition not in ("dev", "test", "train"):
        raise ContractError("partition", f"must be dev, test or train, got {partition!r}")
    manifest = load_manifest(Path(manifest_path), check_files=True)
    location = check_dataset_location(manifest, Path(manifest_path), repo_root)
    check_output_location(Path(out_dir), location["synthetic"], repo_root)
    split = load_split(split_path)
    validate_split(split, manifest)
    config = load_baseline_config(config_path)
    catalog = {**EXERCISES, **(extra_exercises or {})}
    wanted = set(split["partitions"][partition])

    per_exercise: dict[str, dict[str, list]] = {}
    per_recording = []
    for rec in sorted((r for r in manifest.recordings if r.recording_id in wanted), key=lambda r: r.recording_id):
        entry = catalog.get(rec.exercise)
        if entry is None:
            raise ContractError(rec.recording_id, f"exercise {rec.exercise!r} is not in the catalog")
        trace = load_pose_trace(resolve_path(manifest, rec.pose_trace))
        check_file_provenance(rec, trace.provenance, rec.pose_trace)
        references = [load_annotation(resolve_path(manifest, rel)) for rel in rec.annotations]
        reference = next((a for a in references if a.annotator_id == reference_annotator), None)
        if reference is None:
            raise ContractError(rec.recording_id, f"no annotation by {reference_annotator!r}")
        features = extract_body_angles(trace)
        prediction = relative_state_machine(features, entry, config)
        unobserved = unobserved_intervals(features, primary_channel(entry), UNOBSERVED_MAX_GAP_S)
        result = evaluate_recording(reference, prediction, tolerance_s, "end", unobserved)
        bucket = per_exercise.setdefault(entry.id, {"results": [], "pairs": [], "unavailable": 0})
        bucket["results"].append(result)
        bucket["pairs"].append((result.predicted_count, result.reference_count))
        bucket["unavailable"] += prediction.status == "unavailable"
        per_recording.append({
            "recordingId": rec.recording_id, "exercise": entry.id, "side": features.side,
            "status": prediction.status, "unavailableReason": prediction.unavailable_reason,
            "referenceCount": result.reference_count, "predictedCount": result.predicted_count,
        })

    def block(results: list, pairs: list, unavailable: int) -> dict[str, Any]:
        events = aggregate_results(results)
        return {"counts": count_metrics(pairs), "unavailableRecordings": unavailable,
                "events": {k: events[k] for k in ("truePositives", "falsePositives", "falseNegatives", "rates",
                                                  "matchedThroughUnobservedTime", "coverage")}}

    everything = {"results": [], "pairs": [], "unavailable": 0}
    for bucket in per_exercise.values():
        everything["results"] += bucket["results"]
        everything["pairs"] += bucket["pairs"]
        everything["unavailable"] += bucket["unavailable"]
    synthetic = manifest.synthetic
    report = {
        "format": REPORT_FORMAT, "version": 1,
        "dataset": {"datasetId": manifest.dataset_id, "synthetic": synthetic, "partition": partition,
                    "participantSeparation": split["participantSeparation"], "referenceAnnotator": reference_annotator},
        "configuration": {"method": config["method"], "methodVersion": config["methodVersion"], "status": config["status"],
                          "params": config["params"], "toleranceSeconds": tolerance_s, "anchor": "end",
                          "features": "body-angles-2d v1", "unobservedMaxGapSeconds": UNOBSERVED_MAX_GAP_S},
        "overall": block(**everything) if per_recording else None,
        "perExercise": {eid: block(**bucket) for eid, bucket in sorted(per_exercise.items())},
        "perRecording": per_recording,
        "evidenceNote": (
            "Synthetic data: mechanics check only, not accuracy." if synthetic else
            "Real recordings with third-party cycle labels. Thresholds are unvalidated and were not tuned on this "
            "partition unless stated elsewhere. Participant separation is "
            f"{split['participantSeparation']!r}; camera views are uncontrolled. This is a measurement on this "
            "dataset, not a validated accuracy claim and not a feasibility gate result."),
    }
    write_json(Path(out_dir) / f"exercise-eval-{partition}.json", report)
    return report
