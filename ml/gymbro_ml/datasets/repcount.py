"""RepCount cycle labels (as packaged in the PoseRAC `RepCount_pose` bundle) ->
our annotations, manifest and split.

The bundle's CSV rows are `index, type, name, count, L1, L2, ...` where each
(L odd, L even) pair is the start and end FRAME of one repetition cycle. Frames
become seconds by dividing by the video's native frame rate, recorded by
`extract_batch` in each split's `index.json`.

What these labels are and are not:
- They mark cycle boundaries only. There is no turnaround label, so every
  repetition has `bottom: null` (unknown), and phase targets cannot be derived.
- Lifters are unidentified online videos, so participant IDs are null and the
  dataset's own train/valid/test split is recorded as `recording-only`: the
  same person may appear in more than one partition.
- Camera views are uncontrolled and recorded as "unknown".
- The footage has no stated licence. Outputs must stay in a private folder.

Class names are normalized (the CSVs contain misspellings such as `squant`).
Only classes that are gym exercises are converted; others are listed in the
report with the reason, as are videos the extractor refused.
"""
from __future__ import annotations

import csv
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from ..contracts import (
    DATASET_MANIFEST_FORMAT, FORMAT_VERSION, SPLIT_FORMAT, Annotation, ContractError, Interval, Provenance,
    Repetition, load_json, write_json,
)
from ..data.annotations import annotation_to_json, parse_annotation
from ..data.privacy import check_output_location
from ..exercises import Exercise, exercise
from ..features.pose_trace import load_pose_trace

DATASET_ID = "repcount-pose-private"
ANNOTATOR_ID = "repcount-authors"
RUBRIC = "repcount-cycle-boundaries"
_ALIASES = {"squant": "squat", "frontraise": "front_raise", "benchpressing": "bench_pressing",
            "jumpjacks": "jump_jack", "pullups": "pull_up", "pushups": "push_up"}
# Front raise is not in the product catalog; it is kept here because the dataset
# labels it and it exercises the shoulder channel.
_FRONT_RAISE = Exercise("front-raise", "Front raise", "shoulders", "shoulder", "side", "max",
                        "Dataset-only entry; not in the product catalog.")
DATASET_EXERCISES: dict[str, Exercise] = {
    "bench_pressing": exercise("bench-press"),
    "pull_up": exercise("pull-up"),
    "push_up": exercise("push-up"),
    "situp": exercise("sit-up"),
    # The dataset's squats are mostly unweighted; the knee geometry is the same.
    "squat": exercise("back-squat"),
    "front_raise": _FRONT_RAISE,
}
_SPLITS = (("train", "video_train.csv", "train"), ("dev", "valid.csv", "valid"), ("test", "test.csv", "test"))


@dataclass(frozen=True)
class CycleRow:
    video: str
    label: str
    cycles: tuple[tuple[int, int], ...]
    count: int | None = None  # the dataset's own repetition count, when it states one


def read_cycle_csv(path: Path | str) -> list[CycleRow]:
    rows: list[CycleRow] = []
    try:
        with open(path, encoding="utf-8", newline="") as handle:
            reader = csv.reader(handle)
            header = next(reader, None)
            if header is None or header[1:4] != ["type", "name", "count"]:
                raise ContractError(str(path), f"expected columns ',type,name,count,L1,...', got {header}")
            for number, row in enumerate(reader, start=2):
                if len(row) < 4 or not row[2].strip():
                    continue
                try:
                    frames = [int(float(x)) for x in row[4:] if x.strip()]
                except ValueError as exc:
                    raise ContractError(f"{path}: line {number}", f"non-numeric frame value ({exc})") from None
                if len(frames) % 2:
                    raise ContractError(f"{path}: line {number}", f"odd number of frame values ({len(frames)}); cycles need start/end pairs")
                label = row[1].strip()
                try:
                    stated = float(row[3])
                except ValueError:
                    stated = None
                # Only a whole, finite number is a count; anything else is "not stated".
                count = int(stated) if stated is not None and math.isfinite(stated) and stated == int(stated) else None
                rows.append(CycleRow(row[2].strip(), _ALIASES.get(label, label), tuple(zip(frames[0::2], frames[1::2])), count))
    except OSError as exc:
        raise ContractError(str(path), f"cannot read file ({exc.strerror})") from exc
    return rows


MAX_TRIM_FRACTION = 0.25
UNUSABLE_REASON = "source cycle label unusable (reversed or overlapping)"


def _clean(cycles: tuple[tuple[int, int], ...], fps: float,
           duration: float) -> tuple[list[Repetition], list[Interval], dict[str, int]]:
    """Cycles as repetitions in seconds, the spans whose label cannot be used,
    and counts of dropped, clamped and trimmed cycles.

    A cycle that starts slightly before the previous one ended (label jitter) is
    trimmed to start where that one ended. A cycle that cannot be used still says
    something happened there, so its span becomes an unknown interval: calling it
    "no repetition" would invent a label for training and for scoring."""
    reps: list[Repetition] = []
    unknown: list[Interval] = []
    counts = {"dropped": 0, "clamped": 0, "trimmed": 0}
    previous_end = 0.0

    def unusable(start: float, end: float) -> float:
        counts["dropped"] += 1
        start, end = max(start, previous_end, 0.0), min(end, duration)
        if end > start:
            unknown.append(Interval(start, end, UNUSABLE_REASON))
            return end
        return previous_end

    for start_frame, end_frame in sorted(cycles):
        start, end = round(start_frame / fps, 6), round(end_frame / fps, 6)
        if end <= start:  # reversed or zero-length
            previous_end = unusable(end, start)
            continue
        if start < 0 or start >= duration:
            previous_end = unusable(start, end)
            continue
        if start < previous_end:
            if previous_end - start > MAX_TRIM_FRACTION * (end - start):
                previous_end = unusable(start, end)
                continue
            start, counts["trimmed"] = previous_end, counts["trimmed"] + 1
        if end > duration:
            end, counts["clamped"] = duration, counts["clamped"] + 1
        reps.append(Repetition(start=start, end=end, bottom=None))
        previous_end = end
    return reps, unknown, counts


def build_dataset(bundle_root: Path | str, out_root: Path | str, *, provenance_kind: str, source: str,
                  consent_ref: str | None = None) -> dict[str, Any]:
    """Write annotations/, manifest.json, split.json and conversion-report.json
    under `out_root`, which must already hold traces/<train|valid|test>/ from
    `extract_batch`. Returns the report."""
    bundle, out = Path(bundle_root), Path(out_root)
    synthetic = provenance_kind == "synthetic"
    check_output_location(out, synthetic)
    provenance = Provenance(provenance_kind, source, consent_ref)  # type: ignore[arg-type]
    prov_json: dict[str, Any] = {"kind": provenance_kind, "source": source}
    if consent_ref:
        prov_json["consentRef"] = consent_ref

    recordings: list[dict[str, Any]] = []
    partitions: dict[str, list[str]] = {"train": [], "dev": [], "test": []}
    excluded: list[dict[str, str]] = []
    count_mismatches: list[dict[str, Any]] = []
    per_exercise: dict[str, dict[str, int]] = {}
    totals = {"dropped": 0, "clamped": 0, "trimmed": 0}
    seen: set[str] = set()
    for partition, csv_name, folder in _SPLITS:
        index_path = out / "traces" / folder / "index.json"
        index = {e["video"]: e for e in load_json(index_path)["videos"]}
        for row in read_cycle_csv(bundle / "annotation" / csv_name):
            def skip(reason: str) -> None:
                excluded.append({"video": row.video, "partition": partition, "label": row.label, "reason": reason})

            entry = DATASET_EXERCISES.get(row.label)
            if entry is None:
                skip(f"not a covered exercise ({row.label})")
                continue
            stem = Path(row.video).stem
            if stem in seen:
                skip("duplicate video name; first occurrence kept")
                continue
            extracted = index.get(row.video)
            if extracted is None or extracted.get("status") != "ok":
                skip("extraction: " + (extracted.get("reason", extracted.get("status", "unknown")) if extracted else "not in the extraction index"))
                continue
            fps = extracted.get("nativeFps")
            if not fps or fps <= 0:
                skip("extraction index has no native frame rate")
                continue
            trace_rel = f"traces/{folder}/{stem}.json"
            trace = load_pose_trace(out / trace_rel)
            if trace.provenance.kind != provenance_kind:
                raise ContractError(trace_rel, f"trace provenance.kind {trace.provenance.kind!r} does not match "
                                               f"provenance_kind {provenance_kind!r}; pass the kind the traces were extracted with")
            reps, unknown, counts = _clean(row.cycles, float(fps), trace.duration)
            for key, value in counts.items():
                totals[key] += value
            if not reps:
                skip("no usable cycle label")
                continue
            if row.count is not None and row.count != len(reps):
                count_mismatches.append({"video": row.video, "partition": partition, "countColumn": row.count, "kept": len(reps)})
            annotation = Annotation(
                recording_id=stem, annotator_id=ANNOTATOR_ID, rubric_version=RUBRIC, provenance=provenance,
                blind=False, model_assisted=False, coverage=Interval(0.0, trace.duration),
                repetitions=tuple(reps), unknown=tuple(unknown))
            ann_rel = f"annotations/repcount/{stem}.json"
            ann_json = annotation_to_json(annotation)
            parse_annotation(ann_json, ann_rel)
            write_json(out / ann_rel, ann_json)
            seen.add(stem)
            partitions[partition].append(stem)
            per_exercise.setdefault(entry.id, {"train": 0, "dev": 0, "test": 0})[partition] += 1
            recordings.append({
                "recordingId": stem, "participantId": None, "sessionId": None, "exercise": entry.id,
                "view": "unknown", "poseTrace": trace_rel, "annotations": [ann_rel], "provenance": prov_json})

    recordings.sort(key=lambda r: r["recordingId"])
    total = max(1, len(recordings))
    write_json(out / "manifest.json", {"format": DATASET_MANIFEST_FORMAT, "version": FORMAT_VERSION,
                                       "datasetId": DATASET_ID, "synthetic": synthetic, "recordings": recordings})
    write_json(out / "split.json", {
        "format": SPLIT_FORMAT, "version": FORMAT_VERSION, "datasetId": DATASET_ID, "groupBy": "participant",
        "seed": 0, "fractions": {k: len(v) / total for k, v in partitions.items()},
        "participantSeparation": "recording-only", "partitions": {k: sorted(v) for k, v in partitions.items()}})
    report = {
        "format": "gymbro.dataset-conversion-report", "version": 1, "datasetId": DATASET_ID,
        "included": len(recordings), "perExercise": dict(sorted(per_exercise.items())),
        "excluded": sorted(excluded, key=lambda e: (e["partition"], e["video"])),
        "droppedCycles": totals["dropped"], "clampedCycles": totals["clamped"], "trimmedCycles": totals["trimmed"],
        "countColumnMismatches": sorted(count_mismatches, key=lambda m: (m["partition"], m["video"])),
        "limits": "Cycle boundaries only (no turnaround labels); identities unknown, so the split is "
                  "recording-only; camera views uncontrolled; footage has no stated licence.",
    }
    write_json(out / "conversion-report.json", report)
    return report
