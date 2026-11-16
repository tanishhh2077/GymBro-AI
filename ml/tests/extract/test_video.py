"""Offline extraction checks: first-party black pixels only, never people."""
import hashlib
import os
from contextlib import contextmanager
from fractions import Fraction
from pathlib import Path

import pytest

pytest.importorskip("mediapipe")
av = pytest.importorskip("av")
np = pytest.importorskip("numpy")

from gymbro_ml import __main__ as cli
from gymbro_ml.contracts import ContractError, Provenance, write_json
from gymbro_ml.features.extract import extract_features
from gymbro_ml.features.pose_trace import load_pose_trace, pose_trace_to_json

ROOT = Path(__file__).resolve().parents[3]
SYNTHETIC = Provenance("synthetic", "first-party black pattern")


@pytest.fixture
def pattern():
    path = ROOT / "tests/fixtures/no-person.mp4"
    assert path.is_file() and not path.is_symlink()
    assert path.stat().st_size == 4890
    assert hashlib.sha256(path.read_bytes()).hexdigest() == "1c2088bb6706fd6e4594d3951f8187a2c7cedacedf321628fce539193773b802"
    return path


def extract(path, **kwargs):
    from gymbro_ml.extract.video import extract_pose_trace

    return extract_pose_trace(path, recording_id="syn-extract", provenance=SYNTHETIC, **kwargs)


def make_clip(path, *, times=(0, 1, 2), width=32, height=32, rate=1):
    # The wheel's encoder generates only black pixels, with explicit PTS.
    with av.open(str(path), "w") as container:
        stream = container.add_stream("libx264", rate=rate)
        stream.width, stream.height, stream.pix_fmt = width, height, "yuv420p"
        stream.codec_context.max_b_frames = 0
        stream.time_base = Fraction(1, 1000)
        for time in times:
            frame = av.VideoFrame.from_ndarray(np.zeros((height, width, 3), dtype=np.uint8), format="rgb24")
            frame.pts, frame.time_base = round(time * 1000), Fraction(1, 1000)
            for packet in stream.encode(frame):
                container.mux(packet)
        for packet in stream.encode():
            container.mux(packet)


def test_real_model_no_person_round_trip_and_features(pattern, tmp_path):
    trace = extract(pattern)
    assert (trace.width, trace.height, trace.duration, trace.target_fps) == (320, 180, 4, 30)
    assert len(trace.frames) == 120
    assert all(f.landmarks is None for f in trace.frames)
    times = [f.time for f in trace.frames]
    assert all(0 <= t <= trace.duration for t in times)
    assert all(a < b for a, b in zip(times, times[1:]))
    assert "mediapipe Python 0.10.35" in trace.provenance.source
    assert "public/models/pose_landmarker_full.task" in trace.provenance.source
    out = tmp_path / "trace.json"
    write_json(out, pose_trace_to_json(trace))
    assert load_pose_trace(out) == trace
    features = extract_features(trace)
    assert features.times == tuple(times)
    assert all(not any(mask) for mask in features.mask)
    assert "world" not in out.read_text()


@pytest.mark.parametrize("fps", [0, -1, float("nan"), float("inf"), True, 31])
def test_bad_target_fps(pattern, fps):
    with pytest.raises(ContractError, match="target_fps"):
        extract(pattern, target_fps=fps)


def test_missing_file(tmp_path):
    with pytest.raises(ContractError, match="file"):
        extract(tmp_path / "missing.mp4")


@pytest.mark.parametrize("content", [b"", b"not a video"])
def test_empty_corrupt_file(tmp_path, content):
    path = tmp_path / "bad.mp4"
    path.write_bytes(content)
    with pytest.raises(ContractError):
        extract(path)


def test_duration_limit(tmp_path):
    path = tmp_path / "long.mp4"
    make_clip(path, times=(0, 30, 60))
    with pytest.raises(ContractError, match="duration"):
        extract(path)


@pytest.mark.parametrize("width,height", [(1922, 2), (1920, 1082)])
def test_dimension_limits(tmp_path, width, height):
    path = tmp_path / "large.mp4"
    make_clip(path, times=(0,), width=width, height=height)
    with pytest.raises(ContractError, match="dimensions"):
        extract(path)


def test_actual_irregular_timestamps_and_no_duplicated_frames(tmp_path):
    path = tmp_path / "uneven.mp4"
    make_clip(path, times=(0, 0.1, 0.4, 0.9), rate=10)
    with av.open(str(path)) as container:
        expected = [float(f.pts * f.time_base) for f in container.decode(video=0)]
    trace = extract(path)
    assert [f.time for f in trace.frames] == expected
    assert all(f.landmarks is None for f in trace.frames)


def test_cli_round_trip(pattern, tmp_path):
    out = tmp_path / "cli.json"
    assert cli.main(["extract-pose", str(pattern), "--out", str(out), "--recording-id", "syn-cli",
                     "--provenance-kind", "synthetic", "--source", "first-party black pattern"]) == 0
    assert load_pose_trace(out).recording_id == "syn-cli"


def test_consent_required_before_decoding(pattern):
    from gymbro_ml.extract.video import extract_pose_trace

    with pytest.raises(ContractError, match="consentRef"):
        extract_pose_trace(pattern, recording_id="syn-consent", provenance=Provenance("consented-private", "test"))


@pytest.mark.parametrize("kind", ["public-licensed", "consented-private"])
def test_cli_human_output_cannot_target_tracked_directory(pattern, capsys, kind):
    out = ROOT / "ml/forbidden-extract.json"
    assert cli.main(["extract-pose", str(pattern), "--out", str(out), "--recording-id", "syn-privacy",
                     "--provenance-kind", kind, "--source", "synthetic privacy test",
                     "--consent-ref", "synthetic-test-only"]) == 2
    assert "could be committed" in capsys.readouterr().err
    assert not out.exists()


def test_cli_requires_consent(pattern, tmp_path, capsys):
    out = tmp_path / "no-consent.json"
    assert cli.main(["extract-pose", str(pattern), "--out", str(out), "--recording-id", "syn-consent",
                     "--provenance-kind", "consented-private", "--source", "synthetic consent test"]) == 2
    assert "consentRef" in capsys.readouterr().err
    assert not out.exists()


@pytest.mark.parametrize("failure", [None, "initialize", "inference"])
def test_resource_release_on_success_and_model_failures(pattern, monkeypatch, failure):
    import mediapipe as mp

    opened = av.open
    create = mp.tasks.vision.PoseLandmarker.create_from_options
    closed = []

    @contextmanager
    def decoder(*args, **kwargs):
        with opened(*args, **kwargs) as container:
            try:
                yield container
            finally:
                closed.append("decoder")

    @contextmanager
    def model(options):
        if failure == "initialize":
            raise RuntimeError("injected model initialization failure")
        with create(options) as landmarker:
            if failure == "inference":
                def fail(*args):
                    raise RuntimeError("injected inference failure")
                monkeypatch.setattr(landmarker, "detect_for_video", fail)
            try:
                yield landmarker
            finally:
                closed.append("model")

    monkeypatch.setattr(av, "open", decoder)
    monkeypatch.setattr(mp.tasks.vision.PoseLandmarker, "create_from_options", model)
    if failure:
        with pytest.raises(ContractError, match="cannot decode"):
            extract(pattern, target_fps=1)
    else:
        assert len(extract(pattern, target_fps=1).frames) == 4
    assert closed == (["decoder"] if failure == "initialize" else ["model", "decoder"])


def test_file_size_limit(tmp_path):
    path = tmp_path / "huge.mp4"
    with path.open("wb") as file:
        file.truncate(104_857_601)
    with pytest.raises(ContractError, match="bytes"):
        extract(path)


def test_non_mp4_rejected(pattern, tmp_path):
    path = tmp_path / "pattern.avi"
    path.write_bytes(pattern.read_bytes())
    with pytest.raises(ContractError, match="mp4"):
        extract(path)


@pytest.mark.parametrize("alias", ["same-path", "hardlink"])
def test_cli_preserves_source_when_output_identifies_same_file(pattern, tmp_path, capsys, alias):
    source = tmp_path / "source.mp4"
    original = pattern.read_bytes()
    source.write_bytes(original)
    out = source
    if alias == "hardlink":
        out = tmp_path / "alias.json"
        try:
            os.link(source, out)
        except OSError:
            pytest.skip("hardlinks unavailable on this filesystem")
    assert cli.main(["extract-pose", str(source), "--out", str(out), "--recording-id", "syn-preserve",
                     "--provenance-kind", "synthetic", "--source", "first-party black pattern"]) == 2
    assert "source video" in capsys.readouterr().err
    assert source.read_bytes() == original
    assert out.read_bytes() == original
