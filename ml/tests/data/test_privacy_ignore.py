"""ml/private and ml/runs are safe only where Git actually ignores them.

Re-review repro: running from a worktree whose branch has ml/.gitignore, a
human dataset in the MAIN checkout's ml/private (whose branch has no such
ignore file) was accepted, though `git add -A` there would commit it."""
from pathlib import Path

import pytest

from gymbro_ml.contracts import ContractError
from gymbro_ml.data.manifest import load_manifest
from gymbro_ml.data.privacy import check_dataset_location, check_output_location

from .test_repository_roots import dataset, layout


def _ignore(root: Path, *entries: str) -> None:
    (root / "ml").mkdir(parents=True, exist_ok=True)
    (root / "ml" / ".gitignore").write_text("".join(f"{e}\n" for e in entries), encoding="utf-8")


def test_another_checkouts_private_folder_is_refused_even_with_an_ignore_file(tmp_path):
    main, wt = layout(tmp_path)
    _ignore(wt, ".venv/", "private/", "runs/")
    _ignore(main, "private/", "runs/")
    manifest = dataset(main / "ml" / "private" / "ds")
    with pytest.raises(ContractError, match="private"):
        check_dataset_location(load_manifest(manifest), manifest, repo_root=wt / "ml")
    with pytest.raises(ContractError):
        check_output_location(main / "ml" / "runs" / "x", synthetic=False, repo_root=wt / "ml")


def test_own_private_and_runs_need_an_ignore_file_that_lists_them(tmp_path):
    main, wt = layout(tmp_path)
    (wt / "ml" / ".gitignore").unlink()  # start from a branch without the ignore file
    manifest = dataset(wt / "ml" / "private" / "ds")
    with pytest.raises(ContractError):
        check_dataset_location(load_manifest(manifest), manifest, repo_root=wt / "ml")
    with pytest.raises(ContractError):
        check_output_location(wt / "ml" / "runs" / "x", synthetic=False, repo_root=wt / "ml")
    _ignore(wt, "private/")
    assert check_dataset_location(load_manifest(manifest), manifest, repo_root=wt / "ml")["location"] == "private-dir"
    with pytest.raises(ContractError):  # runs/ is still not listed
        check_output_location(wt / "ml" / "runs" / "x", synthetic=False, repo_root=wt / "ml")
    _ignore(wt, "private/", "/runs/")
    assert check_output_location(wt / "ml" / "runs" / "x", synthetic=False, repo_root=wt / "ml")["location"] == "runs-dir"


def test_synthetic_data_is_still_allowed_anywhere(tmp_path):
    main, wt = layout(tmp_path)
    manifest = dataset(main / "ml" / "private" / "ds", kind="synthetic")
    assert check_dataset_location(load_manifest(manifest), manifest, repo_root=wt / "ml")["synthetic"] is True


@pytest.mark.parametrize("content, trusted", [
    ("private/\r\n", True),
    ("private/\n!private/\n", False),   # a later negation makes Git track it again
    ("  private/\n", False),            # Git keeps leading spaces in the pattern
    ("# private/\n", False),
    ("sub/private/\n", False),
])
def test_ignore_file_reader_trusts_only_plain_unnegated_entries(tmp_path, content, trusted):
    main, wt = layout(tmp_path)
    (wt / "ml" / ".gitignore").write_bytes(content.encode("utf-8"))
    manifest = dataset(wt / "ml" / "private" / "ds")
    if trusted:
        assert check_dataset_location(load_manifest(manifest), manifest, repo_root=wt / "ml")["location"] == "private-dir"
    else:
        with pytest.raises(ContractError):
            check_dataset_location(load_manifest(manifest), manifest, repo_root=wt / "ml")
