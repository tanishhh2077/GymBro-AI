import json

import pytest

from gymbro_ml.contracts import ContractError, write_json
from gymbro_ml.features.pose_trace import load_pose_trace, parse_pose_trace, pose_trace_to_json

from .helpers import landmarks, trace_obj


def test_parses_valid_trace_and_keeps_missing_pose_as_none():
    trace = parse_pose_trace(trace_obj(), "t.json")
    assert trace.recording_id == "syn-test"
    assert (trace.width, trace.height, trace.duration, trace.target_fps) == (1280, 720, 1.0, 30)
    assert trace.provenance.kind == "synthetic"
    assert len(trace.frames) == 2
    assert len(trace.frames[0].landmarks) == 33
    assert trace.frames[0].landmarks[0] == (0.5, 0.5, 0.0, 0.9)
    assert trace.frames[1].landmarks is None


def test_allows_unknown_visibility_and_slightly_outside_coordinates():
    # MediaPipe can place a joint just beyond the frame edge; the file keeps it
    # and feature extraction later reports it as outside the image.
    frames = [{"index": 0, "time": 0.0, "landmarks": landmarks({13: [1.02, -0.01, 0.1, None]})}]
    trace = parse_pose_trace(trace_obj(frames), "t.json")
    assert trace.frames[0].landmarks[13] == (1.02, -0.01, 0.1, None)


def test_round_trips_through_json(tmp_path):
    original = trace_obj()
    path = tmp_path / "trace.json"
    write_json(path, pose_trace_to_json(parse_pose_trace(original, "t.json")))
    again = load_pose_trace(path)
    assert pose_trace_to_json(again) == original


def test_load_rejects_invalid_json_file(tmp_path):
    path = tmp_path / "bad.json"
    path.write_text("{", encoding="utf-8")
    with pytest.raises(ContractError, match="invalid JSON"):
        load_pose_trace(path)


def _frame(**kw):
    frame = {"index": 0, "time": 0.0, "landmarks": landmarks()}
    frame.update(kw)
    return frame


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"format": "gymbro.features"}, "format must be 'gymbro.pose-trace'"),
        ({"version": 2}, "unsupported gymbro.pose-trace version 2"),
        # A 17-keypoint COCO trace must not be read with MediaPipe indices.
        ({"landmarkLayout": "coco-17"}, "landmarkLayout must be 'mediapipe-pose-33'"),
        ({"recordingId": ""}, "recordingId must be a non-empty string"),
        ({"width": 0}, "width must be a positive integer"),
        ({"width": 1280.5}, "width must be a positive integer"),
        ({"height": True}, "height must be a positive integer"),
        ({"duration": 0}, "duration must be a positive finite number"),
        ({"targetFps": -30}, "targetFps must be a positive finite number"),
        ({"provenance": {"kind": "scraped", "source": "x"}}, "provenance.kind must be one of"),
        ({"provenance": {"kind": "synthetic"}}, "provenance.source must be a non-empty string"),
        ({"frames": {}}, "frames must be a list"),
    ],
)
def test_rejects_bad_header(change, message):
    with pytest.raises(ContractError, match=message.replace("(", r"\(").replace(")", r"\)")):
        parse_pose_trace(trace_obj(**change), "t.json")


@pytest.mark.parametrize(
    ("frames", "where", "message"),
    [
        ([_frame(landmarks=landmarks()[:17])], "frames[0].landmarks", "expected 33 landmarks, got 17"),
        ([_frame(landmarks=landmarks({11: [0.5, 0.5, 0.0]}))], "frames[0].landmarks[11]",
         "expected [x, y, z, visibility]"),
        ([_frame(landmarks=landmarks({11: [0.5, "0.5", 0.0, 0.9]}))], "frames[0].landmarks[11]",
         "y must be a finite number"),
        ([_frame(landmarks=landmarks({11: [0.5, 0.5, None, 0.9]}))], "frames[0].landmarks[11]",
         "z must be a finite number"),
        ([_frame(landmarks=landmarks({12: [0.5, 0.5, 0.0, 1.5]}))], "frames[0].landmarks[12]",
         "visibility must be null or a number in [0, 1]"),
        ([_frame(landmarks=landmarks({12: [0.5, 0.5, 0.0, -0.1]}))], "frames[0].landmarks[12]",
         "visibility must be null or a number in [0, 1]"),
        ([_frame(index=-1)], "frames[0].index", "non-negative integer"),
        ([_frame(time=-0.1)], "frames[0].time", "within [0, duration 1.0]"),
        ([_frame(time=1.5)], "frames[0].time", "within [0, duration 1.0]"),
        ([_frame(), _frame(index=0, time=0.5)], "frames[1].index", "strictly increase"),
        ([_frame(), _frame(index=1, time=0.0)], "frames[1].time", "strictly increase"),
        ([_frame(landmarks="none")], "frames[0].landmarks", "must be null or a list"),
        (["frame"], "frames[0]", "expected an object"),
    ],
)
def test_rejects_bad_frames(frames, where, message):
    with pytest.raises(ContractError) as info:
        parse_pose_trace(trace_obj(frames), "t.json")
    assert info.value.where == f"t.json: {where}"
    assert message in info.value.detail


def test_rejects_non_finite_number_written_by_a_lenient_writer(tmp_path):
    # Python's json module would happily write NaN; the reader must refuse it.
    obj = trace_obj([_frame(landmarks=landmarks({11: [float("nan"), 0.5, 0.0, 0.9]}))])
    path = tmp_path / "nan.json"
    path.write_text(json.dumps(obj), encoding="utf-8")
    with pytest.raises(ContractError, match="NaN"):
        load_pose_trace(path)
    with pytest.raises(ContractError, match="x must be a finite number"):
        parse_pose_trace(obj, "t.json")


@pytest.mark.parametrize("consent", [None, "", "  "])
def test_consented_private_trace_needs_a_consent_record(consent):
    prov = {"kind": "consented-private", "source": "study"}
    if consent is not None:
        prov["consentRef"] = consent
    with pytest.raises(ContractError, match="consentRef"):
        parse_pose_trace(trace_obj(provenance=prov), "t.json")


def test_consented_private_trace_with_a_consent_record_parses():
    prov = {"kind": "consented-private", "source": "study", "consentRef": "c-1"}
    assert parse_pose_trace(trace_obj(provenance=prov), "t.json").provenance.consent_ref == "c-1"
