"""Dataset summary tests. Reports must show how many independent people a
result rests on and how many identities are unknown, not only recording counts."""
import json
from pathlib import Path

import pytest

from gymbro_ml.contracts import ContractError
from gymbro_ml.data.manifest import load_manifest, parse_manifest
from gymbro_ml.data.splits import make_split
from gymbro_ml.data.summary import summarize_dataset


def rec(rid, participant, session, kind="consented-private", exercise="bench-press", n_ann=1):
    return {
        "recordingId": rid, "participantId": participant, "sessionId": session,
        "exercise": exercise, "view": "side", "poseTrace": f"t/{rid}.json",
        "annotations": [f"a{i}/{rid}.json" for i in range(n_ann)],
        "provenance": {"kind": kind, "source": "s", "consentRef": "c"},
    }


def test_summary_counts_people_sessions_and_unknowns():
    m = parse_manifest({
        "format": "gymbro.dataset-manifest", "version": 1, "datasetId": "ds", "synthetic": False,
        "recordings": [
            rec("r1", "p1", "p1-s1", n_ann=2),
            rec("r2", "p1", "p1-s1"),
            rec("r3", "p1", "p1-s2"),
            rec("r4", "p2", None, kind="public-licensed"),
            rec("r5", None, None, kind="public-licensed", exercise="curl", n_ann=0),
        ],
    }, Path("."), "m")
    # Hand count: 5 recordings; known participants p1 (3 recordings) and p2 (1);
    # r5 has no participant; sessions p1-s1 (2) and p1-s2 (1); r4 and r5 lack a session.
    assert summarize_dataset(m) == {
        "datasetId": "ds",
        "synthetic": False,
        "recordings": 5,
        "participants": 2,
        "recordingsByParticipant": {"p1": 3, "p2": 1},
        "recordingsWithUnknownParticipant": ["r5"],
        "sessions": 2,
        "recordingsWithUnknownSession": ["r4", "r5"],
        "recordingsByExercise": {"bench-press": 4, "curl": 1},
        "recordingsByView": {"side": 5},
        "recordingsByProvenance": {"consented-private": 3, "public-licensed": 2},
        "recordingsByAnnotationCount": {"0": 1, "1": 3, "2": 1},
    }


def test_summary_is_json_serializable_and_order_independent():
    a = [rec("r1", "p1", None), rec("r2", "p2", None)]
    base = {"format": "gymbro.dataset-manifest", "version": 1, "datasetId": "ds", "synthetic": False}
    m1 = parse_manifest({**base, "recordings": a}, Path("."), "m")
    m2 = parse_manifest({**base, "recordings": a[::-1]}, Path("."), "m")
    assert json.dumps(summarize_dataset(m1)) == json.dumps(summarize_dataset(m2))


def test_split_rejects_boolean_seed():
    m = parse_manifest({
        "format": "gymbro.dataset-manifest", "version": 1, "datasetId": "ds", "synthetic": False,
        "recordings": [rec(f"r{i}", f"p{i}", None) for i in range(3)],
    }, Path("."), "m")
    with pytest.raises(ContractError, match="seed"):
        make_split(m, {"train": 1 / 3, "dev": 1 / 3, "test": 1 / 3}, seed=True)


def test_symbolic_link_out_of_the_dataset_folder_is_rejected(tmp_path):
    outside = tmp_path / "outside.json"
    outside.write_text("{}", encoding="utf-8")
    root = tmp_path / "ds"
    (root / "t").mkdir(parents=True)
    try:
        (root / "t" / "r1.json").symlink_to(outside)
    except (OSError, NotImplementedError):
        pytest.skip("this system does not allow creating symbolic links")
    (root / "manifest.json").write_text(json.dumps({
        "format": "gymbro.dataset-manifest", "version": 1, "datasetId": "ds", "synthetic": False,
        "recordings": [{**rec("r1", "p1", None), "annotations": []}],
    }), encoding="utf-8")
    with pytest.raises(ContractError, match="outside the manifest folder"):
        load_manifest(root / "manifest.json")


def test_manifest_file_that_is_not_an_object_is_rejected(tmp_path):
    p = tmp_path / "manifest.json"
    p.write_text("[]", encoding="utf-8")
    with pytest.raises(ContractError, match="manifest.json.*object"):
        load_manifest(p)


def test_annotation_count_keys_are_in_numeric_order():
    # Text order would put "10" before "2"; reports must read 0, 2, 10.
    recs = [rec("r0", "p0", None, n_ann=0), rec("r2", "p2", None, n_ann=2), rec("r10", "p10", None, n_ann=10)]
    m = parse_manifest({"format": "gymbro.dataset-manifest", "version": 1, "datasetId": "ds",
                        "synthetic": False, "recordings": recs}, Path("."), "m")
    counts = summarize_dataset(m)["recordingsByAnnotationCount"]
    assert list(counts) == ["0", "2", "10"]
    assert list(json.loads(json.dumps(counts))) == ["0", "2", "10"]
