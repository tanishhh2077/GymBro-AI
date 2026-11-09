"""The app's pose-trace export is read by the strict offline parser unchanged.

`ml/fixtures/app/pose-trace-golden.json` is written byte for byte by
`src/core/poseTraceExport.test.ts` (traceToText) from a small synthetic
PoseResult; it contains no person's data. Because the exporter always labels
its output consented-private, the fixture's IDs say "synthetic" explicitly.

The four frames of the 1280 x 720 trace (subject's left arm; the right arm has
visibility 0.2 so automatic side selection picks the left):

0. shoulder (550,270), elbow (640,360), wrist (730,270) px, visibility 0.9:
   a 90 degree pixel angle; every channel observed.
1. no pose: every channel masked.
2. same positions, elbow visibility missing: the angle and elbow height are
   masked (unknown visibility); wrist height needs only shoulder and wrist.
3. wrist at x = 1296/1280 = 1.0125, just outside the image: the angle and
   wrist height are masked; elbow height is observed.

Only frame 0 has all three joints usable, so the arm length is its
|shoulder-elbow| + |elbow-wrist| = 2 * 90 * sqrt(2) px. The wrist is level with
the shoulder (height 0) and the elbow 90 px below it (height -90 px / arm length).
"""
import math
from pathlib import Path

import pytest

from gymbro_ml.contracts import load_json
from gymbro_ml.features.extract import extract_features
from gymbro_ml.features.pose_trace import load_pose_trace, parse_pose_trace

GOLDEN = Path(__file__).resolve().parents[2] / "fixtures" / "app" / "pose-trace-golden.json"


def test_strict_parser_accepts_the_app_export():
    trace = load_pose_trace(GOLDEN)
    assert trace.recording_id == "synthetic-app-golden-1"
    assert (trace.width, trace.height, trace.duration, trace.target_fps) == (1280, 720, 0.2, 30)
    assert trace.provenance.kind == "consented-private"
    assert trace.provenance.consent_ref == "synthetic-fixture-no-real-consent"
    assert "MediaPipe Tasks Vision 0.10.35" in trace.provenance.source
    assert [f.index for f in trace.frames] == [0, 1, 2, 3]
    assert [f.time for f in trace.frames] == [0, 1 / 30, 2 / 30, 0.1]
    assert trace.frames[1].landmarks is None
    assert trace.frames[2].landmarks[13][3] is None
    assert trace.frames[3].landmarks[15][0] == 1.0125


def test_features_from_the_app_export_have_the_expected_masks():
    seq = extract_features(load_pose_trace(GOLDEN))
    assert seq.side == "left"
    assert seq.mask == (
        (True, True, True),
        (False, False, False),
        (False, True, False),
        (False, False, True),
    )
    arm = 2 * 90 * math.sqrt(2)
    assert seq.normalization["armLengthPx"] == pytest.approx(arm, abs=1e-9)
    assert seq.normalization["validFrameCount"] == 1
    assert seq.values[0] == pytest.approx((90.0, 0.0, -90 / arm), abs=1e-9)
    assert seq.values[2][1] == pytest.approx(0.0, abs=1e-9)
    assert seq.values[3][2] == pytest.approx(-90 / arm, abs=1e-9)
    assert seq.dt[1:] == pytest.approx((1 / 30, 1 / 30, 0.1 - 2 / 30), abs=1e-12)


def test_the_export_without_a_consent_reference_would_be_refused():
    # The app refuses to write this case; the reader refuses it too.
    obj = load_json(GOLDEN)
    obj["provenance"]["consentRef"] = " "
    with pytest.raises(ValueError, match="consentRef"):
        parse_pose_trace(obj, "golden")
