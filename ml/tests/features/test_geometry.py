"""Hand-checked cases for the Python mirror of the app's measureElbows.

Every image below is 1280 x 720 pixels, so a normalized x step of 1/1280 is one
pixel horizontally and a y step of 1/720 is one pixel vertically. The chosen
coordinates are exact binary fractions (for example 550/1280 = 0.4296875), so
pixel positions are exact and the expected angles follow from plain geometry.
"""
import math

import pytest

from gymbro_ml.features.geometry import ARM_JOINTS, REASONS, measure_elbow

from .helpers import landmarks

W, H = 1280, 720
LS, LE, LW = 11, 13, 15  # subject's left shoulder, elbow, wrist
RS, RE, RW = 12, 14, 16


def arm(shoulder, elbow, wrist, vis=(0.9, 0.9, 0.9), side="left"):
    s, e, w = ARM_JOINTS[side]
    return landmarks({
        s: [*shoulder, 0.0, vis[0]], e: [*elbow, 0.0, vis[1]], w: [*wrist, 0.0, vis[2]],
    })


def test_joint_indices_follow_mediapipe_subject_sides():
    # MediaPipe "left" means the lifter's own left arm, not the left of the image.
    assert ARM_JOINTS == {"left": (LS, LE, LW), "right": (RS, RE, RW)}
    assert REASONS == ("no-pose", "missing-joint", "invalid-coordinate", "outside-image",
                       "unknown-visibility", "low-visibility", "degenerate-geometry")


def test_right_angle_in_pixels_is_not_right_in_normalized_units():
    # Elbow at pixel (640, 360); shoulder 90 px left and 90 px up at (550, 270);
    # wrist 90 px right and 90 px up at (730, 270). The two pixel vectors
    # (-90, -90) and (90, -90) have dot product 0, so the angle is 90 degrees.
    pts = [(550 / W, 270 / H), (640 / W, 360 / H), (730 / W, 270 / H)]
    degrees, reason = measure_elbow(arm(*pts), "left", W, H, 0.5)
    assert reason is None
    assert degrees == pytest.approx(90.0, abs=1e-9)
    # Measured directly on normalized fractions the same points give
    # 2 * atan(0.0703125 / 0.125) = 58.7155 degrees, which is why the app scales
    # to pixels first.
    naive = 2 * math.degrees(math.atan(0.0703125 / 0.125))
    assert naive == pytest.approx(58.7155, abs=1e-4)


def test_straight_arm_is_180_and_forty_five_degree_bend():
    straight = arm((0.25, 0.5), (0.5, 0.5), (0.75, 0.5))
    assert measure_elbow(straight, "left", W, H, 0.5) == (pytest.approx(180.0, abs=1e-9), None)
    # Shoulder 90 px straight up from the elbow, wrist 90 px right and 90 px up:
    # vectors (0, -90) and (90, -90) meet at 45 degrees.
    bent = arm((640 / W, 270 / H), (640 / W, 360 / H), (730 / W, 270 / H), side="right")
    assert measure_elbow(bent, "right", W, H, 0.5) == (pytest.approx(45.0, abs=1e-9), None)
    # The other side still holds filler landmarks that all sit at one point.
    assert measure_elbow(bent, "left", W, H, 0.5) == (None, "degenerate-geometry")


def test_depth_z_is_ignored():
    pts = arm((0.25, 0.5), (0.5, 0.5), (0.75, 0.5))
    pts[LS][2], pts[LW][2] = -3.0, 7.0
    assert measure_elbow(pts, "left", W, H, 0.5)[0] == pytest.approx(180.0, abs=1e-9)


def test_reason_codes():
    good = ((0.25, 0.5), (0.5, 0.5), (0.75, 0.5))
    assert measure_elbow(None, "left", W, H, 0.5) == (None, "no-pose")
    short = arm(*good)[:14]  # wrist index 15 missing
    assert measure_elbow(short, "left", W, H, 0.5) == (None, "missing-joint")
    holes = arm(*good)
    holes[LE] = None
    assert measure_elbow(holes, "left", W, H, 0.5) == (None, "missing-joint")
    bad = arm(*good)
    bad[LE][0] = float("nan")
    assert measure_elbow(bad, "left", W, H, 0.5) == (None, "invalid-coordinate")
    bad[LE][0] = None
    assert measure_elbow(bad, "left", W, H, 0.5) == (None, "invalid-coordinate")
    assert measure_elbow(arm((1.01, 0.5), good[1], good[2]), "left", W, H, 0.5) == (None, "outside-image")
    assert measure_elbow(arm((0.25, -0.001), good[1], good[2]), "left", W, H, 0.5) == (None, "outside-image")
    assert measure_elbow(arm(*good, vis=(0.9, None, 0.9)), "left", W, H, 0.5) == (None, "unknown-visibility")
    # Out-of-range visibility is "unknown" in the app, not clamped.
    assert measure_elbow(arm(*good, vis=(0.9, 1.5, 0.9)), "left", W, H, 0.5) == (None, "unknown-visibility")
    assert measure_elbow(arm(*good, vis=(0.9, 0.9, 0.49)), "left", W, H, 0.5) == (None, "low-visibility")
    same = arm((0.5, 0.5), (0.5, 0.5), (0.75, 0.5))
    assert measure_elbow(same, "left", W, H, 0.5) == (None, "degenerate-geometry")


def test_boundaries_are_inclusive():
    # Coordinates exactly 0 or 1 are inside; visibility equal to the cutoff passes.
    edge = arm((0.0, 0.0), (0.5, 0.0), (1.0, 1.0), vis=(0.5, 0.5, 0.5))
    degrees, reason = measure_elbow(edge, "left", W, H, 0.5)
    assert reason is None and degrees is not None


def test_checks_run_joint_by_joint_in_app_order():
    # The shoulder is checked fully before the elbow, so a low-visibility
    # shoulder wins over an outside-image elbow.
    pts = arm((0.25, 0.5), (1.2, 0.5), (0.75, 0.5), vis=(0.1, 0.9, 0.9))
    assert measure_elbow(pts, "left", W, H, 0.5) == (None, "low-visibility")
    # Within one joint, outside-image is checked before visibility.
    pts = arm((0.25, 0.5), (1.2, 0.5), (0.75, 0.5), vis=(0.9, None, 0.9))
    assert measure_elbow(pts, "left", W, H, 0.5) == (None, "outside-image")


@pytest.mark.parametrize(
    ("side", "width", "height", "cutoff"),
    [("top", W, H, 0.5), ("left", 0, H, 0.5), ("left", W, 720.0, 0.5),
     ("left", W, H, 1.5), ("left", W, H, float("nan"))],
)
def test_rejects_invalid_parameters(side, width, height, cutoff):
    with pytest.raises(ValueError):
        measure_elbow(arm((0.25, 0.5), (0.5, 0.5), (0.75, 0.5)), side, width, height, cutoff)
