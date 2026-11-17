"""Joint angles plus joint positions (feature set `body-pose-2d` version 1).

A single projected angle can stay almost constant when the camera looks along
the plane the joint bends in (a squat filmed from the front), while the body
still visibly moves. This set keeps the five `body-angles-2d` angles unchanged
and adds where one side's joints are:

- shoulder, elbow, wrist, knee and ankle, measured from that side's hip;
- the hip itself, measured from its median position over the clip.

All positions are in image pixels divided by the clip's median shoulder-to-hip
distance, so they do not depend on image size or how large the person appears.
That median uses the whole clip, so the set is not streaming compatible.
Image x grows to the right and y downward; nothing is mirrored for the body
side or the direction the person faces. A joint that is missing, outside the
image or below the visibility cutoff leaves its channels unavailable. With no
usable torso length, or one shorter than MIN_TORSO_FRACTION of the longer
image edge (a camera looking along the trunk, where dividing by it would blow
positions up), every position is unavailable. Nothing is zero-filled or
interpolated, and nothing is corrected for perspective.
"""
from __future__ import annotations

import math
import statistics
from typing import Any

from ..contracts import FeatureSequence, PoseTrace
from .body_angles import _LEFT, _RIGHT, extract_body_angles
from .feature_sets import BODY_POSE_2D_V1, BODY_POSE_JOINTS
from .geometry import joint_at, joint_reason, to_pixels

__all__ = ["BODY_POSE_2D_V1", "extract_body_pose"]

# An engineering guard, not a validated threshold.
MIN_TORSO_FRACTION = 0.02


def extract_body_pose(trace: PoseTrace, side: str = "auto", min_visibility: float = 0.5) -> FeatureSequence:
    angles = extract_body_angles(trace, side, min_visibility)
    table = _LEFT if angles.side == "left" else _RIGHT

    def pixel(landmarks: Any, name: str) -> tuple[float, float] | None:
        if landmarks is None:
            return None
        point = joint_at(landmarks, table[name])
        return None if joint_reason(point, min_visibility) is not None else to_pixels(point, trace.width, trace.height)

    hips = [pixel(f.landmarks, "hip") for f in trace.frames]
    shoulders = [pixel(f.landmarks, "shoulder") for f in trace.frames]
    lengths = [math.dist(h, s) for h, s in zip(hips, shoulders) if h is not None and s is not None]
    lengths = [v for v in lengths if v > 0]
    torso = statistics.median(lengths) if lengths else None
    if torso is not None and torso < MIN_TORSO_FRACTION * max(trace.width, trace.height):
        torso = None
    seen_hips = [h for h in hips if h is not None]
    rest = (statistics.median(h[0] for h in seen_hips), statistics.median(h[1] for h in seen_hips)) if seen_hips else None

    rows = []
    for frame, hip, angle_row in zip(trace.frames, hips, angles.values):
        positions: list[float | None] = []
        for name in BODY_POSE_JOINTS:
            point = pixel(frame.landmarks, name)
            if torso is not None and hip is not None and point is not None:
                positions += [(point[0] - hip[0]) / torso, (point[1] - hip[1]) / torso]
            else:
                positions += [None, None]
        if torso is not None and hip is not None and rest is not None:
            positions += [(hip[0] - rest[0]) / torso, (hip[1] - rest[1]) / torso]
        else:
            positions += [None, None]
        rows.append(tuple(angle_row) + tuple(positions))

    return FeatureSequence(
        recording_id=trace.recording_id, feature_set=BODY_POSE_2D_V1.name, feature_version=BODY_POSE_2D_V1.version,
        side=angles.side, side_selection=angles.side_selection, channels=BODY_POSE_2D_V1.channel_names,
        times=angles.times, dt=angles.dt, values=tuple(rows),
        mask=tuple(tuple(v is not None for v in row) for row in rows),
        normalization={**angles.normalization, "scheme": "clip-median-torso", "torsoPixels": torso,
                       "hipRestPixels": list(rest) if rest else None, "streamingCompatible": False},
    )
