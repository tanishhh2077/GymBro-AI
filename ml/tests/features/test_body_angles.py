"""Generic joint-angle features for any exercise (feature set body-angles-2d v1).

Landmarks are placed by hand in a 1000x500 image so angles are easy to check:
a normalized offset of 0.1 in x is 100 px and 0.2 in y is 100 px.
"""
import math

import pytest

from gymbro_ml.contracts import PoseFrame, PoseTrace, Provenance
from gymbro_ml.features.body_angles import BODY_ANGLES_2D_V1, JOINT_TRIPLES, extract_body_angles
from gymbro_ml.features.serialize import features_to_json, parse_features

W, H = 1000, 500
LEFT = {"shoulder": 11, "elbow": 13, "wrist": 15, "hip": 23, "knee": 25, "ankle": 27, "foot": 31}
RIGHT = {"shoulder": 12, "elbow": 14, "wrist": 16, "hip": 24, "knee": 26, "ankle": 28, "foot": 32}


def frame(index, time, points, visibility=0.9, other_visibility=0.2):
    """33 landmarks; named left-side points at given pixel positions, rest low visibility."""
    lm = [(0.5, 0.5, 0.0, other_visibility)] * 33
    lm = list(lm)
    for name, (px, py) in points.items():
        lm[LEFT[name]] = (px / W, py / H, 0.0, visibility)
    return PoseFrame(index=index, time=time, landmarks=tuple(lm))


def trace(frames):
    return PoseTrace(recording_id="r", width=W, height=H, duration=10.0, target_fps=30.0,
                     provenance=Provenance("synthetic", "test"), frames=tuple(frames))


# A standing figure seen from the side, in pixels: straight leg and trunk on x=500,
# forearm pointing forward so the elbow is a right angle.
STANDING = {"shoulder": (500, 100), "elbow": (500, 200), "wrist": (600, 200),
            "hip": (500, 250), "knee": (500, 350), "ankle": (500, 450), "foot": (600, 450)}


def test_channels_and_hand_checked_angles():
    fs = extract_body_angles(trace([frame(0, 0.0, STANDING)]))
    assert fs.feature_set == "body-angles-2d" and fs.feature_version == 1
    assert fs.channels == ("elbow_angle_deg", "shoulder_angle_deg", "hip_angle_deg", "knee_angle_deg", "ankle_angle_deg")
    assert fs.side == "left"
    elbow, shoulder, hip, knee, ankle = fs.values[0]
    assert elbow == pytest.approx(90.0)      # upper arm down, forearm forward
    assert shoulder == pytest.approx(0.0)    # upper arm lies along the trunk
    assert hip == pytest.approx(180.0)       # trunk and thigh in one line
    assert knee == pytest.approx(180.0)      # straight leg
    assert ankle == pytest.approx(90.0)      # shin vertical, foot forward


def test_knee_angle_is_measured_in_pixels_not_normalized_coordinates():
    # Knee at (500, 350); thigh points to (400, 250) and shin to (600, 250), so the
    # pixel vectors (-100, -100) and (100, -100) are perpendicular: 90 degrees.
    # In normalized coordinates of this 2:1 image they are (-0.1, -0.2) and
    # (0.1, -0.2), whose angle is acos(0.03 / 0.05) = 53.13 degrees, so an
    # uncorrected implementation fails here.
    pose = dict(STANDING, hip=(400, 250), ankle=(600, 250))
    fs = extract_body_angles(trace([frame(0, 0.0, pose)]))
    assert fs.values[0][3] == pytest.approx(90.0)
    assert math.degrees(math.acos(0.03 / 0.05)) == pytest.approx(53.13, abs=0.01)


def test_missing_joint_masks_only_the_angles_that_need_it():
    lm = list(frame(0, 0.0, STANDING).landmarks)
    lm[LEFT["ankle"]] = (0.5, 0.9, 0.0, 0.1)  # below the visibility cutoff
    fs = extract_body_angles(trace([PoseFrame(0, 0.0, tuple(lm))]))
    assert fs.mask[0] == (True, True, True, False, False)  # knee and ankle need the ankle
    assert fs.values[0][3] is None and fs.values[0][4] is None


def test_no_pose_frames_stay_missing_and_dt_is_the_real_gap():
    fs = extract_body_angles(trace([frame(0, 0.0, STANDING), PoseFrame(1, 0.5, None), frame(2, 0.6, STANDING)]))
    assert fs.mask[1] == (False,) * 5 and fs.values[1] == (None,) * 5
    assert fs.dt == (None, 0.5, pytest.approx(0.1))


def test_side_is_chosen_by_visibility_and_can_be_forced():
    f = frame(0, 0.0, STANDING, visibility=0.6)
    lm = list(f.landmarks)
    for name, idx in RIGHT.items():
        px, py = STANDING[name]
        lm[idx] = (px / W, py / H, 0.0, 0.95)
    t = trace([PoseFrame(0, 0.0, tuple(lm))])
    assert extract_body_angles(t).side == "right"
    forced = extract_body_angles(t, side="left")
    assert forced.side == "left" and forced.side_selection == "explicit"


def test_every_angle_uses_three_landmarks_of_one_side():
    for side in ("left", "right"):
        for name, triple in JOINT_TRIPLES[side].items():
            assert len(set(triple)) == 3, name
            assert all((i % 2 == 1) == (side == "left") for i in triple), (side, name)


def test_round_trips_through_the_strict_features_file_format():
    fs = extract_body_angles(trace([frame(0, 0.0, STANDING), PoseFrame(1, 0.5, None)]))
    assert parse_features(features_to_json(fs), "x") == fs
    assert BODY_ANGLES_2D_V1.channel_units == ("degrees",) * 5
