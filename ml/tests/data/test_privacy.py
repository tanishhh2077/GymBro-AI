"""Dataset location guard tests (risk R11). Each test builds a fake repository
in tmp_path: a `.git` FILE marks the root, as it does in a Git worktree."""
import json
import os
import sys
from pathlib import Path

import pytest

from gymbro_ml.contracts import ContractError
from gymbro_ml.data import privacy
from gymbro_ml.data.manifest import load_manifest
from gymbro_ml.data.privacy import check_dataset_location, find_repo_root


def fake_repo(root: Path) -> Path:
    root.mkdir(parents=True, exist_ok=True)
    (root / ".git").write_text("gitdir: elsewhere\n", encoding="utf-8")
    # The branch carrying this tooling ignores its private and run folders.
    (root / "ml").mkdir(exist_ok=True)
    (root / "ml" / ".gitignore").write_text("private/\nruns/\n", encoding="utf-8")
    return root


def write_dataset(folder: Path, kind="consented-private", annotation="annotations/a/r1.json") -> Path:
    """One-recording manifest plus its trace and annotation placeholder files."""
    for rel in ("traces/r1.json", annotation):
        (folder / rel).parent.mkdir(parents=True, exist_ok=True)
        (folder / rel).write_text("{}", encoding="utf-8")
    p = folder / "manifest.json"
    p.write_text(json.dumps({
        "format": "gymbro.dataset-manifest", "version": 1, "datasetId": "ds",
        "synthetic": kind == "synthetic",
        "recordings": [{
            "recordingId": "r1", "participantId": "p1", "sessionId": None,
            "exercise": "bench-press", "view": "side", "poseTrace": "traces/r1.json",
            "annotations": [annotation],
            "provenance": {"kind": kind, "source": "study", "consentRef": "c1"},
        }],
    }), encoding="utf-8")
    return p


def check(manifest_path, repo):
    return check_dataset_location(load_manifest(manifest_path), manifest_path, repo)


def test_private_data_inside_the_repository_is_rejected(tmp_path):
    repo = fake_repo(tmp_path / "repo")
    p = write_dataset(repo / "ml" / "data")
    with pytest.raises(ContractError) as exc:
        check(p, repo)
    msg = str(exc.value)
    assert "manifest.json" in msg and "r1.json" in msg and "ml/private" in msg


def test_private_data_under_ml_private_is_allowed(tmp_path):
    repo = fake_repo(tmp_path / "repo")
    p = write_dataset(repo / "ml" / "private" / "study1")
    assert check(p, repo) == {"synthetic": False, "location": "private-dir", "checkedFiles": 3}


def test_private_data_outside_the_repository_is_allowed(tmp_path):
    repo = fake_repo(tmp_path / "repo")
    p = write_dataset(tmp_path / "elsewhere")
    assert check(p, repo) == {"synthetic": False, "location": "outside-repo", "checkedFiles": 3}


def test_a_folder_merely_named_like_private_is_not_private(tmp_path):
    repo = fake_repo(tmp_path / "repo")
    p = write_dataset(repo / "ml" / "private-copy")
    with pytest.raises(ContractError):
        check(p, repo)


def test_one_annotation_reaching_into_the_repository_is_rejected(tmp_path):
    # The manifest sits outside the repository, but its folder contains the
    # repository, so one annotation path can legally point into a tracked folder.
    repo = fake_repo(tmp_path / "repo")
    for rel in ("study/traces/r1.json", "repo/ml/shared/a/r1.json"):
        (tmp_path / rel).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / rel).write_text("{}", encoding="utf-8")
    manifest_path = tmp_path / "manifest.json"
    manifest_path.write_text(json.dumps({
        "format": "gymbro.dataset-manifest", "version": 1, "datasetId": "ds", "synthetic": False,
        "recordings": [{
            "recordingId": "r1", "participantId": "p1", "sessionId": None,
            "exercise": "bench-press", "view": "side", "poseTrace": "study/traces/r1.json",
            "annotations": ["repo/ml/shared/a/r1.json"],
            "provenance": {"kind": "consented-private", "source": "study", "consentRef": "c1"},
        }],
    }), encoding="utf-8")
    with pytest.raises(ContractError) as exc:
        check(manifest_path, repo)
    msg = str(exc.value)
    assert "annotations[0]" in msg and "shared" in msg
    assert "poseTrace" not in msg and "manifest file" not in msg  # only the offending file is listed


def test_manifest_inside_repo_with_files_outside_is_rejected(tmp_path):
    # The manifest itself names participants, so it must not be tracked either.
    repo = fake_repo(tmp_path / "repo")
    p = write_dataset(repo / "ml" / "data")
    m = load_manifest(p)
    moved = repo / "manifest.json"
    moved.write_text(p.read_text(encoding="utf-8"), encoding="utf-8")
    with pytest.raises(ContractError, match="manifest"):
        check_dataset_location(m, moved, repo)


@pytest.mark.parametrize("where,expected", [("in", "inside-repo"), ("private", "private-dir"), ("out", "outside-repo")])
def test_synthetic_data_is_allowed_anywhere_and_location_is_recorded(tmp_path, where, expected):
    repo = fake_repo(tmp_path / "repo")
    folder = {"in": repo / "ml" / "fixtures", "private": repo / "ml" / "private" / "s", "out": tmp_path / "x"}[where]
    p = write_dataset(folder, kind="synthetic")
    assert check(p, repo) == {"synthetic": True, "location": expected, "checkedFiles": 3}


def test_find_repo_root_accepts_a_git_file_or_folder(tmp_path):
    worktree = fake_repo(tmp_path / "wt")
    deep = worktree / "ml" / "gymbro_ml" / "data"
    deep.mkdir(parents=True)
    assert find_repo_root(deep) == worktree.resolve()
    clone = tmp_path / "clone"
    (clone / ".git").mkdir(parents=True)
    (clone / "a").mkdir()
    assert find_repo_root(clone / "a") == clone.resolve()


def test_default_repo_root_is_this_checkout():
    # This module lives at <repo>/ml/gymbro_ml/data/privacy.py.
    assert find_repo_root() == Path(privacy.__file__).resolve().parents[3]


def test_no_repository_found_is_an_error_not_a_pass(tmp_path, monkeypatch):
    monkeypatch.setattr(privacy, "find_repo_root", lambda start=None: None)
    p = write_dataset(tmp_path / "d")
    with pytest.raises(ContractError, match="repository root"):
        check_dataset_location(load_manifest(p), p, None)


@pytest.mark.skipif(sys.platform != "win32", reason="Windows paths are case-insensitive; POSIX paths are not")
def test_case_difference_is_still_inside_on_windows(tmp_path):
    assert privacy.is_within(Path(r"C:\Repo\ML\Data\x.json"), Path(r"c:\repo"))
    assert privacy.is_within(Path(r"C:\REPO\ml\PRIVATE\x.json"), Path(r"c:\repo\ml\private"))
    # End to end: the repository root is passed with different letter case.
    repo = fake_repo(tmp_path / "Repo")
    p = write_dataset(repo / "ml" / "data")
    with pytest.raises(ContractError):
        check(p, Path(str(repo).upper()))


def test_is_within_does_not_match_a_sibling_prefix():
    base = Path("/r/ml/private")
    assert not privacy.is_within(Path("/r/ml/private-copy/x"), base)
    assert privacy.is_within(base, base)


def _entry(kind):
    from gymbro_ml.contracts import Provenance, RecordingEntry

    return RecordingEntry(
        recording_id="r1", participant_id="p1", session_id=None, exercise="bench-press", view="side",
        pose_trace="traces/r1.json", annotations=(), provenance=Provenance(kind, "s", "c1" if kind == "consented-private" else None),
    )


def test_file_claiming_human_provenance_under_a_synthetic_entry_is_rejected():
    # Review repro: a manifest says synthetic (so the location guard allows it
    # inside the repository) but the trace itself says it is consented human data.
    from gymbro_ml.contracts import Provenance
    from gymbro_ml.data.privacy import check_file_provenance

    with pytest.raises(ContractError, match=r"traces/r1.json: provenance.kind 'consented-private'.*'synthetic'"):
        check_file_provenance(_entry("synthetic"), Provenance("consented-private", "study", "c1"), "traces/r1.json")


def test_file_provenance_weaker_than_its_entry_is_also_rejected():
    # The reverse mismatch is not a leak, but it means the manifest and the file
    # disagree about what the data is, so neither can be trusted for reports.
    from gymbro_ml.contracts import Provenance
    from gymbro_ml.data.privacy import check_file_provenance

    with pytest.raises(ContractError, match="provenance.kind 'synthetic'"):
        check_file_provenance(_entry("consented-private"), Provenance("synthetic", "gen"), "a.json")


@pytest.mark.parametrize("kind", ["synthetic", "consented-private", "public-licensed"])
def test_matching_file_provenance_passes(kind):
    from gymbro_ml.contracts import Provenance
    from gymbro_ml.data.privacy import check_file_provenance

    # Source text may differ between manifest and file; only the kind is compared.
    check_file_provenance(_entry(kind), Provenance(kind, "a different source", "c1"), "f.json")
