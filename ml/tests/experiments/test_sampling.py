"""Sampling-sensitivity experiment (R07, E4/E6) on hand-checkable and synthetic data.

The hand case is one 30 Hz recording of one repetition whose elbow angle is
set frame by frame (table below). The state-machine-v1 thresholds are: top
>= 155, descend < 145, bottom <= 105, ascend >= 115 degrees. On the full trace
the repetition is start 5/30 (last frame >= 155 before the descent), bottom
13/30 (the 80 degree minimum) and end 21/30 (first frame back >= 155). That
equals the reference annotation exactly.

Selecting every third frame (10 Hz) from frame `offset`:

- offset 0 keeps frames 0,3,...,27: start 3 (frame 6 at 150 is neither >= 155
  nor < 145, so the start stays at 3), bottom 12 (85; 13 is skipped), end 21.
  Shifts versus the full-rate run: start -2/30, bottom -1/30, end 0.
- offset 1/30 keeps 1,4,...,28: start 4, bottom 13, end 22: shifts -1/30, 0, +1/30.
- offset 2/30 keeps 2,5,...,29: start 5, bottom 14 (84), end 23: shifts 0, +1/30, +2/30.

Every other frame (15 Hz) from 0 gives start 4, bottom 14 (84 < 85 at 12),
end 22; from 1/30 it gives exactly the full-rate repetition.
"""
import json
import math
from pathlib import Path

import pytest

from gymbro_ml.contracts import Annotation, Interval, Provenance, Repetition, load_json, write_json
from gymbro_ml.data.annotations import annotation_to_json
from gymbro_ml.data.synthetic import generate_dataset
from gymbro_ml.experiments.sampling import SAMPLING_SENSITIVITY_FORMAT, run_sampling_sensitivity

W, H = 1280, 720
ANGLES = [170, 170, 170, 170, 170, 160, 150, 140, 125, 110, 100, 92, 85, 80, 84,
          90, 100, 112, 125, 140, 150, 160, 170, 170, 170, 170, 170, 170, 170, 170]
FILLER = [0.5, 0.5, 0.0, 0.9]
REF = "annotator-ref"


def arm(angle_deg):
    # Elbow at pixel (640, 360); shoulder 200 px to its left; wrist 200 px from
    # the elbow at direction (180 - angle) above the horizontal, so the interior
    # angle at the elbow is `angle_deg`.
    phi = math.radians(180 - angle_deg)
    shoulder, elbow = (440, 360), (640, 360)
    wrist = (640 + 200 * math.cos(phi), 360 - 200 * math.sin(phi))
    lm = [list(FILLER) for _ in range(33)]
    for index, (x, y) in ((11, shoulder), (13, elbow), (15, wrist)):
        lm[index] = [x / W, y / H, 0.0, 0.95]
    return lm


def hand_dataset(root: Path) -> Path:
    trace = {
        "format": "gymbro.pose-trace", "version": 1, "recordingId": "hand-1",
        "landmarkLayout": "mediapipe-pose-33", "width": W, "height": H, "duration": 1.0, "targetFps": 30,
        "provenance": {"kind": "synthetic", "source": "hand-built sampling test"},
        "frames": [{"index": i, "time": i / 30, "landmarks": arm(a)} for i, a in enumerate(ANGLES)],
    }
    write_json(root / "traces" / "hand-1.json", trace)
    ann = Annotation(
        recording_id="hand-1", annotator_id=REF, rubric_version="draft-test-0",
        provenance=Provenance("synthetic", "hand-built"), blind=True, model_assisted=False,
        coverage=Interval(0.0, 1.0), repetitions=(Repetition(start=5 / 30, bottom=13 / 30, end=21 / 30),),
    )
    write_json(root / "annotations" / "hand-1.json", annotation_to_json(ann))
    manifest = root / "manifest.json"
    write_json(manifest, {
        "format": "gymbro.dataset-manifest", "version": 1, "datasetId": "hand-sampling", "synthetic": True,
        "recordings": [{"recordingId": "hand-1", "participantId": "p1", "sessionId": "p1-s1",
                        "exercise": "bench-press", "view": "side", "poseTrace": "traces/hand-1.json",
                        "annotations": ["annotations/hand-1.json"],
                        "provenance": {"kind": "synthetic", "source": "hand-built"}}],
    })
    return manifest


def condition(report, rate, offset):
    found = [c for c in report["conditions"]
             if c["rateHz"] == rate and math.isclose(c["phaseOffsetS"], offset, abs_tol=1e-12)]
    assert len(found) == 1
    return found[0]


def test_hand_case_shifts_events_by_known_frames(tmp_path):
    report = run_sampling_sensitivity(hand_dataset(tmp_path / "ds"), tmp_path / "out",
                                      rates=(15, 10), reference_annotator=REF)
    assert report["format"] == SAMPLING_SENSITIVITY_FORMAT and report["version"] == 1
    source = report["source"]["aggregate"]
    assert (source["truePositives"], source["falsePositives"], source["falseNegatives"]) == (1, 0, 0)
    assert source["timing"]["bottom"]["maxAbs"] == pytest.approx(0.0, abs=1e-12)

    expected = {  # (rate, offset in frames): (start, bottom, end) shift in frames
        (10, 0): (-2, -1, 0), (10, 1): (-1, 0, 1), (10, 2): (0, 1, 2),
        (15, 0): (-1, 1, 1), (15, 1): (0, 0, 0),
    }
    assert len(report["conditions"]) == len(expected)
    for (rate, k), shifts in expected.items():
        c = condition(report, rate, k / 30)
        rec = c["perRecording"][0]
        assert rec["matchedInBoth"] == 1 and rec["lostMatches"] == 0 and rec["gainedMatches"] == 0
        for boundary, frames in zip(("start", "bottom", "end"), shifts):
            assert rec["pairedShift"][boundary]["mean"] == pytest.approx(frames / 30, abs=1e-9), (rate, k, boundary)
        # The same shift appears as a timing error against the reference.
        assert c["aggregate"]["timing"]["bottom"]["mean"] == pytest.approx(shifts[1] / 30, abs=1e-9)
        assert c["aggregate"]["truePositives"] == 1
        # 10 Hz from 0 also selects frame 29 for the grid point at 1.0 s (1/30 s
        # away, inside the 0.05 s half interval); 15 Hz from 0 does not (exactly
        # half its interval away).
        assert rec["observations"] == {(10, 0): 11, (15, 0): 15}.get((rate, k), 30 // (30 // rate))


def test_default_offsets_cover_every_source_phase(tmp_path):
    report = run_sampling_sensitivity(hand_dataset(tmp_path / "ds"), tmp_path / "out", reference_annotator=REF)
    got = [(c["rateHz"], round(c["phaseOffsetS"] * 30)) for c in report["conditions"]]
    assert got == [(30, 0), (15, 0), (15, 1), (10, 0), (10, 1), (10, 2)]
    full = condition(report, 30, 0.0)["perRecording"][0]
    assert all(full["pairedShift"][b]["maxAbs"] == 0 for b in ("start", "bottom", "end"))
    assert "idealized" in report["evidenceNote"]


def test_rate_above_source_is_rejected(tmp_path):
    with pytest.raises(ValueError, match="above the source rate"):
        run_sampling_sensitivity(hand_dataset(tmp_path / "ds"), tmp_path / "out", rates=(60,), reference_annotator=REF)


@pytest.mark.parametrize("kwargs", [
    {"rates": ()}, {"rates": (10, 10)}, {"rates": (0,)},
    {"offsets_per_rate": {10: (0.0,)}, "rates": (10, 15)},
    {"offsets_per_rate": {10: (float("nan"),)}, "rates": (10,)},
    {"partition_ids": ["missing"]},
])
def test_rejects_invalid_options(tmp_path, kwargs):
    with pytest.raises(ValueError):
        run_sampling_sensitivity(hand_dataset(tmp_path / "ds"), tmp_path / "out", reference_annotator=REF, **kwargs)


@pytest.fixture(scope="module")
def synthetic(tmp_path_factory):
    return generate_dataset(tmp_path_factory.mktemp("syn") / "dataset", seed=0)


def test_runs_on_generator_dataset_deterministically_and_defaults_to_dev(synthetic, tmp_path):
    from gymbro_ml.data.manifest import load_manifest
    from gymbro_ml.data.splits import make_split, write_split

    split = make_split(load_manifest(synthetic), {"train": 0.5, "dev": 0.25, "test": 0.25}, 0)
    write_split(tmp_path / "split.json", split)
    a = run_sampling_sensitivity(synthetic, tmp_path / "a", split_path=tmp_path / "split.json",
                                 reference_annotator="syn-annotator-a")
    b = run_sampling_sensitivity(synthetic, tmp_path / "b", split_path=tmp_path / "split.json",
                                 reference_annotator="syn-annotator-a")
    assert (tmp_path / "a" / "sampling-sensitivity.json").read_bytes() == \
        (tmp_path / "b" / "sampling-sensitivity.json").read_bytes()
    assert a == b == load_json(tmp_path / "a" / "sampling-sensitivity.json")
    assert a["dataset"]["partition"] == "dev"
    assert a["dataset"]["recordingIds"] == sorted(split["partitions"]["dev"])
    assert not set(a["dataset"]["recordingIds"]) & set(split["partitions"]["test"])
    assert a["dataset"]["synthetic"] is True
    for c in a["conditions"]:
        assert c["aggregate"]["recordings"] == len(split["partitions"]["dev"])
        json.dumps(c, allow_nan=False)


def test_all_recordings_without_split_and_explicit_ids(synthetic, tmp_path):
    every = run_sampling_sensitivity(synthetic, tmp_path / "all", rates=(10,), reference_annotator="syn-annotator-a")
    assert len(every["dataset"]["recordingIds"]) == 8
    assert every["dataset"]["partition"] is None
    one = run_sampling_sensitivity(synthetic, tmp_path / "one", rates=(10,), reference_annotator="syn-annotator-a",
                                   partition_ids=["syn-p01-s1-r1"])
    assert one["dataset"]["recordingIds"] == ["syn-p01-s1-r1"]
