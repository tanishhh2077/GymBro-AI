"""Score the repetition detectors on files saved from the app's labeling panel.

The pilot (see `ml/PILOT_GUIDE.md`) produces, per video, one pose trace and one
or more label files, saved from one or more phones into any folder layout. This
module finds those files by their `format` field rather than their names,
pairs them by recording ID, and refuses any recording whose files do not fit
together instead of guessing. The reasons are listed in the report.

For every usable recording it then:

- picks the reference labels: never model-assisted (labels made while the
  model's overlay was visible can copy the model, so they cannot grade it),
  and, when several people labeled the video, the annotator named on the
  command line;
- runs the rule-based detector and, when a checkpoint is given, the network;
- scores both with the same per-exercise rules as `exercise_eval.score`;
- compares every other independent label file with the reference
  (`agreement.annotation_agreement`), because the detectors cannot be shown
  more accurate than the labels agree with each other.

Accuracy rates carry a 95% Wilson interval: with few recordings a perfect
score is still weak evidence, and the report says so in numbers.

Nothing here is a validated accuracy claim or a feasibility gate result.
"""
from __future__ import annotations

import csv
import io
import math
import re
import statistics
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Mapping, Sequence

from ..contracts import Annotation, ContractError, PoseTrace, RepPredictions, load_json, write_json
from ..data.annotations import parse_annotation
from ..data.privacy import check_input_location, check_output_location
from ..evaluation.agreement import annotation_agreement
from ..evaluation.baselines import load_baseline_config
from ..evaluation.metrics import evaluate_recording
from ..evaluation.relative import relative_state_machine
from ..exercises import EXERCISES, Exercise
from ..features.pose_trace import parse_pose_trace
from .exercise_eval import EXTRACTORS, EvalItem, score

REPORT_FORMAT = "gymbro.pilot-eval"
DEFAULT_RULE_CONFIG = Path(__file__).resolve().parent.parent.parent / "configs" / "baselines" / "relative-state-machine-v2.json"
# Provenance kinds the app writes (consented-private) and test data (synthetic).
ACCEPTED_KINDS = ("consented-private", "synthetic")
MAX_FILES = 5000
MAX_CSV_HEADER_BYTES = 64 * 1024
# Labels may end a little after the last pose frame (frame spacing, rounding);
# beyond this they are probably for a different video with the same ID.
DURATION_SLACK_S = 0.5
Z_95 = 1.959963984540054


def wilson_interval(successes: int, n: int, z: float = Z_95) -> list[float] | None:
    """95% Wilson score interval for a success rate; None when n is 0."""
    if n == 0:
        return None
    p = successes / n
    d = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / d
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return [max(0.0, centre - half), min(1.0, centre + half)]


def videos_for_lower_bound(rate: float, z: float = Z_95) -> int:
    """Fewest videos, all counted right, whose 95% Wilson range starts at
    `rate` or above. With n of n right the lower end is 1 / (1 + z^2 / n)."""
    return math.ceil(z * z * rate / (1 - rate) - 1e-9)


@dataclass
class _Recording:
    traces: list[tuple[Path, PoseTrace]] = field(default_factory=list)
    annotations: list[tuple[Path, Annotation]] = field(default_factory=list)
    exercises: list[tuple[str, str]] = field(default_factory=list)  # (exercise id, where it was stated)
    marks: list[Path] = field(default_factory=list)  # marks CSVs naming this recording


@dataclass(frozen=True)
class Collected:
    recordings: dict[str, _Recording]
    problems: list[dict[str, str]]  # files that could not be read at all
    ignored_files: int
    files: list[Path]  # every file found, read or not

    @property
    def synthetic(self) -> bool:
        """True only when every file proves it is synthetic: each trace and label
        file says so and nothing failed to read. Marks CSVs carry no provenance,
        so they follow their recording's files."""
        found = [x for rec in self.recordings.values() for _, x in rec.traces + rec.annotations]
        return bool(found) and not self.problems and all(x.provenance.kind == "synthetic" for x in found)


_ID_LINE = re.compile(r"^#\s*recordingId=(.*?)\s+annotatorId=")
_EXERCISE_LINE = re.compile(r"^#\s*exerciseId=(.*)$")


def _csv_header(path: Path) -> tuple[str | None, str | None]:
    """(recordingId, exerciseId) from the `#` lines the app writes at the top of
    a marks CSV. The marks themselves duplicate the label JSON and are not read."""
    with path.open("rb") as handle:
        head = handle.read(MAX_CSV_HEADER_BYTES)
    try:
        text = head.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ContractError(str(path), "not UTF-8 text") from exc
    recording = exercise = None
    for line in text.splitlines():
        if not line.startswith("#"):
            break
        if (m := _ID_LINE.match(line)) is not None:
            recording = m.group(1).strip()
        elif (m := _EXERCISE_LINE.match(line)) is not None:
            exercise = m.group(1).strip()
    return recording, exercise


def read_exercise_table(path: Path | str) -> dict[str, str]:
    """`recording_id,exercise` rows, for videos whose marks CSV names no exercise."""
    p = Path(path)
    table: dict[str, str] = {}
    try:
        text = p.read_text(encoding="utf-8-sig")
    except (OSError, UnicodeDecodeError) as exc:
        raise ContractError(str(p), f"cannot read the exercise table ({exc})") from exc
    rows = csv.reader(io.StringIO(text))
    header = next(rows, None)
    if header is None or [h.strip() for h in header] != ["recording_id", "exercise"]:
        raise ContractError(str(p), "the first row must be exactly: recording_id,exercise")
    for number, row in enumerate(rows, start=2):
        if not row or all(not cell.strip() for cell in row):
            continue
        if len(row) != 2 or not row[0].strip() or not row[1].strip():
            raise ContractError(f"{p}:{number}", "each row needs a recording ID and an exercise ID")
        rid, exercise = row[0].strip(), row[1].strip()
        if table.get(rid, exercise) != exercise:
            raise ContractError(f"{p}:{number}", f"recording {rid!r} is listed twice with different exercises")
        table[rid] = exercise
    return table


def collect(folder: Path | str, exercise_table: Mapping[str, str] | None = None) -> Collected:
    """Every pose trace, label file and marks-CSV exercise under `folder`
    (searched recursively), grouped by recording ID."""
    root = Path(folder)
    if not root.is_dir():
        raise ContractError(str(root), "input folder does not exist")
    files = sorted(p for p in root.rglob("*") if p.is_file())
    if len(files) > MAX_FILES:
        raise ContractError(str(root), f"{len(files)} files; limit is {MAX_FILES}. Point --in at the pilot folder only")
    recordings: dict[str, _Recording] = {}
    problems: list[dict[str, str]] = []
    ignored = 0
    for path in files:
        suffix = path.suffix.lower()
        try:
            if suffix == ".json":
                obj = load_json(path)
                kind = obj.get("format") if isinstance(obj, dict) else None
                if kind == "gymbro.pose-trace":
                    trace = parse_pose_trace(obj, str(path))
                    recordings.setdefault(trace.recording_id, _Recording()).traces.append((path, trace))
                elif kind == "gymbro.annotation":
                    annotation = parse_annotation(obj, str(path))
                    recordings.setdefault(annotation.recording_id, _Recording()).annotations.append((path, annotation))
                else:
                    ignored += 1
            elif suffix == ".csv":
                rid, exercise = _csv_header(path)
                if rid:
                    rec = recordings.setdefault(rid, _Recording())
                    rec.marks.append(path)
                    if exercise:
                        rec.exercises.append((exercise, path.name))
                else:
                    ignored += 1
            else:
                ignored += 1
        except ContractError as exc:
            problems.append({"file": str(path.relative_to(root)), "reason": exc.detail})
        except OSError as exc:
            problems.append({"file": str(path.relative_to(root)), "reason": f"cannot read file ({exc.strerror})"})
    for rid, exercise in sorted((exercise_table or {}).items()):
        if rid in recordings:
            recordings[rid].exercises.append((exercise, "exercise table"))
        else:
            problems.append({"file": "exercise table", "reason": f"recording {rid!r} has no pose trace or labels in the folder"})
    return Collected(recordings, problems, ignored, files)


@dataclass(frozen=True)
class Prepared:
    recording_id: str
    entry: Exercise
    trace: PoseTrace
    reference: Annotation
    others: tuple[Annotation, ...]


def prepare(recording_id: str, rec: _Recording, reference_annotator: str | None) -> Prepared:
    """One recording ready to score, or ContractError saying in plain words why not."""
    entry, trace, annotations = _check(recording_id, rec)
    reference = _choose_reference(recording_id, annotations, reference_annotator)
    others = tuple(sorted((a for a in annotations if a is not reference), key=lambda a: a.annotator_id))
    return Prepared(recording_id, entry, trace, reference, others)


def _check(recording_id: str, rec: _Recording) -> tuple[Exercise, PoseTrace, list[Annotation]]:
    """The recording's files fit together: one trace, distinct annotators, one
    catalog exercise, matching provenance, consent and length."""
    unique_traces: list[PoseTrace] = []
    for _, t in rec.traces:
        if t not in unique_traces:  # the same trace saved twice is one trace
            unique_traces.append(t)
    if not unique_traces:
        if not rec.annotations:
            raise ContractError(recording_id, "only a marks CSV; save the pose data and labels (JSON) from the app too")
        raise ContractError(recording_id, "labels but no pose trace; save the pose data from the app too")
    if len(unique_traces) > 1:
        raise ContractError(recording_id, f"{len(unique_traces)} different pose traces; keep the pose data from only one "
                                          "phone per video (each phone's pose estimate differs slightly)")
    trace = unique_traces[0]

    annotations: list[Annotation] = []
    for _, a in rec.annotations:
        if a in annotations:
            continue  # the same labels saved twice
        if any(a.annotator_id == b.annotator_id for b in annotations):
            raise ContractError(recording_id, f"annotator {a.annotator_id!r} has two different label files; keep one")
        annotations.append(a)
    if not annotations:
        raise ContractError(recording_id, "pose trace but no labels")

    stated = sorted({e for e, _ in rec.exercises})
    if not stated:
        raise ContractError(recording_id, "no exercise: pick one in the app before saving, or add it to --exercises")
    if len(stated) > 1:
        raise ContractError(recording_id, f"conflicting exercises {stated}; correct the marks CSV or the table")
    entry = EXERCISES.get(stated[0])
    if entry is None:
        raise ContractError(recording_id, f"exercise {stated[0]!r} is not in the catalog")

    kinds = {trace.provenance.kind, *(a.provenance.kind for a in annotations)}
    if len(kinds) > 1 or not kinds <= set(ACCEPTED_KINDS):
        raise ContractError(recording_id, f"provenance kinds {sorted(kinds)}; the pilot accepts files that are all "
                                          f"{' or all '.join(ACCEPTED_KINDS)}")
    consents = {trace.provenance.consent_ref, *(a.provenance.consent_ref for a in annotations)}
    if len(consents) > 1:
        raise ContractError(recording_id, "the pose trace and labels name different consent references")
    for a in annotations:
        # The app's labels always cover the whole clip, so a different length
        # means a different video saved under the same recording ID.
        if a.coverage.start > DURATION_SLACK_S or abs(a.coverage.end - trace.duration) > DURATION_SLACK_S:
            raise ContractError(recording_id, f"labels by {a.annotator_id!r} cover {a.coverage.start:.2f}-"
                                              f"{a.coverage.end:.2f} s but the pose trace lasts {trace.duration:.2f} s; "
                                              "are they for the same video?")
    return entry, trace, annotations


def _choose_reference(recording_id: str, annotations: Sequence[Annotation], reference_annotator: str | None) -> Annotation:
    """The labels that grade the detectors; never model-assisted."""
    usable = [a for a in annotations if not a.model_assisted]
    if reference_annotator is not None:
        reference = next((a for a in annotations if a.annotator_id == reference_annotator), None)
        if reference is None:
            raise ContractError(recording_id, f"no labels by the reference annotator {reference_annotator!r}")
        if reference.model_assisted:
            raise ContractError(recording_id, "the reference labels were made with the model visible, so they cannot grade it")
    elif not usable:
        raise ContractError(recording_id, "every label file was made with the model visible, so none can grade it")
    elif len(usable) > 1:
        names = sorted(a.annotator_id for a in usable)
        raise ContractError(recording_id, f"several annotators {names}; choose one with --reference-annotator")
    else:
        reference = usable[0]
    return reference


def _rates(block: dict[str, Any] | None) -> dict[str, Any] | None:
    if block is None:
        return None
    counts = block["counts"]
    n = counts["recordings"]
    within = round(counts["offByOneAccuracy"] * n) if n else 0
    exact = round(counts["exactCountAccuracy"] * n) if n else 0
    return {**block, "intervals95": {"offByOne": wilson_interval(within, n), "exactCount": wilson_interval(exact, n)},
            "offByOneRecordings": within, "exactCountRecordings": exact}


def _with_intervals(result: dict[str, Any]) -> dict[str, Any]:
    return {"overall": _rates(result["overall"]),
            "perExercise": {k: _rates(v) for k, v in result["perExercise"].items()},
            "perRecording": result["perRecording"]}


def agreement_summary(prepared: Sequence[Prepared], tolerance_s: float) -> dict[str, Any]:
    """Reference labels against every other label file of the same video, per
    exercise. Only independent pairs (different people, both blind, neither
    model-assisted, same rubric) enter the rates; the rest are counted."""
    per: dict[str, dict[str, Any]] = {}
    for p in prepared:
        for other in p.others:
            report = annotation_agreement(p.reference, other, tolerance_s)
            bucket = per.setdefault(p.entry.id, {"pairs": 0, "notIndependent": 0, "countsWithinOne": 0,
                                                 "countsExact": 0, "matched": 0, "eventsA": 0, "eventsB": 0})
            if not report["independence"]["independent"]:
                bucket["notIndependent"] += 1
                continue
            a, b = report["counts"]["a"], report["counts"]["b"]
            bucket["pairs"] += 1
            bucket["countsWithinOne"] += abs(a - b) <= 1
            bucket["countsExact"] += a == b
            bucket["matched"] += report["matched"]
            bucket["eventsA"] += a - report["unmatchableA"]
            bucket["eventsB"] += b - report["unmatchableB"]
    out = {}
    for exercise, b in sorted(per.items()):
        events = b["eventsA"] + b["eventsB"]
        out[exercise] = {**b, "countsWithinOneRate": b["countsWithinOne"] / b["pairs"] if b["pairs"] else None,
                         "countsWithinOneInterval95": wilson_interval(b["countsWithinOne"], b["pairs"]),
                         "eventF1": 2 * b["matched"] / events if events else None}
    return out


# Fixed before any pilot data exists; not validated thresholds of good timing.
TURNAROUND_WITHIN_S = (0.25, 0.5)


def _nearest_rank(sorted_values: list[float], percent: float) -> float:
    return sorted_values[max(1, math.ceil(percent / 100 * len(sorted_values))) - 1]


def _turnaround_block(errors: list[float], skipped_label: int) -> dict[str, Any]:
    """Signed errors (other minus reference, seconds) of turnarounds on reps
    already matched by their ends; None (not 0) when there is no pair."""
    abs_sorted = sorted(abs(e) for e in errors)
    return {
        "pairs": len(errors),
        "skippedUnobservableLabel": skipped_label,
        "medianAbsSeconds": statistics.median(abs_sorted) if errors else None,
        "p90AbsSeconds": _nearest_rank(abs_sorted, 90) if errors else None,
        "medianSignedSeconds": statistics.median(errors) if errors else None,
        "shareWithin": ({f"{t:g}": sum(1 for e in abs_sorted if e <= t) / len(errors) for t in TURNAROUND_WITHIN_S}
                        if errors else None),
    }


def turnaround_timing(cases: Sequence[tuple[str, Annotation, RepPredictions]], tolerance_s: float) -> dict[str, Any]:
    """Detector turnaround ("Bottom") error on reps matched by their ends, per
    exercise. A matched pair is skipped when the label marked the turnaround
    not visible, or when the detector gave none; a method that never gives a
    turnaround is reported as not provided rather than scored."""
    per: dict[str, dict[str, Any]] = {}
    everything: dict[str, Any] = {"errors": [], "label": 0, "detector": 0}
    for exercise, reference, prediction in cases:
        result = evaluate_recording(reference, prediction, tolerance_s, "end")
        bucket = per.setdefault(exercise, {"errors": [], "label": 0, "detector": 0})
        for match in result.details["matches"]:
            ref_bottom = reference.repetitions[match["referenceIndex"]].bottom
            pred_bottom = prediction.repetitions[match["predictedIndex"]].bottom
            key = "label" if ref_bottom is None else "detector" if pred_bottom is None else None
            for b in (bucket, everything):
                if key:
                    b[key] += 1
                else:
                    b["errors"].append(pred_bottom - ref_bottom)

    def block(b: dict[str, Any]) -> dict[str, Any]:
        return {**_turnaround_block(b["errors"], b["label"]), "skippedNoDetectorTurnaround": b["detector"]}

    provided = any(r.bottom is not None for _, _, p in cases for r in p.repetitions)
    return {"provided": provided, "withinThresholdsSeconds": list(TURNAROUND_WITHIN_S),
            "overall": block(everything) if cases else None,
            "perExercise": {k: block(v) for k, v in sorted(per.items())}}


def agreement_turnaround(cases: Sequence[tuple[str, Annotation, Sequence[Annotation]]],
                         tolerance_s: float) -> dict[str, Any]:
    """Turnaround difference between the reference and each other independent
    label file, on reps matched by their ends: the human yardstick for the
    detector's turnaround error. Pairs that are not independent are counted."""
    per: dict[str, dict[str, Any]] = {}
    for exercise, reference, others in cases:
        for other in others:
            bucket = per.setdefault(exercise, {"errors": [], "label": 0, "notIndependent": 0})
            report = annotation_agreement(reference, other, tolerance_s)
            if not report["independence"]["independent"]:
                bucket["notIndependent"] += 1
                continue
            for match in report["matches"]:
                a = reference.repetitions[match["aIndex"]].bottom
                b = other.repetitions[match["bIndex"]].bottom
                if a is None or b is None:
                    bucket["label"] += 1
                else:
                    bucket["errors"].append(b - a)
    return {k: {**_turnaround_block(v["errors"], v["label"]), "notIndependent": v["notIndependent"]}
            for k, v in sorted(per.items())}


def _fmt_rate(k: int, n: int, interval: list[float] | None) -> str:
    if not n or interval is None:
        return "-"
    return f"{k}/{n} ({100 * k / n:.0f}%; 95% range {100 * interval[0]:.0f}-{100 * interval[1]:.0f}%)"


def _fmt(x: float | None, digits: int = 2) -> str:
    return "-" if x is None else f"{x:.{digits}f}"


def _turnaround_lines(title: str, timing: dict[str, Any] | None) -> list[str]:
    lines = [title, ""]
    if timing is None or not timing["provided"]:
        return lines + ["Not provided: this method does not report a turnaround, so it is not scored.", ""]
    lines += ["How far the turnaround (the Bottom mark) lies from the reference, on reps whose ends matched. "
              "Reps where the turnaround was marked not visible, or the method gave none, are skipped and counted.", "",
              "| Exercise | Reps compared | Median error (s) | 90% of errors within (s) | Median bias (s) | "
              "Within 0.25 s | Within 0.5 s | Skipped: not visible | Skipped: none given |",
              "|---|---|---|---|---|---|---|---|---|"]
    for exercise, b in timing["perExercise"].items():
        within = b["shareWithin"] or {}
        lines.append(f"| {exercise} | {b['pairs']} | {_fmt(b['medianAbsSeconds'])} | {_fmt(b['p90AbsSeconds'])} | "
                     f"{_fmt(b['medianSignedSeconds'])} | {_fmt(within.get('0.25'))} | {_fmt(within.get('0.5'))} | "
                     f"{b['skippedUnobservableLabel']} | {b.get('skippedNoDetectorTurnaround', '-')} |")
    return lines + [""]


def summary_markdown(report: dict[str, Any]) -> str:
    lines = ["# Pilot result", "", report["evidenceNote"], ""]
    for name, method in report["methods"].items():
        lines += [f"## {name}: {method['configuration']['method']} version {method['configuration']['methodVersion']}", "",
                  "| Exercise | Videos | Reference reps | Count within 1 | Exact count | Count error | Rep-end F1 | Unavailable |",
                  "|---|---|---|---|---|---|---|---|"]
        rows = list(method["perExercise"].items()) + ([("all", method["overall"])] if method["overall"] else [])
        reference_reps: dict[str, int] = {}
        for r in method["perRecording"]:
            reference_reps[r["exercise"]] = reference_reps.get(r["exercise"], 0) + r["referenceCount"]
        reference_reps["all"] = sum(v for k, v in reference_reps.items())
        for exercise, block in rows:
            c, n = block["counts"], block["counts"]["recordings"]
            lines.append(f"| {exercise} | {n} | {reference_reps.get(exercise, 0)} | "
                         f"{_fmt_rate(block['offByOneRecordings'], n, block['intervals95']['offByOne'])} | "
                         f"{_fmt_rate(block['exactCountRecordings'], n, block['intervals95']['exactCount'])} | "
                         f"{_fmt(c['normalizedCountError'])} | {_fmt(block['events']['rates'].get('f1'))} | "
                         f"{block['unavailableRecordings']} |")
        lines.append("")
        lines += _turnaround_lines(f"### {name}: turnaround timing", method.get("turnaround"))
    lines += ["## Agreement between annotators", ""]
    if report["agreement"]:
        lines += ["| Exercise | Independent pairs | Counts within 1 | Rep-end F1 | Pairs not independent |", "|---|---|---|---|---|"]
        for exercise, a in report["agreement"].items():
            lines.append(f"| {exercise} | {a['pairs']} | "
                         f"{_fmt_rate(a['countsWithinOne'], a['pairs'], a['countsWithinOneInterval95'])} | "
                         f"{_fmt(a['eventF1'])} | {a['notIndependent']} |")
    else:
        lines.append("No video was labeled by a second person, so label reliability is unknown.")
    if report.get("agreementTurnaround"):
        lines += [""] + _turnaround_lines("### Annotators: turnaround timing",
                                          {"provided": True, "perExercise": report["agreementTurnaround"]})[:-1]
    lines += ["", "## Videos left out", ""]
    if report["excluded"]:
        lines += [f"- `{e['recordingId'] or e['file']}`: {e['reason']}" for e in report["excluded"]]
    else:
        lines.append("None.")
    lines += ["", f"Files ignored (not app pilot files): {report['input']['ignoredFiles']}.", "",
              "How to read the ranges: with n videos all counted right, the 95% range still starts at about "
              f"{100 * wilson_interval(10, 10)[0]:.0f}% for 10 videos and {100 * wilson_interval(30, 30)[0]:.0f}% for 30. "
              f"Showing at least 99% needs {videos_for_lower_bound(0.99)} videos of one exercise with none wrong.", ""]
    return "\n".join(lines)


def evidence_note(synthetic: bool) -> str:
    if synthetic:
        return "Synthetic data: mechanics check only, not accuracy."
    return ("Pilot recordings labeled in the app. Detector settings were not tuned on these videos. Camera views, "
            "people and gyms are only as varied as the pilot was. This is a measurement on this pilot, not a validated "
            "accuracy claim and not a feasibility gate result.")


def _gather(in_dir: Path | str, exercise_table: Path | str | None, repo_root: Path | None) -> tuple[Collected, bool, str]:
    """Collected files, whether they are all synthetic, and where they are."""
    table = read_exercise_table(exercise_table) if exercise_table is not None else None
    collected = collect(in_dir, table)
    # Before anything is judged or written: every file found (read or not) and
    # the table, so private files in the repository are reported even when
    # none of them can be scored.
    synthetic = collected.synthetic
    checked = collected.files + ([Path(exercise_table)] if exercise_table is not None else [])
    if not checked:
        raise ContractError(str(in_dir), "no files found")
    return collected, synthetic, check_input_location(checked, synthetic, repo_root)


# Collection targets from ml/PILOT_GUIDE.md "How many videos".
ROUND_ONE = {"exercises": 6, "videosPerExercise": 10, "doubleLabeledTotal": 10}
ROUND_TWO = {"videosPerExercise": 30, "doubleLabeledPerExercise": 10}


def _double_labeled(annotations: Sequence[Annotation]) -> bool:
    """At least two people labeled the video independently: blind, without the
    model visible, with the same rubric (as `annotation_agreement` requires)."""
    by_rubric: dict[str, int] = {}
    for a in annotations:
        if a.blind and not a.model_assisted:
            by_rubric[a.rubric_version] = by_rubric.get(a.rubric_version, 0) + 1
    return any(n >= 2 for n in by_rubric.values())


def pilot_progress(
    in_dir: Path | str, *, out_dir: Path | str | None = None, reference_annotator: str | None = None,
    exercise_table: Path | str | None = None, repo_root: Path | None = None,
) -> dict[str, Any]:
    """How far the pilot collection has got, per exercise, without running any
    detector: counting videos is safe to repeat while recording, and seeing no
    scores avoids adjusting the recordings to the detector."""
    collected, synthetic, input_location = _gather(in_dir, exercise_table, repo_root)
    output_location = check_output_location(Path(out_dir), synthetic, repo_root) if out_dir is not None else None
    excluded = [{"recordingId": None, **p} for p in collected.problems]
    per: dict[str, dict[str, int]] = {}
    for rid in sorted(collected.recordings):
        try:
            entry, _, annotations = _check(rid, collected.recordings[rid])
        except ContractError as exc:
            excluded.append({"recordingId": rid, "file": None, "reason": exc.detail})
            continue
        counts = per.setdefault(entry.id, {"usable": 0, "doubleLabeled": 0, "modelAssistedOnly": 0})
        counts["modelAssistedOnly"] += all(a.model_assisted for a in annotations)
        try:
            # Several annotators without a named reference is fine for counting.
            if reference_annotator is not None or all(a.model_assisted for a in annotations):
                _choose_reference(rid, annotations, reference_annotator)
        except ContractError as exc:
            excluded.append({"recordingId": rid, "file": None, "reason": exc.detail})
            continue
        counts["usable"] += 1
        counts["doubleLabeled"] += _double_labeled(annotations)

    per_exercise = {}
    for exercise, c in sorted(per.items()):
        per_exercise[exercise] = {
            **c,
            "roundOne": {"videos": min(c["usable"], ROUND_ONE["videosPerExercise"]),
                         "target": ROUND_ONE["videosPerExercise"]},
            "roundTwo": {"videos": min(c["usable"], ROUND_TWO["videosPerExercise"]),
                         "target": ROUND_TWO["videosPerExercise"],
                         "doubleLabeled": min(c["doubleLabeled"], ROUND_TWO["doubleLabeledPerExercise"]),
                         "doubleLabeledTarget": ROUND_TWO["doubleLabeledPerExercise"]},
        }
    usable = sum(c["usable"] for c in per.values())
    double = sum(c["doubleLabeled"] for c in per.values())
    report = {
        "synthetic": synthetic, "location": input_location,
        "outputLocation": output_location["location"] if output_location else None,
        "referenceAnnotator": reference_annotator,
        "perExercise": per_exercise,
        "totals": {"recordingsFound": len(collected.recordings), "usable": usable, "doubleLabeled": double,
                   "leftOut": sum(e["recordingId"] is not None for e in excluded),
                   "unreadableFiles": len(collected.problems), "ignoredFiles": collected.ignored_files},
        "roundOne": {"exercisesWithTenVideos": sum(c["usable"] >= ROUND_ONE["videosPerExercise"] for c in per.values()),
                     "exercisesTarget": ROUND_ONE["exercises"],
                     "doubleLabeled": min(double, ROUND_ONE["doubleLabeledTotal"]),
                     "doubleLabeledTarget": ROUND_ONE["doubleLabeledTotal"]},
        "excluded": excluded,
    }
    if out_dir is not None:
        out = Path(out_dir)
        out.mkdir(parents=True, exist_ok=True)
        (out / "pilot-progress.md").write_text(progress_markdown(report), encoding="utf-8", newline="\n")
    return report


def progress_markdown(report: dict[str, Any]) -> str:
    one, t = report["roundOne"], report["totals"]
    lines = ["# Pilot progress", "",
             "Counts only: no detector was run and nothing was scored.", "",
             f"Round one: {one['exercisesWithTenVideos']} of {one['exercisesTarget']} exercises have "
             f"{ROUND_ONE['videosPerExercise']} usable videos; a second person has labeled "
             f"{one['doubleLabeled']} of {one['doubleLabeledTarget']} videos.", "",
             f"Round two: {ROUND_TWO['videosPerExercise']} videos per exercise, at least "
             f"{ROUND_TWO['doubleLabeledPerExercise']} of them labeled by a second person.", ""]
    if report["perExercise"]:
        lines += ["| Exercise | Usable videos | Round one | Round two | Labeled by two people (round two) | "
                  "Labeled only with the model visible |", "|---|---|---|---|---|---|"]
        for exercise, r in report["perExercise"].items():
            two = r["roundTwo"]
            lines.append(f"| {exercise} | {r['usable']} | {r['roundOne']['videos']}/{r['roundOne']['target']} | "
                         f"{two['videos']}/{two['target']} | {two['doubleLabeled']}/{two['doubleLabeledTarget']} | "
                         f"{r['modelAssistedOnly']} |")
    else:
        lines.append("No usable video yet.")
    lines += ["", "## Videos left out", ""]
    if report["excluded"]:
        lines += [f"- `{e['recordingId'] or e['file']}`: {e['reason']}" for e in report["excluded"]]
    else:
        lines.append("None.")
    lines += ["", f"Videos found: {t['recordingsFound']}. Unreadable files: {t['unreadableFiles']}. "
              f"Files ignored (not app pilot files): {t['ignoredFiles']}.", ""]
    return "\n".join(lines)


def run_pilot(
    in_dir: Path | str, out_dir: Path | str, *, reference_annotator: str | None = None,
    exercise_table: Path | str | None = None, rule_config: Path | str = DEFAULT_RULE_CONFIG,
    checkpoint: Path | str | None = None, tolerance_s: float = 0.5, repo_root: Path | None = None,
) -> dict[str, Any]:
    if not math.isfinite(tolerance_s) or tolerance_s < 0:
        raise ContractError("tolerance", f"must be a finite number >= 0, got {tolerance_s!r}")
    collected, synthetic, input_location = _gather(in_dir, exercise_table, repo_root)
    output_location = check_output_location(Path(out_dir), synthetic, repo_root)
    excluded = [{"recordingId": None, **p} for p in collected.problems]
    prepared: list[Prepared] = []
    for rid in sorted(collected.recordings):
        try:
            prepared.append(prepare(rid, collected.recordings[rid], reference_annotator))
        except ContractError as exc:
            excluded.append({"recordingId": rid, "file": None, "reason": exc.detail})
    if not prepared:
        reasons = "; ".join(f"{e['recordingId'] or e['file']}: {e['reason']}" for e in excluded) or "no pilot files found"
        raise ContractError(str(in_dir), f"no usable recording ({reasons})")


    methods: dict[str, Any] = {}
    config = load_baseline_config(rule_config)
    items = [EvalItem(p.recording_id, p.entry, EXTRACTORS["body-angles-2d"](p.trace), p.reference) for p in prepared]
    predictions = {i.recording_id: relative_state_machine(i.features, i.entry, config) for i in items}
    methods["rule"] = {"configuration": {"method": config["method"], "methodVersion": config["methodVersion"],
                                         "status": config["status"], "params": config["params"],
                                         "features": "body-angles-2d v1"},
                       **_with_intervals(score(items, predictions, tolerance_s)),
                       "turnaround": turnaround_timing(
                           [(i.entry.id, i.reference, predictions[i.recording_id]) for i in items], tolerance_s)}
    if checkpoint is not None:
        methods["network"] = _network(prepared, Path(checkpoint), tolerance_s)

    report = {
        "format": REPORT_FORMAT, "version": 1,
        "input": {"synthetic": synthetic, "location": input_location, "outputLocation": output_location["location"],
                  "recordingsFound": len(collected.recordings), "recordingsScored": len(prepared),
                  "unreadableFiles": len(collected.problems),
                  "ignoredFiles": collected.ignored_files, "referenceAnnotator": reference_annotator},
        "toleranceSeconds": tolerance_s, "anchor": "end",
        "references": [{"recordingId": p.recording_id, "exercise": p.entry.id, "annotator": p.reference.annotator_id,
                        "blind": p.reference.blind, "rubricVersion": p.reference.rubric_version,
                        "otherAnnotators": [o.annotator_id for o in p.others]} for p in prepared],
        "methods": methods,
        "agreement": agreement_summary(prepared, tolerance_s),
        "agreementTurnaround": agreement_turnaround([(p.entry.id, p.reference, p.others) for p in prepared],
                                                    tolerance_s),
        "excluded": excluded,
        "evidenceNote": evidence_note(synthetic),
    }
    out = Path(out_dir)
    write_json(out / "pilot-report.json", report)
    (out / "pilot-summary.md").write_text(summary_markdown(report), encoding="utf-8", newline="\n")
    return report


def _network(prepared: Sequence[Prepared], checkpoint: Path, tolerance_s: float) -> dict[str, Any]:
    try:
        from ..model.cycle_train import load_cycle_checkpoint, predict_cycles
    except ImportError as exc:  # PyTorch is optional
        raise ContractError(str(checkpoint), "scoring a network needs PyTorch; see ml/README.md") from exc
    model, config = load_cycle_checkpoint(checkpoint)
    extract: Callable[[PoseTrace], Any] | None = EXTRACTORS.get(config.spec.feature_set)
    if extract is None:
        raise ContractError(str(checkpoint), f"feature set {config.spec.feature_set!r} is not supported")
    items = [EvalItem(p.recording_id, p.entry, extract(p.trace), p.reference) for p in prepared]
    predictions: dict[str, RepPredictions] = {i.recording_id: predict_cycles(model, config, i.features) for i in items}
    first = next(iter(predictions.values()))
    return {"configuration": {"method": first.method, "methodVersion": first.method_version,
                              "status": config.raw["status"], "config": config.name, "checkpoint": checkpoint.name,
                              "features": f"{config.spec.feature_set} v{config.spec.feature_version}"},
            **_with_intervals(score(items, predictions, tolerance_s)),
            "turnaround": turnaround_timing(
                [(i.entry.id, i.reference, predictions[i.recording_id]) for i in items], tolerance_s)}
