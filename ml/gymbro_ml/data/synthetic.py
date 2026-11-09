"""Deterministic synthetic side-view bench-press dataset.

Everything here is invented geometry, labeled `provenance.kind: "synthetic"`.
It exists so the data, evaluation, feature and model tooling can be checked
against an exactly known answer. It says nothing about real lifters, real
pose estimation or real footage, and results on it are never accuracy.

Geometry (pixel space, 1280x720, y downward): the near-side shoulder is fixed;
the arm is two rigid links (upper arm, forearm) and the wrist moves straight
up and down above the shoulder. The wrist height follows a cosine-eased
profile between a top (elbow ~166-174 degrees) and a bottom (elbow ~74-86
degrees); the elbow position follows from the two link lengths. Pixel
positions are divided by width and height only at output, so the normalized
coordinates are deliberately non-square.

Labeling rubric "draft-synthetic-0" (a working draft, not an accepted
standard): a repetition starts when the bar leaves the top, its bottom is the
middle of the lowest hold (the arrival instant when there is no hold), and it
ends when the bar is back at the top. A partial cycle (bar lowered one third
of the way and returned) is not a repetition.

Missing pose is a pose-estimation failure, not a label gap: annotator A is the
generator's exact truth and labels straight through a missing-pose interval
without an `unknown` interval. Annotator B is a second synthetic annotator
with fixed timing offsets (B_*_OFFSET) and, in one configured recording, one
omitted repetition, so agreement tooling has a hand-checkable disagreement.
"""
from __future__ import annotations

import json
import math
import random
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from ..contracts import (
    DATASET_MANIFEST_FORMAT,
    FORMAT_VERSION,
    LANDMARK_COUNT,
    LANDMARK_LAYOUT,
    POSE_TRACE_FORMAT,
    Annotation,
    ContractError,
    Interval,
    Provenance,
    Repetition,
    write_json,
)
from .annotations import annotation_to_json

GENERATOR = "gymbro_ml.data.synthetic v1"
RUBRIC = "draft-synthetic-0"
WIDTH, HEIGHT, FPS = 1280, 720, 30
DECIMALS = 5
MISSING_POSE_SECONDS = 0.5
PARTIAL_DEPTH = 1 / 3

# Annotator B's fixed disagreement with the truth, in seconds.
B_START_OFFSET = 0.04
B_BOTTOM_OFFSET = -0.03
B_END_OFFSET = 0.02


@dataclass(frozen=True)
class RecordingConfig:
    """One synthetic recording. Optional events refer to 0-based repetition
    indices; `dropped_frames` frames go missing from the file mid-rep 1 to
    imitate a decoder stall (index and time jump, nothing is filled in)."""

    recording_id: str
    participant_id: str
    session_id: str
    reps: int
    missing_pose_in_rep: int | None = None
    partial_after_rep: int | None = None
    b_omits_rep: int | None = None
    dropped_frames: int = 0


DEFAULT_RECORDINGS: tuple[RecordingConfig, ...] = (
    RecordingConfig("syn-p01-s1-r1", "syn-p01", "syn-p01-s1", 5),
    RecordingConfig("syn-p01-s2-r1", "syn-p01", "syn-p01-s2", 6, missing_pose_in_rep=2),
    RecordingConfig("syn-p02-s1-r1", "syn-p02", "syn-p02-s1", 5, missing_pose_in_rep=3, partial_after_rep=1),
    RecordingConfig("syn-p02-s1-r2", "syn-p02", "syn-p02-s1", 6, b_omits_rep=2),
    RecordingConfig("syn-p03-s1-r1", "syn-p03", "syn-p03-s1", 4, dropped_frames=3),
    RecordingConfig("syn-p03-s1-r2", "syn-p03", "syn-p03-s1", 5),
    RecordingConfig("syn-p04-s1-r1", "syn-p04", "syn-p04-s1", 6),
    RecordingConfig("syn-p04-s1-r2", "syn-p04", "syn-p04-s1", 5),
)

# Fixed body points relative to the near shoulder, in pixels, for a lifter
# lying with the head toward the image left: (left index, right index, dx, dy).
_BODY = (
    (0, 0, -125, -15),  # nose (single point)
    (1, 4, -118, -25), (2, 5, -115, -27), (3, 6, -112, -26),  # eyes
    (7, 8, -95, -20), (9, 10, -122, -2),  # ears, mouth
    (23, 24, 255, 10), (25, 26, 400, -40), (27, 28, 470, 140),  # hip, knee, ankle
    (29, 30, 455, 150), (31, 32, 500, 150),  # heel, foot index
)
# Hand points relative to the wrist: pinky, index, thumb.
_HAND = ((17, 18, 6, -14), (19, 20, 2, -18), (21, 22, -4, -12))
_FAR_OFFSET = (-10.0, -8.0)  # far-side landmarks sit slightly behind the near side
_JITTER_PX = 0.8


@dataclass(frozen=True)
class _Body:
    shoulder: tuple[float, float]
    upper: float
    fore: float
    top_angle: float
    bottom_angle: float
    near: str  # "left" or "right"


def _participant_body(seed: int, participant_id: str, number: int) -> _Body:
    rng = random.Random(f"gymbro-synthetic:{seed}:{participant_id}")
    return _Body(
        shoulder=(rng.uniform(540, 600), rng.uniform(420, 460)),
        upper=rng.uniform(140, 160),
        fore=rng.uniform(130, 150),
        top_angle=rng.uniform(166, 174),
        bottom_angle=rng.uniform(74, 86),
        near="left" if number % 2 == 1 else "right",
    )


def _reach(body: _Body, angle_deg: float) -> float:
    """Shoulder-to-wrist distance for an elbow angle (law of cosines)."""
    u, f = body.upper, body.fore
    return math.sqrt(u * u + f * f - 2 * u * f * math.cos(math.radians(angle_deg)))


def _ease(a: float, b: float, u: float) -> float:
    return a + (b - a) * (1 - math.cos(math.pi * u)) / 2


@dataclass(frozen=True)
class _Plan:
    duration: float
    segments: tuple[tuple[float, float, float, float], ...]  # (t0, t1, reach0, reach1)
    reps: tuple[Repetition, ...]
    missing: Interval | None
    dropped: tuple[int, ...]


def _r(x: float) -> float:
    return round(x, DECIMALS)


def _plan(cfg: RecordingConfig, body: _Body, rng: random.Random) -> _Plan:
    top, bottom = _reach(body, body.top_angle), _reach(body, body.bottom_angle)
    partial = top - (top - bottom) * PARTIAL_DEPTH
    segs: list[tuple[float, float, float, float]] = []
    reps: list[Repetition] = []
    t = 0.0

    def move(duration: float, r0: float, r1: float) -> None:
        nonlocal t
        segs.append((t, t + duration, r0, r1))
        t += duration

    move(rng.uniform(0.6, 1.0), top, top)
    for i in range(cfg.reps):
        if i:
            move(rng.uniform(0.2, 0.7), top, top)
        start = t
        move(rng.uniform(0.6, 1.0), top, bottom)
        pause = rng.choice((0.0, 0.0, 0.25))
        turn = t + pause / 2
        if pause:
            move(pause, bottom, bottom)
        move(rng.uniform(0.5, 0.9), bottom, top)
        reps.append(Repetition(start=_r(start), bottom=_r(turn), end=_r(t)))
        if cfg.partial_after_rep == i:
            move(rng.uniform(0.4, 0.6), top, top)
            move(0.4, top, partial)
            move(0.4, partial, top)
    move(rng.uniform(0.8, 1.2), top, top)
    duration = _r(t)

    missing = None
    if cfg.missing_pose_in_rep is not None:
        rep = reps[cfg.missing_pose_in_rep]
        first = math.ceil((rep.start + 0.3) * FPS)  # align to a frame slot, mid-rep
        missing = Interval(first / FPS, first / FPS + MISSING_POSE_SECONDS, "synthetic pose failure")
    dropped: tuple[int, ...] = ()
    if cfg.dropped_frames:
        rep = reps[1]
        first = math.ceil(rep.start * FPS) + 5
        dropped = tuple(range(first, first + cfg.dropped_frames))
    return _Plan(duration, tuple(segs), tuple(reps), missing, dropped)


def _reach_at(plan: _Plan, t: float) -> float:
    for t0, t1, r0, r1 in plan.segments:
        if t < t1:
            return _ease(r0, r1, (t - t0) / (t1 - t0))
    return plan.segments[-1][3]


def _landmarks(body: _Body, reach: float, rng: random.Random) -> list[list[float]]:
    sx, sy = body.shoulder
    wrist = (sx, sy - reach)
    # Elbow: intersection of the two link circles, on the feet side (+x).
    a = (body.upper**2 - body.fore**2 + reach**2) / (2 * reach)
    elbow = (sx + math.sqrt(max(body.upper**2 - a * a, 0.0)), sy - a)
    near_pts: dict[str, tuple[float, float]] = {"shoulder": (sx, sy), "elbow": elbow, "wrist": wrist}
    near_is_left = body.near == "left"
    points: list[tuple[float, float, bool] | None] = [None] * LANDMARK_COUNT

    def put(left: int, right: int, x: float, y: float) -> None:
        near_idx, far_idx = (left, right) if near_is_left else (right, left)
        points[near_idx] = (x, y, True)
        if far_idx != near_idx:
            points[far_idx] = (x + _FAR_OFFSET[0], y + _FAR_OFFSET[1], False)

    put(11, 12, *near_pts["shoulder"])
    put(13, 14, *near_pts["elbow"])
    put(15, 16, *near_pts["wrist"])
    for left, right, dx, dy in _BODY:
        put(left, right, sx + dx, sy + dy)
    for left, right, dx, dy in _HAND:
        put(left, right, wrist[0] + dx, wrist[1] + dy)

    out = []
    for i, p in enumerate(points):
        assert p is not None, i
        x, y, is_near = p
        x += rng.uniform(-_JITTER_PX, _JITTER_PX)
        y += rng.uniform(-_JITTER_PX, _JITTER_PX)
        vis = rng.uniform(0.9, 0.99) if is_near else rng.uniform(0.35, 0.65)
        z = -0.1 if is_near else 0.1
        out.append([_r(x / WIDTH), _r(y / HEIGHT), z, _r(vis)])
    return out


def _trace(cfg: RecordingConfig, body: _Body, plan: _Plan, rng: random.Random) -> dict[str, Any]:
    frames = []
    index = 0
    while index / FPS < plan.duration:
        t = index / FPS
        if index not in plan.dropped:
            landmarks = _landmarks(body, _reach_at(plan, t), rng)
            if plan.missing is not None and plan.missing.start - 1e-9 <= t < plan.missing.end - 1e-9:
                landmarks = None
            frames.append({"index": index, "time": _r(t), "landmarks": landmarks})
        index += 1
    return {
        "format": POSE_TRACE_FORMAT,
        "version": FORMAT_VERSION,
        "recordingId": cfg.recording_id,
        "landmarkLayout": LANDMARK_LAYOUT,
        "width": WIDTH,
        "height": HEIGHT,
        "duration": plan.duration,
        "targetFps": FPS,
        "provenance": {"kind": "synthetic", "source": GENERATOR, "notes": "invented geometry; not human data"},
        "frames": frames,
    }


def _annotation(cfg: RecordingConfig, plan: _Plan, annotator: str) -> Annotation:
    reps = plan.reps
    source = f"{GENERATOR} (generator truth)"
    if annotator == "b":
        reps = tuple(
            Repetition(
                start=_r(r.start + B_START_OFFSET),
                bottom=_r(r.bottom + B_BOTTOM_OFFSET),  # type: ignore[operator]
                end=_r(r.end + B_END_OFFSET),
            )
            for i, r in enumerate(plan.reps)
            if i != cfg.b_omits_rep
        )
        source = f"{GENERATOR} (synthetic annotator b: fixed offsets)"
    return Annotation(
        recording_id=cfg.recording_id,
        annotator_id=f"syn-annotator-{annotator}",
        rubric_version=RUBRIC,
        provenance=Provenance("synthetic", source),
        blind=True,
        model_assisted=False,
        coverage=Interval(0.0, plan.duration),
        repetitions=reps,
    )


def _write_compact(path: Path, obj: Any) -> None:
    # Traces are large, so they are written without indentation; key order and
    # number formatting are still fixed, so output stays byte-identical.
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(obj, sort_keys=True, separators=(",", ":"), allow_nan=False)
    path.write_text(text + "\n", encoding="utf-8", newline="\n")


def generate_dataset(
    out_dir: Path | str,
    seed: int = 0,
    recordings: tuple[RecordingConfig, ...] = DEFAULT_RECORDINGS,
    dataset_id: str = "synthetic-bench-v1",
) -> Path:
    """Write a synthetic dataset into an empty (or new) folder and return the
    manifest path. Output depends only on `seed` and `recordings`."""
    out = Path(out_dir)
    if out.exists() and any(out.iterdir()):
        raise ContractError(str(out), "output folder is not empty; choose a new folder so no stale files remain")
    numbers: dict[str, int] = {}
    entries = []
    for cfg in recordings:
        number = numbers.setdefault(cfg.participant_id, len(numbers) + 1)
        body = _participant_body(seed, cfg.participant_id, number)
        rng = random.Random(f"gymbro-synthetic:{seed}:{cfg.recording_id}")
        plan = _plan(cfg, body, rng)
        trace_rel = f"traces/{cfg.recording_id}.json"
        _write_compact(out / trace_rel, _trace(cfg, body, plan, rng))
        ann_rels = []
        for annotator in ("a", "b"):
            rel = f"annotations/annotator-{annotator}/{cfg.recording_id}.json"
            write_json(out / rel, annotation_to_json(_annotation(cfg, plan, annotator)))
            ann_rels.append(rel)
        entries.append({
            "recordingId": cfg.recording_id,
            "participantId": cfg.participant_id,
            "sessionId": cfg.session_id,
            "exercise": "bench-press",
            "view": "side",
            "poseTrace": trace_rel,
            "annotations": ann_rels,
            "provenance": {"kind": "synthetic", "source": GENERATOR},
        })
    manifest_path = out / "manifest.json"
    write_json(manifest_path, {
        "format": DATASET_MANIFEST_FORMAT,
        "version": FORMAT_VERSION,
        "datasetId": dataset_id,
        "synthetic": True,
        "recordings": entries,
    })
    return manifest_path
