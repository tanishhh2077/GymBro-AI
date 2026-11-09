"""Checks against the committed hand-written fixtures in ml/fixtures/data. They
are read from disk, exactly as other workers and the pipeline will read them,
so a parser change that breaks real files fails here."""
from pathlib import Path

import pytest

from gymbro_ml.contracts import ContractError
from gymbro_ml.data.annotations import load_annotation
from gymbro_ml.data.manifest import load_manifest, resolve_path
from gymbro_ml.data.splits import load_split, make_split, validate_split

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "data"
VALID = FIXTURES / "valid"
BAD = FIXTURES / "malformed"


def test_valid_fixture_dataset_loads_with_files_and_split():
    m = load_manifest(VALID / "manifest.json")
    assert [r.participant_id for r in m.recordings] == ["fx-p1", "fx-p2", "fx-p3"]
    for r in m.recordings:
        a = load_annotation(resolve_path(m, r.annotations[0]))
        assert a.recording_id == r.recording_id and len(a.repetitions) == 1
    validate_split(load_split(VALID / "split.json"), m)


def test_unknown_participant_fixture_keeps_identity_unknown_and_limits_the_split():
    m = load_manifest(VALID / "manifest-unknown-participant.json")
    assert m.recordings[1].participant_id is None
    with pytest.raises(ContractError, match="fx-p2-r1"):
        make_split(m, {"train": 0.34, "dev": 0.33, "test": 0.33}, seed=0)
    s = make_split(m, {"train": 0.34, "dev": 0.33, "test": 0.33}, seed=0, allow_unknown_participants=True)
    assert s["participantSeparation"] == "recording-only"
    validate_split(s, m)
    # The committed participant split cannot be reused: it would claim separation it cannot prove.
    claimed = load_split(VALID / "split.json")
    claimed["datasetId"] = m.dataset_id
    with pytest.raises(ContractError, match="unknown participants.*fx-p2-r1"):
        validate_split(claimed, m)


def test_overlapping_repetitions_fixture_is_rejected():
    with pytest.raises(ContractError, match=r"annotation-overlapping-reps.json: repetitions\[1\]: overlaps"):
        load_annotation(BAD / "annotation-overlapping-reps.json")


def test_misspelt_key_fixture_is_rejected():
    with pytest.raises(ContractError, match="'repetitons'"):
        load_annotation(BAD / "annotation-misspelt-key.json")


def test_participant_leak_fixture_names_participant_and_recordings():
    m = load_manifest(BAD / "manifest-for-leak.json", check_files=False)
    with pytest.raises(ContractError) as exc:
        validate_split(load_split(BAD / "split-participant-leak.json"), m)
    msg = str(exc.value)
    assert "participant 'fx-p1'" in msg and "train: 'fx-p1-r1'" in msg and "test: 'fx-p1-r2'" in msg


def test_path_escape_fixture_is_rejected_before_any_file_is_read():
    with pytest.raises(ContractError, match="escapes the manifest folder"):
        load_manifest(BAD / "manifest-path-escape.json", check_files=False)


def test_mixed_provenance_fixture_is_rejected():
    with pytest.raises(ContractError, match=r"recordings\[1\].provenance.kind.*consented-private"):
        load_manifest(BAD / "manifest-mixed-provenance.json", check_files=False)
