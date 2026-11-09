"""Feature set `bench-side-2d` version 1: per-observation arm features.

Channels, in this fixed order (see `feature_sets.BENCH_SIDE_2D_V1`):

0. `elbow_angle_deg` (degrees): the app's measureElbows angle for one side,
   a projected image-pixel angle, not anatomical range of motion.
1. `wrist_height` (arm-lengths): (shoulder_y_px - wrist_y_px) / arm_length_px;
   positive = wrist above the shoulder in the image.
2. `elbow_height` (arm-lengths): (shoulder_y_px - elbow_y_px) / arm_length_px.

`arm_length_px` is one number per recording: the median, over observations
where shoulder, elbow and wrist are all usable, of |shoulder-elbow| +
|elbow-wrist| in aspect-correct pixels (frames whose summed length is zero are
skipped). It removes overall subject scale and camera distance, not
perspective: an arm angled toward the camera still looks shorter. Because it
uses the whole clip it suits offline full-clip analysis and is not
streaming-compatible. If no observation qualifies, both height channels are
fully masked and normalization reports `status: "unavailable"`; it never
defaults to 1.

A joint is usable under exactly the app's per-joint rules (present, finite,
inside the image, known visibility at or above the cutoff). Unusable inputs
give value None with mask False; nothing is zero-filled or interpolated.
Depth z and world landmarks are not used.
"""
from __future__ import annotations

import math
import statistics
from typing import Any

from ..contracts import FeatureSequence, PoseTrace, finite
from .feature_sets import BENCH_SIDE_2D_V1
from .geometry import ARM_JOINTS, joint_at, joint_reason, measure_elbow, to_pixels, validate_measure_params

NORMALIZATION_SCHEME = "per-recording-median-arm-length"
AUTO_SIDE_SELECTION = "auto:max-median-visibility"
EXPLICIT_SIDE_SELECTION = "explicit"


def side_visibility_score(trace: PoseTrace, side: str) -> float | None:
    """Median of every known shoulder/elbow/wrist visibility on one side,
    pooled over observations with a pose; None when there is none."""
    values = []
    for frame in trace.frames:
        if frame.landmarks is None:
            continue
        for index in ARM_JOINTS[side]:
            point = joint_at(frame.landmarks, index)
            if point is not None and finite(point[3]) and 0 <= point[3] <= 1:
                values.append(point[3])
    return statistics.median(values) if values else None


def choose_side(left: float | None, right: float | None) -> str:
    """Higher score wins; a tie or no evidence at all picks left so reruns agree."""
    if right is not None and (left is None or right > left):
        return "right"
    return "left"


def _distance(a: tuple[float, float], b: tuple[float, float]) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def extract_features(trace: PoseTrace, side: str = "auto", min_visibility: float = 0.5) -> FeatureSequence:
    if side not in ("auto", "left", "right"):
        raise ValueError(f"side must be 'auto', 'left' or 'right', got {side!r}")
    validate_measure_params(trace.width, trace.height, min_visibility)
    scores = {s: side_visibility_score(trace, s) for s in ("left", "right")}
    if side == "auto":
        chosen, selection = choose_side(scores["left"], scores["right"]), AUTO_SIDE_SELECTION
    else:
        chosen, selection = side, EXPLICIT_SIDE_SELECTION

    # Usable pixel positions per observation: (shoulder, elbow, wrist), each None
    # when the joint fails the app's rules.
    joints: list[tuple[tuple[float, float] | None, ...]] = []
    for frame in trace.frames:
        if frame.landmarks is None:
            joints.append((None, None, None))
            continue
        row = []
        for index in ARM_JOINTS[chosen]:
            point = joint_at(frame.landmarks, index)
            usable = joint_reason(point, min_visibility) is None
            row.append(to_pixels(point, trace.width, trace.height) if usable else None)
        joints.append(tuple(row))

    lengths = []
    for shoulder, elbow, wrist in joints:
        if shoulder and elbow and wrist:
            length = _distance(shoulder, elbow) + _distance(elbow, wrist)
            if length > 0:
                lengths.append(length)
    arm = statistics.median(lengths) if lengths else None

    values: list[tuple[float | None, ...]] = []
    for frame, (shoulder, elbow, wrist) in zip(trace.frames, joints):
        degrees, _reason = measure_elbow(frame.landmarks, chosen, trace.width, trace.height, min_visibility)
        wrist_height = (shoulder[1] - wrist[1]) / arm if arm and shoulder and wrist else None
        elbow_height = (shoulder[1] - elbow[1]) / arm if arm and shoulder and elbow else None
        values.append((degrees, wrist_height, elbow_height))

    times = tuple(f.time for f in trace.frames)
    dt = tuple(None if i == 0 else times[i] - times[i - 1] for i in range(len(times)))
    normalization: dict[str, Any] = {
        "scheme": NORMALIZATION_SCHEME,
        "status": "ok" if arm is not None else "unavailable",
        "armLengthPx": arm,
        "validFrameCount": len(lengths),
        "minVisibility": min_visibility,
        "sideScores": scores,
        "coordinateSystem": "image-pixels",
        "sourceWidth": trace.width,
        "sourceHeight": trace.height,
        "streamingCompatible": False,
    }
    if arm is None:
        normalization["unavailableReason"] = "no observation with a usable shoulder, elbow and wrist"
    return FeatureSequence(
        recording_id=trace.recording_id,
        feature_set=BENCH_SIDE_2D_V1.name,
        feature_version=BENCH_SIDE_2D_V1.version,
        side=chosen,  # type: ignore[arg-type]
        side_selection=selection,
        channels=BENCH_SIDE_2D_V1.channel_names,
        times=times,
        dt=dt,
        values=tuple(values),
        mask=tuple(tuple(v is not None for v in row) for row in values),
        normalization=normalization,
    )
