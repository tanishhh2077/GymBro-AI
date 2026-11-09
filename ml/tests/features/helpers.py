"""Small builders for synthetic pose-trace JSON used by the feature tests."""
from __future__ import annotations

import copy
from typing import Any

from gymbro_ml.contracts import LANDMARK_COUNT

# A neutral landmark far from the arm joints; its exact value never matters.
FILLER = [0.5, 0.5, 0.0, 0.9]


def landmarks(overrides: dict[int, list[Any]] | None = None) -> list[list[Any]]:
    """33 filler landmarks with selected indices replaced."""
    out = [list(FILLER) for _ in range(LANDMARK_COUNT)]
    for index, value in (overrides or {}).items():
        out[index] = list(value)
    return out


def trace_obj(frames: list[dict[str, Any]] | None = None, **header: Any) -> dict[str, Any]:
    obj: dict[str, Any] = {
        "format": "gymbro.pose-trace", "version": 1, "recordingId": "syn-test",
        "landmarkLayout": "mediapipe-pose-33", "width": 1280, "height": 720,
        "duration": 1.0, "targetFps": 30,
        "provenance": {"kind": "synthetic", "source": "tests"},
        "frames": frames if frames is not None else [
            {"index": 0, "time": 0.0, "landmarks": landmarks()},
            {"index": 1, "time": 0.5, "landmarks": None},
        ],
    }
    obj.update(header)
    return copy.deepcopy(obj)
