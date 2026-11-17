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


def test_a_crashing_extraction_fails_only_its_own_video(tmp_path):
    # A native crash in the pose library or decoder kills its process. The batch
    # must record that video as failed and finish the others.
    import sys

    from gymbro_ml.datasets import extract_batch

    videos = tmp_path / "videos"
    videos.mkdir()
    shutil.copy(FIXTURE, videos / "good.mp4")
    shutil.copy(FIXTURE, videos / "crashes.mp4")
    real = extract_batch.child_command

    def command(video, *rest):
        if Path(video).name == "crashes.mp4":
            return [sys.executable, "-c", "import os; os._exit(3)"]
        return real(video, *rest)

    index = run(videos, tmp_path / "out", "synthetic", "fixture", None, workers=2, target_fps=10, command=command)
    by_name = {e["video"]: e for e in index["videos"]}
    assert by_name["good.mp4"]["status"] == "ok" and (tmp_path / "out" / "good.json").exists()
    assert by_name["crashes.mp4"]["status"] == "failed" and "exit code 3" in by_name["crashes.mp4"]["reason"]
    assert not (tmp_path / "out" / "crashes.json").exists()


def test_a_hung_extraction_is_stopped_and_fails_only_its_own_video(tmp_path):
    # The pose library has spun forever on a video; the batch must stop that
    # child (and the interpreter a Windows launcher starts) and carry on.
    import sys
    import time

    from gymbro_ml.datasets import extract_batch

    videos = tmp_path / "videos"
    videos.mkdir()
    shutil.copy(FIXTURE, videos / "hangs.mp4")
    real = extract_batch.child_command
    marker = tmp_path / "still-running"

    def command(video, *rest):
        if Path(video).name == "hangs.mp4":
            code = f"import time, pathlib; time.sleep(8); pathlib.Path({str(marker)!r}).write_text('x')"
            return [sys.executable, "-c", code]
        return real(video, *rest)

    index = run(videos, tmp_path / "out", "synthetic", "fixture", None, workers=1, target_fps=10, command=command,
                only={"hangs.mp4"}, timeout_s=2)
    assert index["videos"] == [{"video": "hangs.mp4", "status": "failed",
                                "reason": "extraction process timed out after 2 s and was stopped"}]
    time.sleep(8)
    assert not marker.exists()  # the stopped child never reached its last line


def test_single_video_mode_refuses_a_tracked_output_for_human_data():
    from gymbro_ml.contracts import ContractError
    from gymbro_ml.datasets.extract_batch import main

    inside = Path(__file__).resolve().parents[2] / "gymbro_ml" / "leak.json"
    with pytest.raises(ContractError):
        main(["--one", str(FIXTURE), str(inside), "--provenance-kind", "public-unlicensed", "--source", "s"])
    assert not inside.exists()
