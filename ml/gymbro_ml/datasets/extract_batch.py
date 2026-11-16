"""Batch pose extraction for a folder of videos, resumable and parallel.

Writes one `gymbro.pose-trace` per video plus `index.json` recording, for every
video, its native frame rate and frame count (needed to turn a dataset's
frame-index labels into media times) or why it was skipped. Videos the
extractor refuses (for example longer than the app's 60 s limit) are listed
with the reason, never silently dropped.

Run from ml/:  python -m gymbro_ml.datasets.extract_batch VIDEO_DIR OUT_DIR
                 --provenance-kind public-unlicensed --source "..." [--workers 8]
"""
from __future__ import annotations

import argparse
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from ..contracts import ContractError, Provenance, write_json
from ..data.privacy import check_output_location


def _one(args: tuple[str, str, str, str, str | None, float]) -> dict:
    video, out, kind, source, consent, target_fps = args
    import av  # imported in the worker so the parent stays light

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


def run(video_dir: Path, out_dir: Path, kind: str, source: str, consent: str | None, workers: int,
        target_fps: float, only: set[str] | None = None) -> dict:
    check_output_location(out_dir, kind == "synthetic")
    out_dir.mkdir(parents=True, exist_ok=True)
    videos = sorted(p for p in video_dir.glob("*.mp4") if only is None or p.name in only)
    jobs = [(str(v), str(out_dir / f"{v.stem}.json"), kind, source, consent, target_fps) for v in videos]
    with ProcessPoolExecutor(max_workers=workers) as pool:
        entries = list(pool.map(_one, jobs, chunksize=1))
    index = {"format": "gymbro.extract-batch-index", "version": 1, "videoDir": str(video_dir), "targetFps": target_fps,
             "videos": sorted(entries, key=lambda e: e["video"])}
    write_json(out_dir / "index.json", index)
    return index


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("video_dir")
    p.add_argument("out_dir")
    p.add_argument("--provenance-kind", required=True,
                   choices=("synthetic", "consented-private", "public-licensed", "public-unlicensed"))
    p.add_argument("--source", required=True)
    p.add_argument("--consent-ref")
    p.add_argument("--workers", type=int, default=4)
    p.add_argument("--target-fps", type=float, default=30)
    args = p.parse_args(argv)
    index = run(Path(args.video_dir), Path(args.out_dir), args.provenance_kind, args.source, args.consent_ref,
                args.workers, args.target_fps)
    counts: dict[str, int] = {}
    for e in index["videos"]:
        counts[e["status"]] = counts.get(e["status"], 0) + 1
    print(counts)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
