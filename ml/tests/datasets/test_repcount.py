"""RepCount-style cycle labels -> our annotations, manifest and split.

Uses a tiny fake bundle: CSV rows are (index, class, video, count, start/end
frame pairs...). Frame numbers become seconds by dividing by the video's
native frame rate from the extraction index.
"""
import json

import pytest

from gymbro_ml.contracts import ContractError, load_json, write_json
from gymbro_ml.data.annotations import load_annotation
from gymbro_ml.data.manifest import load_manifest
from gymbro_ml.data.splits import load_split, validate_split
from gymbro_ml.datasets.repcount import DATASET_EXERCISES, _clean, build_dataset, read_cycle_csv

HEADER = ",type,name,count," + ",".join(f"L{i}" for i in range(1, 9))


def trace(recording_id, duration=10.0):
    return {"format": "gymbro.pose-trace", "version": 1, "recordingId": recording_id,
            "landmarkLayout": "mediapipe-pose-33", "width": 640, "height": 360, "duration": duration, "targetFps": 30,
            "provenance": {"kind": "synthetic", "source": "fake bundle"},
            "frames": [{"index": 0, "time": 0.0, "landmarks": None}]}


@pytest.fixture
def bundle(tmp_path):
    ann = tmp_path / "bundle" / "annotation"
    ann.mkdir(parents=True)
    rows = {
        # squat at 30 fps: cycles 30-60 and 60-120 frames -> 1.0-2.0 s and 2.0-4.0 s
        "video_train.csv": ["0,squat,a.mp4,2,30,60,60,120,,,,"],
        # misspelt class is normalized; pommel horse is not a gym exercise we cover
        "valid.csv": ["0,squant,b.mp4,1,25,50,,,,,,", "1,pommelhorse,c.mp4,1,0,10,,,,,,"],
        # 25 fps video; second cycle ends before it starts (dropped); third runs past the clip (clamped)
        "test.csv": ["0,bench_pressing,d.mp4,3,25,50,80,70,225,300,,", "1,push_up,e.mp4,1,0,30,,,,,,",
                     "2,situp,f.mp4,0,,,,,,,,"],
    }
    for name, lines in rows.items():
        (ann / name).write_text(HEADER + "\n" + "\n".join(lines) + "\n", encoding="utf-8")
    out = tmp_path / "data"
    for split, videos in {"train": {"a": 30.0}, "valid": {"b": 25.0, "c": 30.0}, "test": {"d": 25.0, "f": 30.0}}.items():
        folder = out / "traces" / split
        folder.mkdir(parents=True)
        entries = []
        for stem, fps in videos.items():
            write_json(folder / f"{stem}.json", trace(stem))
            entries.append({"video": f"{stem}.mp4", "status": "ok", "nativeFps": fps, "nativeFrames": 300})
        if split == "test":  # e.mp4 was refused by the extractor
            entries.append({"video": "e.mp4", "status": "skipped", "reason": "video duration: 75 exceeds 60"})
        write_json(folder / "index.json", {"format": "gymbro.extract-batch-index", "version": 1, "videos": entries})
    return tmp_path / "bundle", out


def test_reads_cycles_and_normalizes_class_names(bundle):
    rows = read_cycle_csv(bundle[0] / "annotation" / "valid.csv")
    assert [(r.video, r.label, r.cycles) for r in rows] == [("b.mp4", "squat", ((25, 50),)), ("c.mp4", "pommelhorse", ((0, 10),))]


def test_builds_a_valid_private_dataset_with_times_in_seconds(bundle):
    root, out = bundle
    report = build_dataset(root, out, provenance_kind="synthetic", source="fake bundle")
    manifest = load_manifest(out / "manifest.json")
    by_id = {r.recording_id: r for r in manifest.recordings}
    assert sorted(by_id) == ["a", "b", "d"]
    assert (by_id["a"].exercise, by_id["b"].exercise, by_id["d"].exercise) == ("back-squat", "back-squat", "bench-press")
    assert all(r.participant_id is None for r in manifest.recordings)  # identities are unknown, never invented

    a = load_annotation(out / "annotations" / "repcount" / "a.json")
    assert [(r.start, r.end, r.bottom) for r in a.repetitions] == [(1.0, 2.0, None), (2.0, 4.0, None)]
    d = load_annotation(out / "annotations" / "repcount" / "d.json")
    # 25 fps: 25-50 -> 1.0-2.0 s; the reversed cycle is dropped; 225-300 -> 9.0-12.0 s is clamped to the 10 s clip.
    assert [(r.start, r.end) for r in d.repetitions] == [(1.0, 2.0), (9.0, 10.0)]
    # The reversed cycle (frames 80 then 70 -> 2.8-3.2 s) is unknown, not "no repetition".
    assert [(u.start, u.end) for u in d.unknown] == [(2.8, 3.2)]

    split = load_split(out / "split.json")
    validate_split(split, manifest)
    assert split["partitions"] == {"train": ["a"], "dev": ["b"], "test": ["d"]}
    assert split["participantSeparation"] == "recording-only"

    assert report["included"] == 3
    reasons = {e["video"]: e["reason"] for e in report["excluded"]}
    assert "not a covered exercise" in reasons["c.mp4"]
    assert "extract" in reasons["e.mp4"] and "no usable cycle" in reasons["f.mp4"]
    assert report["droppedCycles"] == 1 and report["clampedCycles"] == 1 and report["trimmedCycles"] == 0
    assert json.loads((out / "conversion-report.json").read_text(encoding="utf-8")) == report


def test_dataset_classes_map_to_catalog_directions():
    assert DATASET_EXERCISES["bench_pressing"].id == "bench-press"
    assert (DATASET_EXERCISES["front_raise"].primary_joint, DATASET_EXERCISES["front_raise"].turnaround) == ("shoulder", "max")
    assert (DATASET_EXERCISES["pull_up"].primary_joint, DATASET_EXERCISES["pull_up"].turnaround) == ("elbow", "min")


def test_odd_number_of_frame_values_is_an_error(bundle):
    path = bundle[0] / "annotation" / "valid.csv"
    path.write_text(HEADER + "\n0,squat,b.mp4,1,25,50,60,,,,,\n", encoding="utf-8")
    with pytest.raises(ContractError, match="odd number"):
        read_cycle_csv(path)


def test_missing_extraction_index_is_reported(bundle):
    root, out = bundle
    (out / "traces" / "valid" / "index.json").unlink()
    with pytest.raises(ContractError, match="index.json"):
        build_dataset(root, out, provenance_kind="synthetic", source="fake bundle")


def test_conversion_is_deterministic(bundle):
    root, out = bundle
    first = build_dataset(root, out, provenance_kind="synthetic", source="fake bundle")
    snapshot = {p.name: p.read_bytes() for p in out.glob("*.json")}
    assert build_dataset(root, out, provenance_kind="synthetic", source="fake bundle") == first
    assert {p.name: p.read_bytes() for p in out.glob("*.json")} == snapshot
    assert load_json(out / "split.json")["datasetId"] == "repcount-pose-private"


def test_a_slightly_overlapping_cycle_is_trimmed_not_deleted():
    # 30 fps: the second cycle starts one frame before the first ends (label jitter).
    reps, unknown, counts = _clean(((30, 60), (59, 90), (90, 120)), 30.0, 10.0)
    assert [(r.start, r.end) for r in reps] == [(1.0, 2.0), (2.0, 3.0), (3.0, 4.0)]
    assert unknown == [] and counts == {"dropped": 0, "clamped": 0, "trimmed": 1}


def test_an_unusable_cycle_becomes_unknown_time_instead_of_an_invented_negative():
    # The second cycle overlaps most of the first: it cannot be used, but the part
    # after the first cycle must not be labelled "no repetition".
    reps, unknown, counts = _clean(((30, 90), (40, 120), (120, 150)), 30.0, 10.0)
    assert [(r.start, r.end) for r in reps] == [(1.0, 3.0), (4.0, 5.0)]
    assert [(u.start, u.end) for u in unknown] == [(3.0, 4.0)]
    assert counts == {"dropped": 1, "clamped": 0, "trimmed": 0}
    # A cycle wholly inside an accepted one leaves nothing to mark.
    assert _clean(((30, 200), (60, 90)), 30.0, 10.0)[1] == []


def test_refuses_traces_extracted_under_a_different_provenance_kind(bundle, tmp_path):
    root, out = bundle
    with pytest.raises(ContractError, match="provenance.kind"):
        build_dataset(root, out, provenance_kind="public-licensed", source="fake bundle", )


def test_reports_recordings_whose_kept_cycles_differ_from_the_dataset_count(bundle):
    # The dataset states a repetition count per video. A cycle we cannot use
    # (here the reversed one in d.mp4: count 3, two usable cycles) must show up
    # as a named difference, not only inside a dataset-wide total.
    root, out = bundle
    report = build_dataset(root, out, provenance_kind="synthetic", source="fake bundle")
    assert report["countColumnMismatches"] == [{"video": "d.mp4", "partition": "test", "countColumn": 3, "kept": 2}]
    rows = read_cycle_csv(root / "annotation" / "video_train.csv")
    assert rows[0].count == 2


@pytest.mark.parametrize("count_cell, expected", [("3", 3), ("3.0", 3), ("", None), ("n/a", None), ("2.5", None), ("inf", None)])
def test_only_a_whole_number_is_read_as_the_dataset_count(tmp_path, count_cell, expected):
    path = tmp_path / "rows.csv"
    path.write_text(HEADER + "\n" + f"0,squat,a.mp4,{count_cell},30,60,,,,,,\n", encoding="utf-8")
    assert read_cycle_csv(path)[0].count == expected
