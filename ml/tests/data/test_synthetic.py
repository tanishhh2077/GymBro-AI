"""Synthetic dataset tests. The generator is the only "ground truth" the
mechanics tests have, so these tests check its output from the files alone:
geometry in pixel space, what is labeled and what is not, and that the second
synthetic annotator differs by exactly the documented amounts."""
import json
import math
from pathlib import Path

import pytest

from gymbro_ml.contracts import ContractError, load_json
from gymbro_ml.data.annotations import check_against_duration, load_annotation
from gymbro_ml.data.manifest import load_manifest, resolve_path
from gymbro_ml.data.splits import make_split, validate_split
from gymbro_ml.data.synthetic import (
    B_BOTTOM_OFFSET,
    B_END_OFFSET,
    B_START_OFFSET,
    DEFAULT_RECORDINGS,
    generate_dataset,
)

# Documented default configuration, written out by hand so a silent change to
# DEFAULT_RECORDINGS fails here: recording ID -> repetitions.
EXPECTED_REPS = {
    "syn-p01-s1-r1": 5,
    "syn-p01-s2-r1": 6,  # missing-pose interval inside repetition index 2
    "syn-p02-s1-r1": 5,  # partial cycle after repetition index 1; missing pose inside index 3
    "syn-p02-s1-r2": 6,  # annotator-b omits repetition index 2
    "syn-p03-s1-r1": 4,  # 3 dropped frames inside repetition index 1
    "syn-p03-s1-r2": 5,
    "syn-p04-s1-r1": 6,
    "syn-p04-s1-r2": 5,
}
NEAR = {"left": (11, 13, 15), "right": (12, 14, 16)}  # shoulder, elbow, wrist indices


@pytest.fixture(scope="module")
def dataset(tmp_path_factory):
    out = tmp_path_factory.mktemp("syn") / "ds"
    return generate_dataset(out, seed=0)


def traces(manifest_path):
    m = load_manifest(manifest_path)
    return m, {r.recording_id: load_json(resolve_path(m, r.pose_trace)) for r in m.recordings}


def annotations(m, annotator):
    out = {}
    for r in m.recordings:
        path = next(a for a in r.annotations if f"/{annotator}/" in a)
        out[r.recording_id] = load_annotation(resolve_path(m, path))
    return out


def pixel(lm, w, h, i):
    return lm[i][0] * w, lm[i][1] * h


def near_side(frames):
    """The side whose shoulder has the higher mean visibility."""
    seen = [f["landmarks"] for f in frames if f["landmarks"] is not None]
    left = sum(lm[11][3] for lm in seen)
    right = sum(lm[12][3] for lm in seen)
    return "left" if left > right else "right"


def elbow_angle(lm, w, h, side):
    s, e, wr = (pixel(lm, w, h, i) for i in NEAR[side])
    a = (s[0] - e[0], s[1] - e[1])
    b = (wr[0] - e[0], wr[1] - e[1])
    cos = (a[0] * b[0] + a[1] * b[1]) / (math.hypot(*a) * math.hypot(*b))
    return math.degrees(math.acos(max(-1.0, min(1.0, cos))))


def test_same_seed_gives_byte_identical_files(tmp_path):
    a = generate_dataset(tmp_path / "a", seed=7).parent
    b = generate_dataset(tmp_path / "b", seed=7).parent
    files_a = sorted(p.relative_to(a) for p in a.rglob("*") if p.is_file())
    files_b = sorted(p.relative_to(b) for p in b.rglob("*") if p.is_file())
    assert files_a == files_b and len(files_a) == 1 + 3 * len(EXPECTED_REPS)
    for rel in files_a:
        assert (a / rel).read_bytes() == (b / rel).read_bytes(), rel
    c = generate_dataset(tmp_path / "c", seed=8).parent
    assert (c / "traces/syn-p01-s1-r1.json").read_bytes() != (a / "traces/syn-p01-s1-r1.json").read_bytes()


def test_refuses_to_write_into_a_non_empty_folder(tmp_path):
    (tmp_path / "old.json").write_text("{}", encoding="utf-8")
    with pytest.raises(ContractError, match="not empty"):
        generate_dataset(tmp_path, seed=0)


def test_manifest_is_synthetic_and_parses_with_files(dataset):
    m = load_manifest(dataset)
    assert m.synthetic is True
    assert [r.recording_id for r in m.recordings] == list(EXPECTED_REPS)
    assert {r.participant_id for r in m.recordings} == {"syn-p01", "syn-p02", "syn-p03", "syn-p04"}
    assert all(r.provenance.kind == "synthetic" for r in m.recordings)
    assert all(r.exercise == "bench-press" and r.view == "side" for r in m.recordings)
    assert [r.recording_id for r in DEFAULT_RECORDINGS] == list(EXPECTED_REPS)


def test_traces_follow_the_pose_trace_contract(dataset):
    _, ts = traces(dataset)
    for rid, t in ts.items():
        assert (t["format"], t["version"], t["recordingId"]) == ("gymbro.pose-trace", 1, rid)
        assert (t["landmarkLayout"], t["width"], t["height"], t["targetFps"]) == ("mediapipe-pose-33", 1280, 720, 30)
        assert t["provenance"]["kind"] == "synthetic"
        assert 8.0 <= t["duration"] <= 17.0
        prev = (-1, -1.0)
        for f in t["frames"]:
            assert f["index"] > prev[0] and f["time"] > prev[1] and 0 <= f["time"] <= t["duration"]
            # Frame time is the frame's slot on a 30 fps timeline, rounded to 5 decimals.
            assert f["time"] == round(f["index"] / 30, 5)
            prev = (f["index"], f["time"])
            if f["landmarks"] is not None:
                assert len(f["landmarks"]) == 33
                for x, y, z, v in f["landmarks"]:
                    assert 0 <= x <= 1 and 0 <= y <= 1 and 0 <= v <= 1


def test_annotations_parse_cover_the_recording_and_match_configured_counts(dataset):
    m, ts = traces(dataset)
    a = annotations(m, "annotator-a")
    for rid, ann in a.items():
        assert len(ann.repetitions) == EXPECTED_REPS[rid]
        assert ann.annotator_id == "syn-annotator-a" and ann.rubric_version == "draft-synthetic-0"
        assert ann.provenance.kind == "synthetic" and ann.unknown == ()
        assert (ann.coverage.start, ann.coverage.end) == (0.0, ts[rid]["duration"])
        check_against_duration(ann, ts[rid]["duration"])


def test_elbow_angles_in_pixel_space_match_top_and_bottom_ranges(dataset):
    m, ts = traces(dataset)
    a = annotations(m, "annotator-a")
    for rid, t in ts.items():
        w, h = t["width"], t["height"]
        side = near_side(t["frames"])
        by_time = {f["time"]: f["landmarks"] for f in t["frames"]}
        for rep in a[rid].repetitions:
            # Frames at the labeled top (start) and turnaround (bottom), when observed.
            top = by_time.get(round(math.ceil(rep.start * 30 - 1e-9) / 30, 5))
            bottom = min(t["frames"], key=lambda f: abs(f["time"] - rep.bottom))["landmarks"]
            if top is not None:
                assert 163 <= elbow_angle(top, w, h, side) <= 177, (rid, rep)
            if bottom is not None:
                assert 68 <= elbow_angle(bottom, w, h, side) <= 92, (rid, rep)


def test_normalized_coordinates_are_not_square(dataset):
    # Computing the angle without the width/height scale gives a visibly different
    # number, so a consumer that forgets aspect ratio is caught by real data.
    _, ts = traces(dataset)
    t = ts["syn-p01-s1-r1"]
    side = near_side(t["frames"])
    lm = next(f["landmarks"] for f in t["frames"] if f["landmarks"] is not None)
    assert abs(elbow_angle(lm, 1280, 720, side) - elbow_angle(lm, 1, 1, side)) > 1.0


def _wrist_depth(t):
    """(time, depth) with depth 0 at the highest and 1 at the lowest near wrist."""
    side = near_side(t["frames"])
    wi = NEAR[side][2]
    ys = [(f["time"], f["landmarks"][wi][1] * t["height"]) for f in t["frames"] if f["landmarks"] is not None]
    lo, hi = min(y for _, y in ys), max(y for _, y in ys)
    return [(time, (y - lo) / (hi - lo)) for time, y in ys]


def test_only_the_partial_recording_moves_outside_labeled_repetitions(dataset):
    m, ts = traces(dataset)
    a = annotations(m, "annotator-a")
    for rid, t in ts.items():
        outside = [d for time, d in _wrist_depth(t) if not any(r.start <= time < r.end for r in a[rid].repetitions)]
        if rid == "syn-p02-s1-r1":
            # The partial cycle lowers the bar one third of the way and returns; it is not a repetition.
            assert 0.28 <= max(outside) <= 0.40
        else:
            assert max(outside) < 0.05, rid


def test_missing_pose_interval_is_null_and_still_labeled(dataset):
    m, ts = traces(dataset)
    a = annotations(m, "annotator-a")
    # recording -> (repetition index, first null frame). With seed 0, the interval
    # starts at the first frame at or after rep.start + 0.3 s and lasts 0.5 s,
    # which is 15 frames at 30 fps:
    #   syn-p01-s2-r1 rep 2 starts 4.83065 -> ceil(5.13065 * 30) = 154 -> frames 154-168
    #   syn-p02-s1-r1 rep 3 starts 8.18031 -> ceil(8.48031 * 30) = 255 -> frames 255-269
    # The second one is in the participant that seed-0 splits put in dev, and it
    # lies after the partial cycle (between reps 1 and 2), not inside it.
    expected = {"syn-p01-s2-r1": (2, 154), "syn-p02-s1-r1": (3, 255)}
    for rid, t in ts.items():
        missing = [f for f in t["frames"] if f["landmarks"] is None]
        if rid not in expected:
            assert missing == [], rid
            continue
        rep_index, first = expected[rid]
        assert [f["index"] for f in missing] == list(range(first, first + 15)), rid
        rep = a[rid].repetitions[rep_index]
        assert rep.start <= missing[0]["time"] and missing[-1]["time"] < rep.end
        assert a[rid].unknown == ()  # a pose failure, not a label gap


def test_dropped_frames_leave_index_gaps(dataset):
    _, ts = traces(dataset)
    for rid, t in ts.items():
        idx = [f["index"] for f in t["frames"]]
        gaps = [b - a - 1 for a, b in zip(idx, idx[1:]) if b - a > 1]
        assert gaps == ([3] if rid == "syn-p03-s1-r1" else []), rid
        assert idx[0] == 0


def test_annotator_b_differs_exactly_as_documented(dataset):
    # Documented offsets: start +40 ms, bottom -30 ms, end +20 ms.
    assert (B_START_OFFSET, B_BOTTOM_OFFSET, B_END_OFFSET) == (0.04, -0.03, 0.02)
    m, _ = traces(dataset)
    a, b = annotations(m, "annotator-a"), annotations(m, "annotator-b")
    for rid in EXPECTED_REPS:
        ra = list(a[rid].repetitions)
        if rid == "syn-p02-s1-r2":
            del ra[2]
        assert len(b[rid].repetitions) == len(ra)
        assert b[rid].annotator_id == "syn-annotator-b" and b[rid].coverage == a[rid].coverage
        for x, y in zip(ra, b[rid].repetitions):
            assert y.start == pytest.approx(x.start + 0.04, abs=1e-9)
            assert y.bottom == pytest.approx(x.bottom - 0.03, abs=1e-9)
            assert y.end == pytest.approx(x.end + 0.02, abs=1e-9)


def test_generated_dataset_supports_a_valid_participant_split(dataset):
    m = load_manifest(dataset)
    s = make_split(m, {"train": 0.5, "dev": 0.25, "test": 0.25}, seed=0)
    validate_split(s, m)
    assert s["participantSeparation"] == "participant"
    assert sorted(len(v) for v in s["partitions"].values()) == [2, 2, 4]


def test_files_are_small_and_rounded(dataset):
    root = Path(dataset).parent
    t = json.loads((root / "traces/syn-p01-s1-r1.json").read_text(encoding="utf-8"))
    for value in t["frames"][5]["landmarks"][15]:
        assert value == round(value, 5)
    assert (root / "traces/syn-p01-s1-r1.json").stat().st_size < 1_000_000
