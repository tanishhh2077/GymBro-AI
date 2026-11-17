"""Joint angles plus joint positions (feature set body-pose-2d v1).

Same hand-placed 1000x500 figure as the body-angle tests. Positions are
measured from the hip in pixels and divided by the clip's median
shoulder-to-hip distance (150 px for the standing figure).
"""
import pytest

from gymbro_ml.contracts import PoseFrame
from gymbro_ml.features.body_angles import extract_body_angles
from gymbro_ml.features.body_pose import BODY_POSE_2D_V1, extract_body_pose
from gymbro_ml.features.serialize import features_to_json, parse_features

from .test_body_angles import STANDING, frame, trace


def value(fs, t, name):
    return fs.values[t][fs.channels.index(name)]


def test_channels_extend_the_body_angles_unchanged():
    tr = trace([frame(0, 0.0, STANDING)])
    fs, angles = extract_body_pose(tr), extract_body_angles(tr)
    assert fs.feature_set == "body-pose-2d" and fs.feature_version == 1
    assert fs.channels == BODY_POSE_2D_V1.channel_names and len(fs.channels) == 17
    assert fs.channels[:5] == angles.channels and fs.values[0][:5] == angles.values[0]
    assert fs.side == angles.side


def test_positions_are_hip_relative_in_torso_lengths():
    fs = extract_body_pose(trace([frame(0, 0.0, STANDING)]))
    assert value(fs, 0, "wrist_x") == pytest.approx(100 / 150)    # 100 px in front of the hip
    assert value(fs, 0, "wrist_y") == pytest.approx(-50 / 150)    # 50 px above it (image y grows downward)
    assert value(fs, 0, "ankle_y") == pytest.approx(200 / 150)
    assert value(fs, 0, "shoulder_x") == pytest.approx(0.0) and value(fs, 0, "shoulder_y") == pytest.approx(-1.0)
    assert fs.normalization["torsoPixels"] == pytest.approx(150.0) and fs.normalization["streamingCompatible"] is False


def test_hip_travel_is_measured_from_its_median_position():
    # A squat seen from the front barely changes the knee angle, but the hip drops.
    low = {k: (x, y + 75) if k in ("shoulder", "elbow", "wrist", "hip") else (x, y) for k, (x, y) in STANDING.items()}
    fs = extract_body_pose(trace([frame(0, 0.0, STANDING), frame(1, 0.1, STANDING), frame(2, 0.2, low)]))
    assert [value(fs, t, "hip_travel_y") for t in range(3)] == [pytest.approx(0.0), pytest.approx(0.0), pytest.approx(0.5)]
    assert value(fs, 2, "knee_y") == pytest.approx((350 - 325) / 150)


def test_missing_joints_mask_only_what_depends_on_them():
    no_wrist = {k: v for k, v in STANDING.items() if k != "wrist"}
    no_hip = {k: v for k, v in STANDING.items() if k != "hip"}
    fs = extract_body_pose(trace([frame(0, 0.0, STANDING), frame(1, 0.1, no_wrist), frame(2, 0.2, no_hip),
                                  PoseFrame(index=3, time=0.3, landmarks=None)]))
    assert value(fs, 1, "wrist_x") is None and value(fs, 1, "elbow_x") is not None
    assert all(v is None for v in fs.values[2][5:])               # every position needs the hip
    assert value(fs, 2, "elbow_angle_deg") is not None            # the elbow angle does not
    assert all(v is None for v in fs.values[3])
    assert fs.mask == tuple(tuple(v is not None for v in row) for row in fs.values)


def test_without_any_torso_length_positions_are_unavailable_not_guessed():
    no_shoulder = {k: v for k, v in STANDING.items() if k != "shoulder"}
    fs = extract_body_pose(trace([frame(0, 0.0, no_shoulder)]))
    assert all(v is None for v in fs.values[0][5:]) and fs.normalization["torsoPixels"] is None
    assert value(fs, 0, "knee_angle_deg") == pytest.approx(180.0)


def test_round_trips_through_the_feature_file_format():
    fs = extract_body_pose(trace([frame(0, 0.0, STANDING), frame(1, 0.1, STANDING)]))
    assert parse_features(features_to_json(fs), "features") == fs


def test_a_torso_seen_end_on_makes_positions_unavailable_instead_of_huge():
    # Shoulder 4 px from the hip in a 1000 px image: dividing by that would turn
    # an ordinary ankle offset into a value of 50 torso lengths.
    end_on = dict(STANDING, shoulder=(500, 246))
    fs = extract_body_pose(trace([frame(0, 0.0, end_on)]))
    assert all(v is None for v in fs.values[0][5:]) and fs.normalization["torsoPixels"] is None
    assert value(fs, 0, "knee_angle_deg") == pytest.approx(180.0)
