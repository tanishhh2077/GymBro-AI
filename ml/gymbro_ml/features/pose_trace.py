"""Read and write `gymbro.pose-trace` version 1 files.

A pose trace is the per-observation output of the pose model for one
recording. The reader refuses anything it cannot interpret with certainty
(another landmark layout, another version, malformed numbers) so that a stale
or foreign file fails loudly instead of producing plausible-looking features.
Coordinates slightly outside [0, 1] are kept: MediaPipe emits them for joints
near the frame edge, and feature extraction reports them as outside the image.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any, get_args

from ..contracts import (
    LANDMARK_COUNT,
    LANDMARK_LAYOUT,
    POSE_TRACE_FORMAT,
    ContractError,
    PoseFrame,
    PoseTrace,
    Provenance,
    ProvenanceKind,
    check_header,
    check_keys,
    finite,
    load_json,
)

_PROVENANCE_KINDS: tuple[str, ...] = get_args(ProvenanceKind)
_COORDINATE_NAMES = ("x", "y", "z")


def _positive_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and value > 0


def _non_empty_str(value: Any) -> bool:
    return isinstance(value, str) and value != ""


def parse_provenance(obj: Any, where: str) -> Provenance:
    if not isinstance(obj, dict):
        raise ContractError(where, "provenance must be an object")
    check_keys(obj, {"kind", "source", "consentRef", "notes"}, f"{where}: provenance")
    if obj.get("kind") not in _PROVENANCE_KINDS:
        raise ContractError(where, f"provenance.kind must be one of {list(_PROVENANCE_KINDS)}, got {obj.get('kind')!r}")
    if not _non_empty_str(obj.get("source")):
        raise ContractError(where, "provenance.source must be a non-empty string")
    for key in ("consentRef", "notes"):
        if obj.get(key) is not None and not isinstance(obj.get(key), str):
            raise ContractError(where, f"provenance.{key} must be a string or null")
    consent = obj.get("consentRef")
    if obj["kind"] == "consented-private" and not (isinstance(consent, str) and consent.strip()):
        # Claiming consent without pointing at its record is not allowed (R11).
        raise ContractError(where, "provenance.consentRef must name the consent record for consented-private data")
    return Provenance(obj["kind"], obj["source"], obj.get("consentRef"), obj.get("notes"))


def _parse_landmark(entry: Any, where: str) -> tuple[float, float, float, float | None]:
    if not isinstance(entry, list) or len(entry) != 4:
        raise ContractError(where, f"expected [x, y, z, visibility] (a list of 4), got {entry!r}")
    for name, value in zip(_COORDINATE_NAMES, entry):
        if not finite(value):
            raise ContractError(where, f"{name} must be a finite number, got {value!r}")
    visibility = entry[3]
    if visibility is not None and not (finite(visibility) and 0 <= visibility <= 1):
        raise ContractError(where, f"visibility must be null or a number in [0, 1], got {visibility!r}")
    return (entry[0], entry[1], entry[2], visibility)


def _parse_frame(obj: Any, where: str, duration: float) -> PoseFrame:
    if not isinstance(obj, dict):
        raise ContractError(where, "expected an object with index, time and landmarks")
    check_keys(obj, {"index", "time", "landmarks"}, where)
    index, time, raw = obj.get("index"), obj.get("time"), obj.get("landmarks")
    if not isinstance(index, int) or isinstance(index, bool) or index < 0:
        raise ContractError(f"{where}.index", f"must be a non-negative integer, got {index!r}")
    if not finite(time) or time < 0 or time > duration:
        raise ContractError(f"{where}.time", f"must be a finite number within [0, duration {duration}], got {time!r}")
    if raw is None:
        return PoseFrame(index, time, None)
    if not isinstance(raw, list):
        raise ContractError(f"{where}.landmarks", "must be null or a list of landmarks")
    if len(raw) != LANDMARK_COUNT:
        raise ContractError(f"{where}.landmarks", f"expected {LANDMARK_COUNT} landmarks, got {len(raw)}")
    points = tuple(_parse_landmark(entry, f"{where}.landmarks[{i}]") for i, entry in enumerate(raw))
    return PoseFrame(index, time, points)


def parse_pose_trace(obj: Any, where: str) -> PoseTrace:
    """Validate a decoded pose-trace object. `where` names the source for errors."""
    check_header(obj, POSE_TRACE_FORMAT, where)
    check_keys(obj, {"format", "version", "recordingId", "landmarkLayout", "width", "height",
                     "duration", "targetFps", "provenance", "frames"}, where)
    if obj.get("landmarkLayout") != LANDMARK_LAYOUT:
        raise ContractError(where, f"landmarkLayout must be {LANDMARK_LAYOUT!r}, got {obj.get('landmarkLayout')!r}")
    if not _non_empty_str(obj.get("recordingId")):
        raise ContractError(where, "recordingId must be a non-empty string")
    for key in ("width", "height"):
        if not _positive_int(obj.get(key)):
            raise ContractError(where, f"{key} must be a positive integer (pixels), got {obj.get(key)!r}")
    for key in ("duration", "targetFps"):
        if not finite(obj.get(key)) or obj[key] <= 0:
            raise ContractError(where, f"{key} must be a positive finite number, got {obj.get(key)!r}")
    provenance = parse_provenance(obj.get("provenance"), where)
    raw_frames = obj.get("frames")
    if not isinstance(raw_frames, list):
        raise ContractError(where, "frames must be a list")
    frames: list[PoseFrame] = []
    for i, raw in enumerate(raw_frames):
        frame = _parse_frame(raw, f"{where}: frames[{i}]", obj["duration"])
        if frames and frame.index <= frames[-1].index:
            raise ContractError(f"{where}: frames[{i}].index", f"indices must strictly increase ({frames[-1].index} then {frame.index})")
        if frames and frame.time <= frames[-1].time:
            raise ContractError(f"{where}: frames[{i}].time", f"times must strictly increase ({frames[-1].time} then {frame.time})")
        frames.append(frame)
    return PoseTrace(
        recording_id=obj["recordingId"], width=obj["width"], height=obj["height"],
        duration=obj["duration"], target_fps=obj["targetFps"], provenance=provenance,
        frames=tuple(frames),
    )


def load_pose_trace(path: Path | str) -> PoseTrace:
    return parse_pose_trace(load_json(path), str(path))


def provenance_to_json(provenance: Provenance) -> dict[str, Any]:
    out: dict[str, Any] = {"kind": provenance.kind, "source": provenance.source}
    if provenance.consent_ref is not None:
        out["consentRef"] = provenance.consent_ref
    if provenance.notes is not None:
        out["notes"] = provenance.notes
    return out


def pose_trace_to_json(trace: PoseTrace) -> dict[str, Any]:
    return {
        "format": POSE_TRACE_FORMAT, "version": 1, "recordingId": trace.recording_id,
        "landmarkLayout": LANDMARK_LAYOUT, "width": trace.width, "height": trace.height,
        "duration": trace.duration, "targetFps": trace.target_fps,
        "provenance": provenance_to_json(trace.provenance),
        "frames": [
            {"index": f.index, "time": f.time,
             "landmarks": None if f.landmarks is None else [list(p) for p in f.landmarks]}
            for f in trace.frames
        ],
    }
