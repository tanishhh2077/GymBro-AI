"""Python mirror of the app's per-side elbow measurement (`measureElbows`).

This must stay equivalent to `src/core/elbowAngles.ts` and `angleAt` in
`src/core/math.ts` (identical reasons; degrees within 1e-9, since Python's and
the browser's arccosine need not agree to the last bit): the same joints, the same unavailable-reason
codes checked in the same order, the same conversion to image pixels and the
same clamped arccosine. `ml/fixtures/golden/elbow-parity-v1.json` is checked by
both runtimes; change both implementations and the golden file together.

Side names follow MediaPipe: "left" is the lifter's own left arm (landmarks
11/13/15), which appears on the image's right when the lifter faces the camera.

The result is a projected 2D angle in image pixels. Depth `z` is ignored, so
this is not an anatomical joint angle or range of motion.
"""
from __future__ import annotations

import math
from collections.abc import Sequence
from typing import Any, Literal

from ..contracts import finite

Side = Literal["left", "right"]

# (shoulder, elbow, wrist) landmark indices per MediaPipe Pose 33 topology.
ARM_JOINTS: dict[str, tuple[int, int, int]] = {"left": (11, 13, 15), "right": (12, 14, 16)}

# Reason codes in the order the checks run; identical strings to the app.
REASONS: tuple[str, ...] = (
    "no-pose", "missing-joint", "invalid-coordinate", "outside-image",
    "unknown-visibility", "low-visibility", "degenerate-geometry",
)

# angleAt treats a product of segment lengths below this (in pixels squared) as
# no direction at all.
_DEGENERATE_DENOMINATOR = 1e-9


def validate_measure_params(width: Any, height: Any, min_visibility: Any) -> None:
    for name, value in (("width", width), ("height", height)):
        if not isinstance(value, int) or isinstance(value, bool) or value <= 0:
            raise ValueError(f"{name} must be a positive integer number of pixels, got {value!r}")
    if not finite(min_visibility) or not 0 <= min_visibility <= 1:
        raise ValueError(f"min_visibility must be a number in [0, 1], got {min_visibility!r}")


def joint_reason(point: Any, min_visibility: float) -> str | None:
    """Why one joint cannot be used, or None when it can. Mirrors the per-point
    loop body of measureSide: presence, coordinates, image bounds, then
    visibility."""
    if point is None:
        return "missing-joint"
    x, y, visibility = point[0], point[1], point[3]
    if not finite(x) or not finite(y):
        return "invalid-coordinate"
    if x < 0 or x > 1 or y < 0 or y > 1:
        return "outside-image"
    if not finite(visibility) or visibility < 0 or visibility > 1:
        return "unknown-visibility"
    if visibility < min_visibility:
        return "low-visibility"
    return None


def joint_at(landmarks: Sequence[Any], index: int) -> Any:
    """landmarks[index], or None where the app would read `undefined`."""
    return landmarks[index] if 0 <= index < len(landmarks) else None


def to_pixels(point: Any, width: int, height: int) -> tuple[float, float]:
    return (point[0] * width, point[1] * height)


def angle_at(a: tuple[float, float], b: tuple[float, float], c: tuple[float, float]) -> float:
    """Interior angle at b in degrees, or NaN when a segment has no length.

    Operation order copies `angleAt` (including its zero z terms) so both
    runtimes round identically before the final arccosine.
    """
    ba = (a[0] - b[0], a[1] - b[1], 0.0 - 0.0)
    bc = (c[0] - b[0], c[1] - b[1], 0.0 - 0.0)
    dot = ba[0] * bc[0] + ba[1] * bc[1] + ba[2] * bc[2]
    norm_ba = math.sqrt(ba[0] * ba[0] + ba[1] * ba[1] + ba[2] * ba[2])
    norm_bc = math.sqrt(bc[0] * bc[0] + bc[1] * bc[1] + bc[2] * bc[2])
    denom = norm_ba * norm_bc
    if denom < _DEGENERATE_DENOMINATOR:
        return math.nan
    cosv = min(1.0, max(-1.0, dot / denom))
    return (math.acos(cosv) * 180) / math.pi


def measure_elbow(
    landmarks: Sequence[Any] | None, side: str, width: int, height: int, min_visibility: float = 0.5,
) -> tuple[float | None, str | None]:
    """(degrees, None) for a usable elbow, else (None, reason code).

    `landmarks` is one frame's 33 [x, y, z, visibility] entries (normalized
    image coordinates) or None for a frame without a detected pose.
    """
    if side not in ARM_JOINTS:
        raise ValueError(f"side must be 'left' or 'right', got {side!r}")
    validate_measure_params(width, height, min_visibility)
    if landmarks is None:
        return (None, "no-pose")
    points = [joint_at(landmarks, i) for i in ARM_JOINTS[side]]
    for point in points:
        reason = joint_reason(point, min_visibility)
        if reason is not None:
            return (None, reason)
    pixels = [to_pixels(p, width, height) for p in points]
    degrees = angle_at(pixels[0], pixels[1], pixels[2])
    return (degrees, None) if math.isfinite(degrees) else (None, "degenerate-geometry")
