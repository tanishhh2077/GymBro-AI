"""Split tests. A split is only useful if no person (or session) appears on both
sides of an evaluation, so most tests try to sneak one across."""
import copy
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

from gymbro_ml.contracts import ContractError
from gymbro_ml.data.manifest import parse_manifest
from gymbro_ml.data.splits import load_split, make_split, validate_split, write_split

ML_DIR = Path(__file__).resolve().parents[2]
EVEN = {"train": 0.6, "dev": 0.2, "test": 0.2}


def rec(rid, participant, session):
    return {
        "recordingId": rid, "participantId": participant, "sessionId": session,
        "exercise": "bench-press", "view": "side", "poseTrace": f"t/{rid}.json",
        "annotations": [], "provenance": {"kind": "synthetic", "source": "test"},
    }


def build(recs):
    obj = {"format": "gymbro.dataset-manifest", "version": 1, "datasetId": "ds",
           "synthetic": True, "recordings": recs}
    return parse_manifest(obj, Path("."), "m.json")


def people(n, per=2):
    """n participants p00..p(n-1), each with `per` recordings in their own session."""
    return build([rec(f"p{i:02d}-r{j}", f"p{i:02d}", f"p{i:02d}-s1") for i in range(n) for j in range(per)])


def participants_in(split, manifest, part):
    by_id = {r.recording_id: r for r in manifest.recordings}
    return {by_id[rid].participant_id for rid in split["partitions"][part]}


@pytest.mark.parametrize(
    "n,fractions,expected",
    [
        # 10 groups x (0.6, 0.2, 0.2) = 6, 2, 2 exactly.
        (10, EVEN, (6, 2, 2)),
        # 5 x (0.6, 0.2, 0.2) = 3, 1, 1 exactly.
        (5, EVEN, (3, 1, 1)),
        # 7 x (0.7, 0.15, 0.15) = 4.9, 1.05, 1.05 -> floors 4, 1, 1 (sum 6); the one
        # leftover group goes to the largest remainder (train, 0.9) -> 5, 1, 1.
        (7, {"train": 0.7, "dev": 0.15, "test": 0.15}, (5, 1, 1)),
    ],
)
def test_whole_participants_are_assigned_in_expected_counts(n, fractions, expected):
    m = people(n)
    s = make_split(m, fractions, seed=3)
    counts = tuple(len(participants_in(s, m, p)) for p in ("train", "dev", "test"))
    assert counts == expected
    # Every participant's two recordings land together.
    assert tuple(len(s["partitions"][p]) for p in ("train", "dev", "test")) == tuple(2 * c for c in expected)
    assert s["participantSeparation"] == "participant" and s["groupBy"] == "participant"
    assert s["fractions"] == fractions and s["seed"] == 3 and s["datasetId"] == "ds"
    validate_split(s, m)


def test_split_is_deterministic_and_seed_sensitive():
    m = people(10)
    assert make_split(m, EVEN, seed=1) == make_split(m, EVEN, seed=1)
    # Some seed among the first few must change the assignment, otherwise the seed is ignored.
    assert any(make_split(m, EVEN, seed=k)["partitions"] != make_split(m, EVEN, seed=1)["partitions"] for k in range(2, 6))


def test_split_does_not_depend_on_manifest_order():
    m = people(6)
    reversed_m = build([rec(r.recording_id, r.participant_id, r.session_id) for r in reversed(m.recordings)])
    assert make_split(m, EVEN, seed=9) == make_split(reversed_m, EVEN, seed=9)


def test_split_is_stable_across_python_processes_with_different_hash_seeds():
    code = (
        "import json; from pathlib import Path; from gymbro_ml.data.manifest import parse_manifest;"
        "from gymbro_ml.data.splits import make_split;"
        "recs=[{'recordingId':f'p{i}-r','participantId':f'p{i}','sessionId':None,'exercise':'b','view':'s',"
        "'poseTrace':f't/{i}.json','annotations':[],'provenance':{'kind':'synthetic','source':'t'}} for i in range(9)];"
        "m=parse_manifest({'format':'gymbro.dataset-manifest','version':1,'datasetId':'d','synthetic':True,"
        "'recordings':recs},Path('.'),'m');"
        "print(json.dumps(make_split(m,{'train':0.6,'dev':0.2,'test':0.2},seed=4),sort_keys=True))"
    )
    outputs = set()
    for hash_seed in ("1", "2", "3"):
        env = dict(os.environ, PYTHONHASHSEED=hash_seed)
        out = subprocess.run([sys.executable, "-c", code], cwd=ML_DIR, env=env, capture_output=True, text=True, check=True)
        outputs.add(out.stdout)
    assert len(outputs) == 1


def test_too_few_participants_is_an_error_not_an_empty_partition():
    with pytest.raises(ContractError, match=r"2 participant group\(s\).*dev"):
        make_split(people(2), EVEN, seed=0)


@pytest.mark.parametrize(
    "fractions",
    [
        {"train": 0.7, "dev": 0.2, "test": 0.2},  # sums to 1.1
        {"train": 1.2, "dev": -0.1, "test": -0.1},  # sums to 1 but negative
        {"train": 1.0, "dev": 0.0, "test": 0.0},  # a zero fraction would make an empty partition
        {"train": 0.6, "dev": 0.4},  # missing test
        {"train": 0.6, "dev": 0.2, "test": 0.2, "val": 0.0},
        {"train": "0.6", "dev": 0.2, "test": 0.2},
    ],
)
def test_bad_fractions_are_rejected(fractions):
    with pytest.raises(ContractError, match="fractions"):
        make_split(people(10), fractions, seed=0)


def test_unknown_participants_are_rejected_unless_allowed_and_then_downgrade_the_claim():
    recs = [rec(f"p{i}-r", f"p{i}", None) for i in range(3)] + [
        rec("u1", None, None), rec("u2", None, None),
        # Two unknown-person recordings from one session must stay together.
        rec("u3", None, "anon-s1"), rec("u4", None, "anon-s1"),
    ]
    m = build(recs)
    with pytest.raises(ContractError, match=r"u1.*u2.*u3.*u4|unknown participant"):
        make_split(m, EVEN, seed=0)
    s = make_split(m, EVEN, seed=0, allow_unknown_participants=True)
    assert s["participantSeparation"] == "recording-only"
    where = {rid: p for p, ids in s["partitions"].items() for rid in ids}
    assert where["u3"] == where["u4"]
    validate_split(s, m)


def _split(partitions, separation="participant"):
    return {"format": "gymbro.split", "version": 1, "datasetId": "ds", "groupBy": "participant", "seed": 0,
            "fractions": dict(EVEN), "participantSeparation": separation, "partitions": partitions}


def test_participant_leak_is_reported_with_ids_and_partitions():
    m = people(3)  # p00-r0, p00-r1, p01-r0, ...
    leak = _split({"train": ["p00-r0", "p01-r0", "p01-r1"], "dev": ["p02-r0", "p02-r1"], "test": ["p00-r1"]})
    with pytest.raises(ContractError) as exc:
        validate_split(leak, m)
    msg = str(exc.value)
    assert "participant 'p00'" in msg and "train" in msg and "test" in msg
    assert "p00-r0" in msg and "p00-r1" in msg
    # The session p00-s1 leaks too and is reported alongside.
    assert "session 'p00-s1'" in msg


def test_session_leak_without_known_participant_is_reported():
    m = build([rec("a", None, "s1"), rec("b", None, "s1"), rec("c", None, None)])
    s = _split({"train": ["a"], "dev": ["c"], "test": ["b"]}, separation="recording-only")
    with pytest.raises(ContractError, match="session 's1'"):
        validate_split(s, m)


def test_claiming_participant_separation_with_unknown_identities_is_rejected():
    m = build([rec("a", "p1", None), rec("b", None, None), rec("c", "p3", None)])
    s = _split({"train": ["a"], "dev": ["b"], "test": ["c"]})
    with pytest.raises(ContractError, match="participantSeparation.*'b'"):
        validate_split(s, m)
    validate_split(_split({"train": ["a"], "dev": ["b"], "test": ["c"]}, "recording-only"), m)


@pytest.mark.parametrize(
    "partitions,needle",
    [
        ({"train": ["p00-r0", "p00-r1", "p01-r0", "p01-r1"], "dev": ["p02-r0"], "test": []}, "missing.*p02-r1"),
        ({"train": ["p00-r0", "p00-r1", "ghost"], "dev": ["p01-r0", "p01-r1"], "test": ["p02-r0", "p02-r1"]}, "ghost"),
        ({"train": ["p00-r0", "p00-r0", "p00-r1"], "dev": ["p01-r0", "p01-r1"], "test": ["p02-r0", "p02-r1"]}, "more than once.*p00-r0"),
        ({"train": ["p00-r0", "p00-r1"], "dev": ["p01-r0", "p01-r1"]}, "partitions"),
    ],
)
def test_membership_errors(partitions, needle):
    with pytest.raises(ContractError, match=needle):
        validate_split(_split(partitions), people(3))


def test_dataset_id_mismatch_is_rejected():
    m = people(3)
    s = make_split(m, {"train": 1 / 3, "dev": 1 / 3, "test": 1 / 3}, seed=0)
    s["datasetId"] = "other"
    with pytest.raises(ContractError, match="datasetId"):
        validate_split(s, m)


def test_write_and_load_round_trip(tmp_path):
    m = people(5)
    s = make_split(m, EVEN, seed=2)
    p = tmp_path / "split.json"
    write_split(p, s)
    assert load_split(p) == s
    bad = copy.deepcopy(s)
    bad["groupBy"] = "recording"
    p.write_text(json.dumps(bad), encoding="utf-8")
    with pytest.raises(ContractError, match="groupBy"):
        load_split(p)
