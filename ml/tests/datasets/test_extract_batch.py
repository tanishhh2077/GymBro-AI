"""Batch extraction over a folder: uses only the first-party synthetic fixture."""
import shutil
from pathlib import Path

import pytest

pytest.importorskip("mediapipe")
pytest.importorskip("av")

from gymbro_ml.contracts import load_json  # noqa: E402
from gymbro_ml.datasets.extract_batch import run  # noqa: E402
from gymbro_ml.features.pose_trace import load_pose_trace  # noqa: E402

FIXTURE = Path(__file__).resolve().parents[3] / "tests" / "fixtures" / "no-person.mp4"


def test_batch_writes_traces_and_an_index_and_reports_bad_files(tmp_path):
    videos = tmp_path / "videos"
    videos.mkdir()
    shutil.copy(FIXTURE, videos / "clip-a.mp4")
    (videos / "broken.mp4").write_bytes(b"not a video")
    index = run(videos, tmp_path / "out", "synthetic", "first-party pattern fixture", None, workers=1, target_fps=10)

    by_name = {e["video"]: e for e in index["videos"]}
    assert by_name["clip-a.mp4"]["status"] == "ok"
    assert by_name["clip-a.mp4"]["nativeFps"] > 0 and by_name["clip-a.mp4"]["nativeFrames"] > 0
    # A corrupt file is reported with a reason; it does not stop the batch.
    assert by_name["broken.mp4"]["status"] in ("skipped", "failed") and by_name["broken.mp4"]["reason"]
    assert not (tmp_path / "out" / "broken.json").exists()

    trace = load_pose_trace(tmp_path / "out" / "clip-a.json")
    assert trace.recording_id == "clip-a" and trace.frames and all(f.landmarks is None for f in trace.frames)
    assert load_json(tmp_path / "out" / "index.json") == index


def test_rerun_keeps_existing_traces(tmp_path):
    videos = tmp_path / "videos"
    videos.mkdir()
    shutil.copy(FIXTURE, videos / "clip-a.mp4")
    run(videos, tmp_path / "out", "synthetic", "fixture", None, workers=1, target_fps=10)
    target = tmp_path / "out" / "clip-a.json"
    before = target.stat().st_mtime_ns
    run(videos, tmp_path / "out", "synthetic", "fixture", None, workers=1, target_fps=10)
    assert target.stat().st_mtime_ns == before


def test_leaves_no_partial_files_behind(tmp_path):
    videos = tmp_path / "videos"
    videos.mkdir()
    shutil.copy(FIXTURE, videos / "clip-a.mp4")
    run(videos, tmp_path / "out", "synthetic", "fixture", None, workers=1, target_fps=10)
    assert sorted(p.name for p in (tmp_path / "out").iterdir()) == ["clip-a.json", "index.json"]
