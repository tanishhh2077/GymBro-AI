"""Exercise-agnostic joint angles (feature set `body-angles-2d` version 1).

One body side's elbow, shoulder, hip, knee and ankle angles, each a projected
2D interior angle in image pixels. The exercise catalog (`gymbro_ml.exercises`)
names which of these is an exercise's main angle, so one pipeline serves every
exercise. Every angle follows the same rules as the app's elbow measurement
(`geometry.joint_reason`, `geometry.angle_at`): a joint that is missing, out of
the image or below the visibility cutoff leaves the angle unavailable; nothing
is zero-filled or interpolated.

These are image-plane angles. They change with camera position, are not
anatomical range of motion, and are not corrected for perspective. `z` and
world landmarks are not used.
"""
from __future__ import annotations

import math
import statistics
from typing import Any, Sequence

from ..contracts import FeatureSequence, PoseTrace, finite
from .feature_sets import BODY_ANGLE_TRIPLES, BODY_ANGLES_2D_V1
from .geometry import angle_at, joint_at, joint_reason, to_pixels, validate_measure_params

# MediaPipe pose indices; odd numbers are the lifter's own left side.
_LEFT = {"shoulder": 11, "elbow": 13, "wrist": 15, "hip": 23, "knee": 25, "ankle": 27, "foot": 31}
_RIGHT = {name: index + 1 for name, index in _LEFT.items()}

_ANGLES = BODY_ANGLE_TRIPLES
JOINT_TRIPLES: dict[str, dict[str, tuple[int, int, int]]] = {
    side: {name: (table[a], table[b], table[c]) for name, (a, b, c) in _ANGLES}
    for side, table in (("left", _LEFT), ("right", _RIGHT))
}

AUTO_SIDE_SELECTION = "auto:max-median-visibility"
EXPLICIT_SIDE_SELECTION = "explicit"


def measure_angle(
    landmarks: Sequence[Any] | None, triple: tuple[int, int, int], width: int, height: int, min_visibility: float,
) -> tuple[float | None, str | None]:
    """(degrees, None) for a usable angle at the middle landmark, else (None, reason)."""
    if landmarks is None:
        return (None, "no-pose")
    points = [joint_at(landmarks, i) for i in triple]
    for point in points:
        reason = joint_reason(point, min_visibility)
        if reason is not None:
            return (None, reason)
    a, b, c = (to_pixels(p, width, height) for p in points)
    degrees = angle_at(a, b, c)
    return (degrees, None) if math.isfinite(degrees) else (None, "degenerate-geometry")


def _side_score(trace: PoseTrace, side: str) -> float | None:
    """Median of every known visibility of that side's seven landmarks, pooled over
    observations with a pose; None when there is none."""
    indices = (_LEFT if side == "left" else _RIGHT).values()
    values = []
    for frame in trace.frames:
        if frame.landmarks is None:
            continue
        for index in indices:
            point = joint_at(frame.landmarks, index)
            if point is not None and finite(point[3]) and 0 <= point[3] <= 1:
                values.append(point[3])
    return statistics.median(values) if values else None


def extract_body_angles(trace: PoseTrace, side: str = "auto", min_visibility: float = 0.5) -> FeatureSequence:
    if side not in ("auto", "left", "right"):
        raise ValueError(f"side must be 'auto', 'left' or 'right', got {side!r}")
    validate_measure_params(trace.width, trace.height, min_visibility)
    scores = {s: _side_score(trace, s) for s in ("left", "right")}
    if side == "auto":
        # Higher score wins; a tie or no evidence picks left so reruns agree.
        right_wins = scores["right"] is not None and (scores["left"] is None or scores["right"] > scores["left"])
        chosen, selection = ("right" if right_wins else "left"), AUTO_SIDE_SELECTION
    else:
        chosen, selection = side, EXPLICIT_SIDE_SELECTION

    triples = [JOINT_TRIPLES[chosen][name] for name, _ in _ANGLES]
    values = tuple(
        tuple(measure_angle(frame.landmarks, triple, trace.width, trace.height, min_visibility)[0] for triple in triples)
        for frame in trace.frames
    )
    times = tuple(f.time for f in trace.frames)
    return FeatureSequence(
        recording_id=trace.recording_id,
        feature_set=BODY_ANGLES_2D_V1.name,
        feature_version=BODY_ANGLES_2D_V1.version,
        side=chosen,  # type: ignore[arg-type]
        side_selection=selection,
        channels=BODY_ANGLES_2D_V1.channel_names,
        times=times,
        dt=tuple(None if i == 0 else times[i] - times[i - 1] for i in range(len(times))),
        values=values,
        mask=tuple(tuple(v is not None for v in row) for row in values),
        normalization={
            "scheme": "none",
            "status": "ok",
            "minVisibility": min_visibility,
            "sideScores": scores,
            "coordinateSystem": "image-pixels",
            "sourceWidth": trace.width,
            "sourceHeight": trace.height,
            "streamingCompatible": True,
        },
    )
