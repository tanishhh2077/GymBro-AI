"""Hand-checked feature extraction on a tiny synthetic 1280 x 720 trace.

Positions are written in pixels and divided by the image size, so the
expected pixel geometry can be read straight off each frame.
"""
import pytest

from gymbro_ml.features.extract import extract_features
from gymbro_ml.features.feature_sets import BENCH_SIDE_2D_V1
from gymbro_ml.features.pose_trace import parse_pose_trace

from .helpers import landmarks, trace_obj

W, H = 1280, 720
L = (11, 13, 15)
R = (12, 14, 16)


def px(x, y, vis=0.9):
    return [x / W, y / H, 0.0, vis]


def frame(index, time, left=None, right=None, pose=True):
    if not pose:
        return {"index": index, "time": time, "landmarks": None}
    overrides = {}
    for joints, points in ((L, left), (R, right)):
        for joint, point in zip(joints, points or ()):
            overrides[joint] = point
    return {"index": index, "time": time, "landmarks": landmarks(overrides)}


# The right arm is present but barely visible in every frame with a pose.
DIM_RIGHT = [px(800, 360, 0.1), px(800, 480, 0.1), px(890, 480, 0.1)]


def five_frame_trace():
    # Shoulder stays at pixel (400, 360).
    # A: elbow 120 px below the shoulder, wrist 90 px right of the elbow.
    #    Arm length 120 + 90 = 210 px; angle between (0,-120) and (90,0) = 90.
    # B: arm straight up: elbow 105 px above, wrist 210 px above. Length 210; 180.
    # C: elbow 100 px right, wrist 60 px above the elbow. Length 160; 90.
    # D: no pose.
    # E: elbow 105 px below; wrist visibility 0.2 (below the 0.5 cutoff), so
    #    this frame cannot contribute an arm length.
    # Valid arm lengths are 210, 210, 160, so the per-recording median is 210.
    frames = [
        frame(0, 0.0, [px(400, 360), px(400, 480), px(490, 480)], DIM_RIGHT),
        frame(1, 0.25, [px(400, 360), px(400, 255), px(400, 150)], DIM_RIGHT),
        frame(2, 0.5, [px(400, 360), px(500, 360), px(500, 300)], DIM_RIGHT),
        frame(3, 1.0, pose=False),
        frame(4, 1.125, [px(400, 360), px(400, 465), px(400, 600, 0.2)], DIM_RIGHT),
    ]
    return parse_pose_trace(trace_obj(frames, duration=2.0), "t.json")


def test_channel_order_is_fixed():
    assert BENCH_SIDE_2D_V1.channel_names == ("elbow_angle_deg", "wrist_height", "elbow_height")
    assert BENCH_SIDE_2D_V1.channel_units == ("degrees", "arm-lengths", "arm-lengths")


def test_auto_side_values_masks_and_actual_time_deltas():
    seq = extract_features(five_frame_trace())
    assert (seq.feature_set, seq.feature_version) == ("bench-side-2d", 1)
    assert seq.channels == BENCH_SIDE_2D_V1.channel_names
    assert seq.recording_id == "syn-test"
    # Left visibilities pooled over pose frames: eleven 0.9 values and one 0.2,
    # median 0.9; right: all 0.1. The left side wins.
    assert seq.side == "left"
    assert seq.side_selection == "auto:max-median-visibility"
    assert seq.normalization["sideScores"] == {"left": 0.9, "right": 0.1}
    assert seq.times == (0.0, 0.25, 0.5, 1.0, 1.125)
    # Real gaps, not 1/targetFps (= 0.0333 s).
    assert seq.dt == (None, 0.25, 0.25, 0.5, 0.125)

    expected = [
        (90.0, -120 / 210, -120 / 210),  # A: wrist and elbow 120 px below shoulder
        (180.0, 210 / 210, 105 / 210),   # B: wrist 210 px, elbow 105 px above
        (90.0, 60 / 210, 0.0),           # C: wrist 60 px above; elbow level
        (None, None, None),              # D: no pose
        (None, None, -105 / 210),        # E: wrist not visible enough
    ]
    for got, want in zip(seq.values, expected):
        assert got == pytest.approx(want, abs=1e-12)
    assert seq.mask == tuple(tuple(v is not None for v in row) for row in expected)

    norm = seq.normalization
    assert norm["scheme"] == "per-recording-median-arm-length"
    assert norm["status"] == "ok"
    assert norm["armLengthPx"] == pytest.approx(210.0, abs=1e-12)
    assert norm["validFrameCount"] == 3
    assert norm["minVisibility"] == 0.5
    assert norm["streamingCompatible"] is False


def test_explicit_side_without_any_valid_arm_masks_heights_instead_of_defaulting():
    seq = extract_features(five_frame_trace(), side="right")
    assert (seq.side, seq.side_selection) == ("right", "explicit")
    assert seq.normalization["status"] == "unavailable"
    assert seq.normalization["armLengthPx"] is None
    assert seq.normalization["validFrameCount"] == 0
    assert all(v == (None, None, None) for v in seq.values)
    assert all(m == (False, False, False) for m in seq.mask)


def test_visibility_tie_picks_left_and_no_pose_trace_still_has_a_side():
    symmetric = [frame(0, 0.0, [px(400, 360), px(400, 480), px(490, 480)],
                       [px(800, 360), px(800, 480), px(890, 480)])]
    seq = extract_features(parse_pose_trace(trace_obj(symmetric), "t.json"))
    assert seq.side == "left"
    empty = extract_features(parse_pose_trace(trace_obj([frame(0, 0.0, pose=False)]), "t.json"))
    assert empty.side == "left"
    assert empty.normalization["sideScores"] == {"left": None, "right": None}
    assert empty.values == ((None, None, None),) and empty.dt == (None,)


def test_height_channels_apply_the_same_joint_rules_as_the_elbow():
    # Wrist just outside the right image edge, elbow visibility unknown.
    # Frame 0 provides the arm length (210 px) and frame 1 is the test.
    frames = [
        frame(0, 0.0, [px(400, 360), px(400, 480), px(490, 480)]),
        frame(1, 0.5, [px(400, 360), [400 / W, 480 / H, 0.0, None], [1.01, 0.5, 0.0, 0.9]]),
    ]
    seq = extract_features(parse_pose_trace(trace_obj(frames), "t.json"), side="left")
    assert seq.values[1] == (None, None, None)
    assert seq.mask[1] == (False, False, False)


def test_lower_cutoff_admits_the_dim_wrist():
    seq = extract_features(five_frame_trace(), side="left", min_visibility=0.1)
    # Frame E becomes valid: arm 105 + 135 = 240 px; lengths 210, 210, 160, 240
    # have median (210 + 210) / 2 = 210. Wrist 240 px below the shoulder.
    assert seq.normalization["validFrameCount"] == 4
    assert seq.values[4] == pytest.approx((180.0, -240 / 210, -105 / 210), abs=1e-12)


@pytest.mark.parametrize("kwargs", [{"side": "both"}, {"min_visibility": -0.1}, {"min_visibility": True}])
def test_rejects_invalid_options(kwargs):
    with pytest.raises(ValueError):
        extract_features(five_frame_trace(), **kwargs)
