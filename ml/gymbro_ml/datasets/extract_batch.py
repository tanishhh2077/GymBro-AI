"""Batch pose extraction for a folder of videos, resumable and parallel.

Writes one `gymbro.pose-trace` per video plus `index.json` recording, for every
video, its native frame rate and frame count (needed to turn a dataset's
frame-index labels into media times) or why it was skipped. Videos the
extractor refuses (for example longer than the app's 60 s limit) are listed
with the reason, never silently dropped.

Each video runs in its own child process. The pose library and the video
decoder are native code, and a crash there kills the whole process; isolating
each video means a crash fails that one video, with a reason in the index,
instead of ending the batch. The pose library has also been seen to spin
forever on a video it normally handles, so each child has a time limit; a child
that exceeds it is stopped and its video recorded as failed.

Run from ml/:  python -m gymbro_ml.datasets.extract_batch VIDEO_DIR OUT_DIR
                 --provenance-kind public-unlicensed --source "..." [--workers 8]
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Callable

from ..contracts import ContractError, Provenance, write_json
from ..data.privacy import check_output_location

KINDS = ("synthetic", "consented-private", "public-licensed", "public-unlicensed")
_ML_ROOT = Path(__file__).resolve().parent.parent.parent
DEFAULT_TIMEOUT_S = 900.0


def extract_one(video: str, out: str, kind: str, source: str, consent: str | None, target_fps: float) -> dict:
    """Extract one video in this process and describe the outcome."""
    import av

    from ..extract.video import extract_pose_trace
    from ..features.pose_trace import pose_trace_to_json

    path, target = Path(video), Path(out)
    entry: dict = {"video": path.name}
    try:
        with av.open(str(path)) as container:
            stream = container.streams.video[0]
            entry["nativeFps"] = float(stream.average_rate) if stream.average_rate else None
            entry["nativeFrames"] = int(stream.frames) if stream.frames else None
        if not target.exists():
            trace = extract_pose_trace(path, recording_id=path.stem,
                                       provenance=Provenance(kind, source, consent), target_fps=target_fps)  # type: ignore[arg-type]
            # Write beside the target, then rename: an interrupted batch must never
            # leave a half-written trace that a rerun would skip as finished.
            partial = target.with_name(target.name + ".part")
            partial.write_text(json.dumps(pose_trace_to_json(trace), separators=(",", ":"), allow_nan=False) + "\n",
                               encoding="utf-8", newline="\n")
            partial.replace(target)
        entry["status"] = "ok"
    except ContractError as exc:
        entry.update(status="skipped", reason=str(exc))
    except Exception as exc:  # a corrupt video must not stop the batch
        entry.update(status="failed", reason=f"{type(exc).__name__}: {exc}")
    return entry


def child_command(video: str, out: str, kind: str, source: str, consent: str | None, target_fps: float) -> list[str]:
    command = [sys.executable, "-m", "gymbro_ml.datasets.extract_batch", "--one", video, out,
               "--provenance-kind", kind, "--source", source, "--target-fps", str(target_fps)]
    return command + (["--consent-ref", consent] if consent else [])


def _stop(process: subprocess.Popen) -> None:
    # On Windows a virtual environment's python.exe is a launcher whose real
    # interpreter is a child process, so the whole process tree must be stopped.
    if os.name == "nt":
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(process.pid)], capture_output=True)
    process.kill()


def _in_child(job: tuple, command: Callable[..., list[str]], timeout_s: float) -> dict:
    video = Path(job[0])
    process = subprocess.Popen(command(*job), cwd=_ML_ROOT, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                               text=True, encoding="utf-8", errors="replace")
    try:
        stdout, _ = process.communicate(timeout=timeout_s)
        reason = f"extraction process ended with exit code {process.returncode} (native crash or no result)"
    except subprocess.TimeoutExpired:
        _stop(process)
        process.communicate()
        stdout, reason = "", f"extraction process timed out after {timeout_s:g} s and was stopped"
    lines = [line for line in stdout.splitlines() if line.startswith("{")]
    if process.returncode == 0 and lines:
        try:
            return json.loads(lines[-1])
        except json.JSONDecodeError:
            pass
    partial = Path(job[1]).with_name(Path(job[1]).name + ".part")
    try:
        partial.unlink(missing_ok=True)
    except OSError:  # Windows may still hold the file just after the child was stopped
        pass
    return {"video": video.name, "status": "failed", "reason": reason}


def run(video_dir: Path, out_dir: Path, kind: str, source: str, consent: str | None, workers: int,
        target_fps: float, only: set[str] | None = None,
        command: Callable[..., list[str]] = child_command, timeout_s: float = DEFAULT_TIMEOUT_S) -> dict:
    if not timeout_s > 0:
        raise ContractError("timeout_s", "must be positive")
    check_output_location(out_dir, kind == "synthetic")
    # Children run from ml/, so relative paths would name different folders there.
    video_dir, out_dir = video_dir.resolve(), out_dir.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    videos = sorted(p for p in video_dir.glob("*.mp4") if only is None or p.name in only)
    jobs = [(str(v), str(out_dir / f"{v.stem}.json"), kind, source, consent, target_fps) for v in videos]
    with ThreadPoolExecutor(max_workers=workers) as pool:
        entries = list(pool.map(lambda job: _in_child(job, command, timeout_s), jobs))
    index = {"format": "gymbro.extract-batch-index", "version": 1, "videoDir": str(video_dir), "targetFps": target_fps,
             "videos": sorted(entries, key=lambda e: e["video"])}
    write_json(out_dir / "index.json", index)
    return index


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--one", action="store_true", help="internal: extract a single video and print its index entry")
    p.add_argument("video_dir", help="folder of .mp4 files (with --one: one video file)")
    p.add_argument("out_dir", help="output folder (with --one: the trace file to write)")
    p.add_argument("--provenance-kind", required=True, choices=KINDS)
    p.add_argument("--source", required=True)
    p.add_argument("--consent-ref")
    p.add_argument("--workers", type=int, default=4)
    p.add_argument("--target-fps", type=float, default=30)
    p.add_argument("--timeout", type=float, default=DEFAULT_TIMEOUT_S, help="seconds allowed per video")
    args = p.parse_args(argv)
    if args.one:
        check_output_location(Path(args.out_dir).resolve().parent, args.provenance_kind == "synthetic")
        print(json.dumps(extract_one(args.video_dir, args.out_dir, args.provenance_kind, args.source,
                                     args.consent_ref, args.target_fps)))
        return 0
    index = run(Path(args.video_dir), Path(args.out_dir), args.provenance_kind, args.source, args.consent_ref,
                args.workers, args.target_fps, timeout_s=args.timeout)
    counts: dict[str, int] = {}
    for e in index["videos"]:
        counts[e["status"]] = counts.get(e["status"], 0) + 1
    print(counts)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
