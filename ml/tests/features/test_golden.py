"""Golden fixtures shared with the app (elbow parity) and a feature regression lock.

`elbow-parity-v1.json` is also read by `src/core/elbowAngles.parity.test.ts`, so
the Python mirror and the app's measureElbows are held to the same hand-derived
answers. The derivation of each expected value is stored next to it as `note`.
"""
from pathlib import Path

import pytest

from gymbro_ml.contracts import load_json, write_json
from gymbro_ml.features.extract import extract_features
from gymbro_ml.features.geometry import measure_elbow
from gymbro_ml.features.pose_trace import parse_pose_trace
from gymbro_ml.features.serialize import features_to_json, parse_features

GOLDEN = Path(__file__).resolve().parents[2] / "fixtures" / "golden"
TOLERANCE = 1e-9


def _matches(got, want):
    degrees, reason = got
    assert reason == want["reason"], want["note"]
    if want["degrees"] is None:
        assert degrees is None, want["note"]
    else:
        assert degrees == pytest.approx(want["degrees"], abs=TOLERANCE), want["note"]


def test_elbow_parity_golden_per_frame():
    golden = load_json(GOLDEN / "elbow-parity-v1.json")
    assert (golden["format"], golden["version"]) == ("gymbro.golden.elbow-parity", 1)
    trace = parse_pose_trace(golden["trace"], "golden.trace")
    # Non-square on purpose: a square image would hide a missing aspect correction.
    assert trace.width != trace.height
    cutoff = golden["minVisibility"]
    assert len(golden["expected"]) == len(trace.frames)
    reasons = set()
    for frame, want in zip(trace.frames, golden["expected"]):
        assert want["index"] == frame.index
        for side in ("left", "right"):
            _matches(measure_elbow(frame.landmarks, side, trace.width, trace.height, cutoff), want[side])
            reasons.add(want[side]["reason"])
    for case in golden["directCases"]:
        got = measure_elbow(case["landmarks"], case["side"], golden["directWidth"], golden["directHeight"], cutoff)
        _matches(got, case["expected"])
        reasons.add(case["expected"]["reason"])
    # Every reason code and a usable result are covered.
    assert reasons == {None, "no-pose", "missing-joint", "invalid-coordinate", "outside-image",
                       "unknown-visibility", "low-visibility", "degenerate-geometry"}


@pytest.mark.parametrize("side", ["left", "right"])
def test_feature_elbow_channel_matches_parity_golden(side):
    golden = load_json(GOLDEN / "elbow-parity-v1.json")
    seq = extract_features(parse_pose_trace(golden["trace"], "golden.trace"), side=side,
                           min_visibility=golden["minVisibility"])
    channel = seq.channels.index("elbow_angle_deg")
    for row, mask, want in zip(seq.values, seq.mask, golden["expected"]):
        assert mask[channel] is (want[side]["degrees"] is not None)
        _matches((row[channel], want[side]["reason"] if row[channel] is None else None), want[side])


def test_feature_golden_reproduces_byte_for_byte(tmp_path):
    path = GOLDEN / "features-bench-side-2d-v1.json"
    golden = load_json(path)
    assert (golden["format"], golden["version"]) == ("gymbro.golden.features", 1)
    options = golden["options"]
    seq = extract_features(parse_pose_trace(golden["input"], "golden.input"),
                           side=options["side"], min_visibility=options["minVisibility"])
    rebuilt = dict(golden, expected=features_to_json(seq))
    out = tmp_path / "again.json"
    write_json(out, rebuilt)
    assert out.read_bytes() == path.read_bytes()
    # The stored output is itself a valid features file.
    assert parse_features(golden["expected"], "golden.expected") == seq


def test_feature_golden_agrees_with_hand_derivation():
    # Same five frames as test_extract.five_frame_trace: arm lengths 210, 210,
    # 160 px give a median of 210; frame A's wrist is 120 px below the shoulder.
    expected = load_json(GOLDEN / "features-bench-side-2d-v1.json")["expected"]
    assert expected["side"] == "left"
    assert expected["normalization"]["armLengthPx"] == pytest.approx(210.0, abs=1e-12)
    assert expected["values"][0] == pytest.approx([90.0, -120 / 210, -120 / 210], abs=1e-12)
    assert expected["values"][3] == [None, None, None]
    assert expected["dt"] == [None, 0.25, 0.25, 0.5, 0.125]
