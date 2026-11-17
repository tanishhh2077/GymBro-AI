"""Registry of versioned feature sets: channel names, order, units and meaning.

A consumer (baseline or model) indexes channels by name, and a learned model
also depends on their order, so a feature set's channels never change within a
version. Adding, removing, reordering or redefining a channel needs a new
version, and readers reject versions they do not know.
"""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class ChannelSpec:
    name: str
    unit: str
    description: str


@dataclass(frozen=True)
class FeatureSetSpec:
    name: str
    version: int
    channels: tuple[ChannelSpec, ...]

    @property
    def channel_names(self) -> tuple[str, ...]:
        return tuple(c.name for c in self.channels)

    @property
    def channel_units(self) -> tuple[str, ...]:
        return tuple(c.unit for c in self.channels)


BENCH_SIDE_2D_V1 = FeatureSetSpec(
    name="bench-side-2d",
    version=1,
    channels=(
        ChannelSpec(
            "elbow_angle_deg", "degrees",
            "Interior shoulder-elbow-wrist angle of one body side in image pixels, "
            "identical to the app's measureElbows. A projected 2D angle, not "
            "anatomical range of motion.",
        ),
        ChannelSpec(
            "wrist_height", "arm-lengths",
            "(shoulder_y_px - wrist_y_px) / arm_length_px. Positive means the wrist "
            "is above the shoulder in the image. Not corrected for perspective.",
        ),
        ChannelSpec(
            "elbow_height", "arm-lengths",
            "(shoulder_y_px - elbow_y_px) / arm_length_px. Positive means the elbow "
            "is above the shoulder in the image. Not corrected for perspective.",
        ),
    ),
)

# Angle name -> the three landmark names it is measured from (at the middle one).
BODY_ANGLE_TRIPLES: tuple[tuple[str, tuple[str, str, str]], ...] = (
    ("elbow", ("shoulder", "elbow", "wrist")),
    ("shoulder", ("elbow", "shoulder", "hip")),
    ("hip", ("shoulder", "hip", "knee")),
    ("knee", ("hip", "knee", "ankle")),
    ("ankle", ("knee", "ankle", "foot")),
)

# Exercise-agnostic: the exercise catalog names which angle is an exercise's main one.
BODY_ANGLES_2D_V1 = FeatureSetSpec(
    name="body-angles-2d",
    version=1,
    channels=tuple(
        ChannelSpec(
            f"{name}_angle_deg", "degrees",
            f"Interior {a}-{b}-{c} angle of one body side in image pixels. A projected 2D "
            "angle that depends on camera position, not anatomical range of motion.",
        )
        for name, (a, b, c) in BODY_ANGLE_TRIPLES
    ),
)

# Joints whose position is measured from the same side's hip, in this order.
BODY_POSE_JOINTS: tuple[str, ...] = ("shoulder", "elbow", "wrist", "knee", "ankle")

BODY_POSE_2D_V1 = FeatureSetSpec(
    name="body-pose-2d",
    version=1,
    channels=BODY_ANGLES_2D_V1.channels + tuple(
        ChannelSpec(
            f"{joint}_{axis}", "torso-lengths",
            f"Image {axis} of one side's {joint} minus that side's hip, in pixels divided by the clip's median "
            "shoulder-to-hip distance. x grows to the right, y downward. Not corrected for perspective.",
        )
        for joint in BODY_POSE_JOINTS for axis in ("x", "y")
    ) + tuple(
        ChannelSpec(
            f"hip_travel_{axis}", "torso-lengths",
            f"Image {axis} of one side's hip minus its median over the clip, in pixels divided by the clip's "
            "median shoulder-to-hip distance.",
        )
        for axis in ("x", "y")
    ),
)

FEATURE_SETS: dict[tuple[str, int], FeatureSetSpec] = {
    (BENCH_SIDE_2D_V1.name, BENCH_SIDE_2D_V1.version): BENCH_SIDE_2D_V1,
    (BODY_ANGLES_2D_V1.name, BODY_ANGLES_2D_V1.version): BODY_ANGLES_2D_V1,
    (BODY_POSE_2D_V1.name, BODY_POSE_2D_V1.version): BODY_POSE_2D_V1,
}


def feature_set_spec(name: str, version: int) -> FeatureSetSpec | None:
    return FEATURE_SETS.get((name, version))
