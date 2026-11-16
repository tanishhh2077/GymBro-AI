"""Shared, versioned interface contract for the offline ML foundation.

Every worker module parses files into these records and every consumer reads
only these records, so parsing, evaluation, features and the model can change
independently. Times are seconds on the source video's media timeline: app
exports use requested browser `currentTime`; offline extraction uses decoded
presentation timestamps relative to the stream start (see provenance.source).
Image coordinates follow MediaPipe: x and y are normalized by the
image width and height, with y increasing downward.

Changing a field's meaning requires a new format version; readers reject
versions they do not know instead of guessing.
"""
from __future__ import annotations

import json
import math
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal

# File format identifiers and the only versions this code reads or writes.
POSE_TRACE_FORMAT = "gymbro.pose-trace"
DATASET_MANIFEST_FORMAT = "gymbro.dataset-manifest"
ANNOTATION_FORMAT = "gymbro.annotation"
SPLIT_FORMAT = "gymbro.split"
FEATURES_FORMAT = "gymbro.features"
PREDICTIONS_FORMAT = "gymbro.rep-predictions"
EVALUATION_REPORT_FORMAT = "gymbro.evaluation-report"
AGREEMENT_REPORT_FORMAT = "gymbro.annotation-agreement"
FORMAT_VERSION = 1

LANDMARK_LAYOUT = "mediapipe-pose-33"
LANDMARK_COUNT = 33

# Per-frame phase targets derived from repetitions. IGNORE_INDEX marks frames a
# loss or metric must skip: unknown intervals, outside annotated coverage, or a
# repetition whose bottom was not observable.
PHASE_LABELS: tuple[str, ...] = ("other", "eccentric", "concentric")
IGNORE_INDEX = -1

# Default upper bound for any JSON file this tooling reads.
MAX_JSON_BYTES = 32 * 1024 * 1024


class ContractError(ValueError):
    """Input violates a documented contract. `where` names the file/field."""

    def __init__(self, where: str, message: str):
        super().__init__(f"{where}: {message}")
        self.where = where
        self.detail = message


# public-unlicensed: publicly posted footage with no stated licence. Private
# research evaluation only; never committed, redistributed or shipped in a model.
ProvenanceKind = Literal["synthetic", "consented-private", "public-licensed", "public-unlicensed"]


@dataclass(frozen=True)
class Provenance:
    """Where a recording or annotation came from. `synthetic` data must never be
    reported as human evidence."""

    kind: ProvenanceKind
    source: str
    consent_ref: str | None = None
    notes: str | None = None


@dataclass(frozen=True)
class Interval:
    """Half-open media-time interval [start, end) in seconds."""

    start: float
    end: float
    reason: str | None = None


@dataclass(frozen=True, kw_only=True)
class Repetition:
    """One repetition. `start` and `end` are the top (lockout) boundaries;
    `bottom` is the turnaround, or None when an annotator marked it unobservable.
    """

    start: float
    end: float
    bottom: float | None = None


@dataclass(frozen=True)
class Annotation:
    recording_id: str
    annotator_id: str
    rubric_version: str
    provenance: Provenance
    blind: bool
    model_assisted: bool
    coverage: Interval
    repetitions: tuple[Repetition, ...]
    unknown: tuple[Interval, ...] = ()


@dataclass(frozen=True)
class RecordingEntry:
    recording_id: str
    participant_id: str | None  # None = identity unknown; never invented
    session_id: str | None
    exercise: str
    view: str
    pose_trace: str  # path relative to the manifest file
    annotations: tuple[str, ...]  # paths relative to the manifest file
    provenance: Provenance


@dataclass(frozen=True)
class DatasetManifest:
    dataset_id: str
    synthetic: bool
    recordings: tuple[RecordingEntry, ...]
    base_dir: Path


@dataclass(frozen=True)
class PoseFrame:
    index: int
    time: float
    # 33 tuples of (x, y, z, visibility); visibility may be None. None = no pose.
    landmarks: tuple[tuple[float, float, float, float | None], ...] | None


@dataclass(frozen=True)
class PoseTrace:
    recording_id: str
    width: int
    height: int
    duration: float
    target_fps: float
    provenance: Provenance
    frames: tuple[PoseFrame, ...]


@dataclass(frozen=True)
class FeatureSequence:
    """Per-frame features for one recording. values[t][c] is None exactly when
    mask[t][c] is False; nothing is zero-filled or interpolated here."""

    recording_id: str
    feature_set: str
    feature_version: int
    side: Literal["left", "right"]
    side_selection: str
    channels: tuple[str, ...]
    times: tuple[float, ...]
    dt: tuple[float | None, ...]  # time since previous observation; None for the first
    values: tuple[tuple[float | None, ...], ...]
    mask: tuple[tuple[bool, ...], ...]
    normalization: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class RepPredictions:
    recording_id: str
    method: str
    method_version: str
    params: dict[str, Any]
    repetitions: tuple[Repetition, ...]
    unavailable: tuple[Interval, ...]
    status: Literal["ok", "unavailable"]
    unavailable_reason: str | None = None


def finite(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def load_json(path: Path | str, max_bytes: int = MAX_JSON_BYTES) -> Any:
    """Read a bounded UTF-8 JSON file, rejecting oversize files and NaN/Infinity."""
    p = Path(path)
    try:
        size = p.stat().st_size
    except OSError as exc:
        raise ContractError(str(p), f"cannot read file ({exc.strerror})") from exc
    if size > max_bytes:
        raise ContractError(str(p), f"file is {size} bytes; limit is {max_bytes}")

    def reject_constant(name: str) -> Any:
        raise ContractError(str(p), f"non-standard JSON constant {name} is not allowed")

    try:
        return json.loads(p.read_text(encoding="utf-8"), parse_constant=reject_constant)
    except UnicodeDecodeError as exc:
        raise ContractError(str(p), "file is not UTF-8 text") from exc
    except json.JSONDecodeError as exc:
        raise ContractError(str(p), f"invalid JSON at line {exc.lineno}: {exc.msg}") from exc


def check_header(obj: Any, expected_format: str, where: str) -> dict[str, Any]:
    """Require a JSON object with the expected format name and a known version."""
    if not isinstance(obj, dict):
        raise ContractError(where, "expected a JSON object")
    if obj.get("format") != expected_format:
        raise ContractError(where, f"format must be {expected_format!r}, got {obj.get('format')!r}")
    version = obj.get("version")
    if version != FORMAT_VERSION:
        raise ContractError(where, f"unsupported {expected_format} version {version!r}; this tool reads {FORMAT_VERSION}")
    return obj


def check_keys(obj: dict[str, Any], allowed: "set[str] | frozenset[str]", where: str) -> None:
    """Reject keys outside the documented set so a misspelt field is an error."""
    unknown = sorted(set(obj) - set(allowed))
    if unknown:
        raise ContractError(where, f"unknown keys {unknown}; allowed keys are {sorted(allowed)}")


def write_json(path: Path | str, obj: Any) -> None:
    """Deterministic JSON output so identical inputs give byte-identical reports."""
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(obj, indent=2, sort_keys=True, allow_nan=False) + "\n", encoding="utf-8", newline="\n")


def phase_targets(annotation: Annotation, times: "list[float] | tuple[float, ...]") -> list[int]:
    """Per-observation phase indices into PHASE_LABELS, or IGNORE_INDEX where the
    annotation does not say what happened (outside coverage, unknown interval,
    or a repetition whose bottom was not observable)."""
    targets: list[int] = []
    for t in times:
        if not finite(t):
            raise ContractError("times", f"non-finite time {t!r}")
        if not (annotation.coverage.start <= t < annotation.coverage.end) or any(
            u.start <= t < u.end for u in annotation.unknown
        ):
            targets.append(IGNORE_INDEX)
            continue
        rep = next((r for r in annotation.repetitions if r.start <= t < r.end), None)
        if rep is None:
            targets.append(PHASE_LABELS.index("other"))
        elif rep.bottom is None:
            targets.append(IGNORE_INDEX)
        else:
            targets.append(PHASE_LABELS.index("eccentric" if t < rep.bottom else "concentric"))
    return targets
