"""Manifest parsing tests. The manifest is where participant identity and file
locations enter the pipeline, so the tests focus on identity (never invented),
path containment (no reads outside the dataset folder) and provenance mixing."""
import copy
import json
from pathlib import Path

import pytest

from gymbro_ml.contracts import ContractError, Provenance, RecordingEntry
from gymbro_ml.data.manifest import load_manifest, parse_manifest

SYN = {"kind": "synthetic", "source": "test"}


def rec(rid, participant="p1", session="p1-s1", **over):
    r = {
        "recordingId": rid,
        "participantId": participant,
        "sessionId": session,
        "exercise": "bench-press",
        "view": "side",
        "poseTrace": f"traces/{rid}.json",
        "annotations": [f"annotations/a/{rid}.json"],
        "provenance": dict(SYN),
    }
    r.update(over)
    return r


def manifest(*recordings, synthetic=True):
    return {
        "format": "gymbro.dataset-manifest",
        "version": 1,
        "datasetId": "ds",
        "synthetic": synthetic,
        "recordings": list(recordings),
    }


def write_tree(root: Path, obj) -> Path:
    """Write the manifest and an empty placeholder for every file it names."""
    for r in obj["recordings"]:
        for rel in [r["poseTrace"], *r["annotations"]]:
            (root / rel).parent.mkdir(parents=True, exist_ok=True)
            (root / rel).write_text("{}", encoding="utf-8")
    p = root / "manifest.json"
    p.write_text(json.dumps(obj), encoding="utf-8")
    return p


def test_valid_manifest_parses(tmp_path):
    m = parse_manifest(manifest(rec("r1"), rec("r2", participant=None, session=None)), tmp_path, "m.json")
    assert m.dataset_id == "ds" and m.synthetic is True and m.base_dir == tmp_path
    assert m.recordings[0] == RecordingEntry(
        recording_id="r1", participant_id="p1", session_id="p1-s1", exercise="bench-press",
        view="side", pose_trace="traces/r1.json", annotations=("annotations/a/r1.json",),
        provenance=Provenance("synthetic", "test"),
    )
    # A null participant stays None; the parser must not invent an identity.
    assert m.recordings[1].participant_id is None and m.recordings[1].session_id is None


def test_load_manifest_checks_referenced_files_exist(tmp_path):
    obj = manifest(rec("r1"))
    p = write_tree(tmp_path, obj)
    assert load_manifest(p).recordings[0].recording_id == "r1"
    (tmp_path / "annotations/a/r1.json").unlink()
    with pytest.raises(ContractError, match=r"annotations\[0\].*does not exist"):
        load_manifest(p)
    # Without file checks the same manifest loads (for example, to plan a split).
    assert load_manifest(p, check_files=False).base_dir == tmp_path


@pytest.mark.parametrize(
    "path",
    [
        "/etc/passwd",  # absolute POSIX
        "C:/data/x.json",  # drive letter
        "c:x.json",  # drive-relative
        "traces\\r1.json",  # backslash separator
        "../outside.json",  # escapes the manifest folder
        "traces/../../outside.json",  # escapes after normalizing
        "",
    ],
)
def test_unsafe_paths_are_rejected(tmp_path, path):
    with pytest.raises(ContractError, match=r"recordings\[0\]\.poseTrace"):
        parse_manifest(manifest(rec("r1", poseTrace=path)), tmp_path, "m.json")


def test_dotdot_that_stays_inside_is_allowed(tmp_path):
    # traces/x/../r1.json normalizes to traces/r1.json, still inside the folder.
    m = parse_manifest(manifest(rec("r1", poseTrace="traces/x/../r1.json")), tmp_path, "m.json")
    assert m.recordings[0].pose_trace == "traces/x/../r1.json"


def test_duplicate_recording_ids_are_rejected(tmp_path):
    with pytest.raises(ContractError, match=r"recordings\[1\].recordingId.*'r1'.*recordings\[0\]"):
        parse_manifest(manifest(rec("r1"), rec("r1")), tmp_path, "m.json")


def test_two_recordings_sharing_a_trace_file_are_rejected(tmp_path):
    # Two IDs pointing at the same observations is a derived-copy leak waiting to happen (R05).
    with pytest.raises(ContractError, match="poseTrace"):
        parse_manifest(manifest(rec("r1"), rec("r2", poseTrace="traces/r1.json")), tmp_path, "m.json")


def test_session_claimed_by_two_participants_is_rejected(tmp_path):
    with pytest.raises(ContractError, match=r"sessionId.*'s1'"):
        parse_manifest(
            manifest(rec("r1", participant="p1", session="s1"), rec("r2", participant="p2", session="s1")),
            tmp_path, "m.json",
        )


def test_synthetic_flag_must_match_every_recording(tmp_path):
    real = rec("r2", provenance={"kind": "consented-private", "source": "study", "consentRef": "c1"})
    with pytest.raises(ContractError, match=r"recordings\[1\].provenance.kind"):
        parse_manifest(manifest(rec("r1"), real, synthetic=True), tmp_path, "m.json")
    with pytest.raises(ContractError, match=r"recordings\[0\].provenance.kind.*synthetic"):
        parse_manifest(manifest(rec("r1"), real, synthetic=False), tmp_path, "m.json")
    # A wholly non-synthetic manifest is fine.
    assert parse_manifest(manifest(real, synthetic=False), tmp_path, "m.json").synthetic is False


@pytest.mark.parametrize(
    "field,value,needle",
    [
        ("participantId", "", "participantId"),
        ("participantId", 3, "participantId"),
        ("sessionId", ["s"], "sessionId"),
        ("exercise", "", "exercise"),
        ("view", None, "view"),
        ("annotations", "a.json", "annotations"),
        ("annotations", ["a.json", "a.json"], "annotations[1]"),
        ("provenance", {"kind": "synthetic"}, "provenance.source"),
        ("recordingId", None, "recordingId"),
        ("participantID", "p1", "recordings[0]"),  # mis-cased key is unexpected, not an alias
    ],
)
def test_malformed_recording_fields(tmp_path, field, value, needle):
    with pytest.raises(ContractError) as exc:
        parse_manifest(manifest(rec("r1", **{field: value})), tmp_path, "m.json")
    assert needle in str(exc.value) and str(exc.value).startswith("m.json")


def test_missing_participant_key_is_rejected_not_read_as_unknown(tmp_path):
    r = rec("r1")
    del r["participantId"]
    with pytest.raises(ContractError, match="participantId"):
        parse_manifest(manifest(r), tmp_path, "m.json")


@pytest.mark.parametrize(
    "field,value",
    [("synthetic", "yes"), ("datasetId", ""), ("recordings", []), ("recordings", {}), ("version", 2)],
)
def test_malformed_top_level(tmp_path, field, value):
    obj = manifest(rec("r1"))
    obj[field] = value
    with pytest.raises(ContractError):
        parse_manifest(obj, tmp_path, "m.json")


def test_unexpected_top_level_key(tmp_path):
    obj = manifest(rec("r1"))
    obj["recording"] = []
    with pytest.raises(ContractError, match="'recording'"):
        parse_manifest(obj, tmp_path, "m.json")


def test_returned_manifest_is_independent_of_input(tmp_path):
    obj = manifest(rec("r1"))
    m = parse_manifest(copy.deepcopy(obj), tmp_path, "m.json")
    obj["recordings"][0]["annotations"].append("x.json")
    assert m.recordings[0].annotations == ("annotations/a/r1.json",)


@pytest.mark.parametrize("consent", [None, "", "   "])
def test_consented_private_without_a_consent_record_is_rejected(tmp_path, consent):
    # Claiming consent with no record of it is the claim R11 forbids.
    prov = {"kind": "consented-private", "source": "study"}
    if consent is not None:
        prov["consentRef"] = consent
    with pytest.raises(ContractError, match=r"recordings\[0\].provenance.consentRef"):
        parse_manifest(manifest(rec("r1", provenance=prov), synthetic=False), tmp_path, "m.json")


def test_other_kinds_do_not_need_a_consent_record(tmp_path):
    prov = {"kind": "public-licensed", "source": "dataset X under licence Y"}
    m = parse_manifest(manifest(rec("r1", provenance=prov), synthetic=False), tmp_path, "m.json")
    assert m.recordings[0].provenance.consent_ref is None
