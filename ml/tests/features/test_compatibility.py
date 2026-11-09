"""Stale or foreign inputs must be refused, never processed (R09, experiment E6).

Each case takes a committed golden file, changes only the piece a future or
foreign producer would change, and requires a ContractError instead of
features computed under the wrong meaning.
"""
import copy
from pathlib import Path

import pytest

from gymbro_ml.contracts import ContractError, load_json, write_json
from gymbro_ml.features.pose_trace import load_pose_trace
from gymbro_ml.features.serialize import load_features

GOLDEN = Path(__file__).resolve().parents[2] / "fixtures" / "golden"


def _write(tmp_path, name, obj):
    path = tmp_path / name
    write_json(path, obj)
    return path


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"version": 2}, "unsupported gymbro.pose-trace version 2"),
        ({"landmarkLayout": "coco-17"}, "landmarkLayout must be 'mediapipe-pose-33'"),
        ({"landmarkLayout": None}, "landmarkLayout must be 'mediapipe-pose-33'"),
    ],
)
def test_changed_trace_version_or_layout_is_rejected(tmp_path, change, message):
    trace = copy.deepcopy(load_json(GOLDEN / "elbow-parity-v1.json")["trace"])
    load_pose_trace(_write(tmp_path, "ok.json", trace))  # unchanged copy is accepted
    trace.update(change)
    with pytest.raises(ContractError, match=message):
        load_pose_trace(_write(tmp_path, "changed.json", trace))


def test_coco_shaped_frames_are_rejected_even_if_the_header_lies(tmp_path):
    trace = copy.deepcopy(load_json(GOLDEN / "elbow-parity-v1.json")["trace"])
    trace["frames"][0]["landmarks"] = trace["frames"][0]["landmarks"][:17]
    with pytest.raises(ContractError, match="expected 33 landmarks, got 17"):
        load_pose_trace(_write(tmp_path, "coco.json", trace))


@pytest.mark.parametrize(
    ("key", "value", "message"),
    [
        ("version", 2, "unsupported gymbro.features version 2"),
        ("featureVersion", 2, "unknown feature set 'bench-side-2d' version 2"),
        ("channels", ["elbow_angle_deg", "elbow_height", "wrist_height"], "channels must be"),
    ],
)
def test_changed_features_version_or_channels_are_rejected(tmp_path, key, value, message):
    features = copy.deepcopy(load_json(GOLDEN / "features-bench-side-2d-v1.json")["expected"])
    load_features(_write(tmp_path, "ok.json", features))
    features[key] = value
    with pytest.raises(ContractError, match=message):
        load_features(_write(tmp_path, "changed.json", features))
