"""Repository-boundary tests for the privacy guard (risk R11). The fake layout
mimics what `git worktree add` writes, without running git:

    main/.git/                          (a folder: the main checkout)
    main/.git/worktrees/wt/gitdir       -> "<tmp>/wt/.git"
    main/.git/worktrees/wt/commondir    -> "../.."
    wt/.git                             (a file: "gitdir: <tmp>/main/.git/worktrees/wt")

Human data in the main checkout must be refused even when the code runs from
the worktree, and the other way round."""
import json
import sys
from pathlib import Path

import pytest

from gymbro_ml.contracts import ContractError
from gymbro_ml.data.manifest import load_manifest
from gymbro_ml.data.privacy import check_dataset_location, check_output_location, repository_roots


def layout(tmp_path: Path) -> tuple[Path, Path]:
    main, wt = tmp_path / "main", tmp_path / "wt"
    meta = main / ".git" / "worktrees" / "wt"
    meta.mkdir(parents=True)
    (meta / "gitdir").write_text(str(wt / ".git") + "\n", encoding="utf-8")
    (meta / "commondir").write_text("../..\n", encoding="utf-8")
    wt.mkdir()
    (wt / ".git").write_text(f"gitdir: {meta}\n", encoding="utf-8")
    # A worktree whose folder was deleted by hand, and an entry missing its gitdir file.
    stale = main / ".git" / "worktrees" / "gone"
    stale.mkdir()
    (stale / "gitdir").write_text(str(tmp_path / "gone" / ".git") + "\n", encoding="utf-8")
    (main / ".git" / "worktrees" / "broken").mkdir()
    # Like the real setup: the worktree's branch has the ML ignore file and the
    # main checkout's branch does not.
    (wt / "ml").mkdir()
    (wt / "ml" / ".gitignore").write_text("private/\nruns/\n", encoding="utf-8")
    return main.resolve(), wt.resolve()


def dataset(folder: Path, kind="consented-private") -> Path:
    (folder / "traces").mkdir(parents=True, exist_ok=True)
    (folder / "traces" / "r1.json").write_text("{}", encoding="utf-8")
    p = folder / "manifest.json"
    p.write_text(json.dumps({
        "format": "gymbro.dataset-manifest", "version": 1, "datasetId": "ds",
        "synthetic": kind == "synthetic",
        "recordings": [{
            "recordingId": "r1", "participantId": "p1", "sessionId": None,
            "exercise": "bench-press", "view": "side", "poseTrace": "traces/r1.json", "annotations": [],
            "provenance": {"kind": kind, "source": "study", "consentRef": "c1"},
        }],
    }), encoding="utf-8")
    return p


def test_roots_from_a_worktree_include_the_main_checkout(tmp_path):
    main, wt = layout(tmp_path)
    assert repository_roots(wt / "ml") == [wt, main]


def test_roots_from_the_main_checkout_include_its_worktrees(tmp_path):
    main, wt = layout(tmp_path)
    (main / "ml").mkdir()
    assert repository_roots(main / "ml") == [main, wt]


def test_relative_gitdir_and_no_commondir_still_find_the_main_checkout(tmp_path):
    main, wt = layout(tmp_path)
    (main / ".git" / "worktrees" / "wt" / "commondir").unlink()
    (wt / ".git").write_text("gitdir: ../main/.git/worktrees/wt\n", encoding="utf-8")
    assert repository_roots(wt) == [wt, main]


def test_unreadable_worktree_bookkeeping_is_skipped(tmp_path):
    wt = tmp_path / "lonely"
    wt.mkdir()
    (wt / ".git").write_text("gitdir: does/not/exist\n", encoding="utf-8")
    assert repository_roots(wt) == [wt.resolve()]
    (wt / ".git").write_bytes(b"\xff\xfe not text")
    assert repository_roots(wt) == [wt.resolve()]


def test_no_repository_gives_no_roots(tmp_path, monkeypatch):
    from gymbro_ml.data import privacy

    monkeypatch.setattr(privacy, "find_repo_root", lambda start=None: None)
    assert repository_roots(tmp_path) == []


def test_human_data_in_the_main_checkout_is_refused_when_running_from_a_worktree(tmp_path):
    main, wt = layout(tmp_path)
    p = dataset(main / "ml" / "data")
    with pytest.raises(ContractError, match="inside a Git repository"):
        check_dataset_location(load_manifest(p), p, wt)


def test_human_data_in_a_sibling_worktree_is_refused(tmp_path):
    main, wt = layout(tmp_path)
    p = dataset(wt / "ml" / "data")
    with pytest.raises(ContractError):
        check_dataset_location(load_manifest(p), p, main)


def test_human_data_in_another_checkouts_private_folder_is_refused(tmp_path):
    # That checkout's branch may not ignore ml/private (this layout's main does not).
    main, wt = layout(tmp_path)
    p = dataset(main / "ml" / "private" / "study")
    with pytest.raises(ContractError):
        check_dataset_location(load_manifest(p), p, wt)


@pytest.mark.parametrize(
    "where,synthetic,expected",
    [
        ("wt/ml/runs/r1", False, "runs-dir"),
        ("wt/ml/private/out", False, "private-dir"),
        ("outside/out", False, "outside-repo"),
        ("main/ml/out", True, "inside-repo"),  # synthetic outputs may go anywhere
        ("wt/ml/runs-old", True, "inside-repo"),
    ],
)
def test_allowed_output_locations(tmp_path, where, synthetic, expected):
    _, wt = layout(tmp_path)
    assert check_output_location(tmp_path / where, synthetic, wt) == {"synthetic": synthetic, "location": expected}


@pytest.mark.parametrize("where", ["main/ml/out", "wt/reports", "wt/ml/runs-old", "main", "main/ml/runs/r1",
                                   "main/ml/private/out"])
def test_human_outputs_in_tracked_folders_are_refused_with_allowed_places(tmp_path, where):
    main, wt = layout(tmp_path)
    with pytest.raises(ContractError) as exc:
        check_output_location(tmp_path / where, False, wt)
    msg = str(exc.value)
    assert str(wt / "ml" / "private") in msg and str(wt / "ml" / "runs") in msg
    # Only the running checkout's folders are offered as safe places.
    assert f"{main / 'ml' / 'private'} or" not in msg and "outside" in msg


@pytest.mark.skipif(sys.platform != "win32", reason="Windows paths are case-insensitive; POSIX paths are not")
def test_output_letter_case_cannot_slip_past_on_windows(tmp_path):
    main, wt = layout(tmp_path)
    with pytest.raises(ContractError):
        check_output_location(Path(str(main / "ml" / "out").upper()), False, wt)
    upper_runs = Path(str(wt).upper()) / "ML" / "RUNS" / "x"
    assert check_output_location(upper_runs, False, wt)["location"] == "runs-dir"
