"""Clearly synthetic bench-like feature sequences with known phase boundaries.

The generator draws a smooth elbow-angle curve (lockout near the top angle,
turnaround at the bottom angle) and derives two made-up height channels from
it. It exists to exercise encoding, training and checkpoint mechanics. The
shapes are not measured from people; a model that learns them has learned the
generator, not bench press.
"""
from __future__ import annotations

import math
import random
from dataclasses import dataclass

from ..contracts import Annotation, FeatureSequence, Interval, Provenance, Repetition

SYNTHETIC_SOURCE = "gymbro_ml.model.synthetic v1 (sinusoid generator; mechanics only)"
SYNTHETIC_CHANNELS: tuple[str, ...] = ("elbow_angle_deg", "wrist_height", "elbow_height")


@dataclass(frozen=True)
class SyntheticSpec:
    fps: float = 30.0
    reps: int = 3
    lead_seconds: float = 0.6  # rest at lockout before the first repetition
    rest_seconds: float = 0.5  # rest at lockout between and after repetitions
    eccentric_seconds: float = 1.0
    concentric_seconds: float = 0.7
    top_deg: float = 170.0
    bottom_deg: float = 80.0
    noise_deg: float = 1.5
    frame_jitter: float = 0.0  # fraction of a frame period added to each time
    missing_frame_rate: float = 0.0  # whole frames with no pose
    missing_channel_rate: float = 0.0  # single channels missing on a frame
    unknown_interval: tuple[float, float] | None = None


def make_synthetic_item(recording_id: str, spec: SyntheticSpec, rng: random.Random) -> tuple[FeatureSequence, Annotation]:
    """Return one synthetic (FeatureSequence, Annotation) pair.

    Repetition durations vary by up to +-15% so boundaries do not repeat at a
    fixed period. Missing observations are marked in the mask with None values.
    """
    reps: list[Repetition] = []
    t = spec.lead_seconds
    for _ in range(spec.reps):
        ecc = spec.eccentric_seconds * rng.uniform(0.85, 1.15)
        con = spec.concentric_seconds * rng.uniform(0.85, 1.15)
        reps.append(Repetition(start=round(t, 6), bottom=round(t + ecc, 6), end=round(t + ecc + con, 6)))
        t += ecc + con + spec.rest_seconds * rng.uniform(0.85, 1.15)
    duration = t
    n = int(duration * spec.fps)
    period = 1.0 / spec.fps
    times = [round(i * period + rng.uniform(0.0, spec.frame_jitter) * period, 6) for i in range(n)]

    values: list[tuple[float | None, ...]] = []
    mask: list[tuple[bool, ...]] = []
    for time in times:
        angle = _angle_at(time, reps, spec) + rng.gauss(0.0, spec.noise_deg)
        extension = (angle - spec.bottom_deg) / (spec.top_deg - spec.bottom_deg)
        row = (angle, 0.15 + 0.8 * extension, -0.05 + 0.1 * extension)
        if rng.random() < spec.missing_frame_rate:
            observed = (False, False, False)
        else:
            observed = tuple(rng.random() >= spec.missing_channel_rate for _ in row)
        values.append(tuple(v if ok else None for v, ok in zip(row, observed)))
        mask.append(observed)

    dt = (None, *(round(b - a, 6) for a, b in zip(times, times[1:])))
    provenance = Provenance("synthetic", SYNTHETIC_SOURCE)
    unknown = () if spec.unknown_interval is None else (Interval(*spec.unknown_interval, reason="synthetic unknown"),)
    fs = FeatureSequence(
        recording_id=recording_id, feature_set="bench-side-2d", feature_version=1,
        side="left", side_selection="synthetic", channels=SYNTHETIC_CHANNELS,
        times=tuple(times), dt=dt, values=tuple(values), mask=tuple(mask),
        normalization={"note": "synthetic generator units"},
    )
    annotation = Annotation(
        recording_id=recording_id, annotator_id="synthetic-generator", rubric_version="draft-synthetic-0",
        provenance=provenance, blind=False, model_assisted=False,
        coverage=Interval(0.0, round(duration, 6)), repetitions=tuple(reps), unknown=unknown,
    )
    return fs, annotation


def make_synthetic_items(count: int, seed: int, prefix: str = "syn", spec: SyntheticSpec | None = None) -> list[tuple[FeatureSequence, Annotation]]:
    rng = random.Random(seed)
    spec = spec or SyntheticSpec()
    return [make_synthetic_item(f"{prefix}-{i:03d}", spec, rng) for i in range(count)]


def _angle_at(time: float, reps: list[Repetition], spec: SyntheticSpec) -> float:
    span = spec.top_deg - spec.bottom_deg
    for rep in reps:
        if rep.start <= time < rep.end:
            assert rep.bottom is not None
            if time < rep.bottom:
                u = (time - rep.start) / (rep.bottom - rep.start)
            else:
                u = (rep.end - time) / (rep.end - rep.bottom)
            return spec.top_deg - span * (1.0 - math.cos(math.pi * u)) / 2.0
    return spec.top_deg
