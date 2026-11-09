"""Location guard for datasets (risk R11).

Human (non-synthetic) manifests, traces and annotations identify people, so
they must never sit where Git would track them and a push could publish them.
They are allowed only outside the repository or under `<repo>/ml/private/`
(ignored by `ml/.gitignore`). The check uses path containment after
resolving links, with case-insensitive comparison on Windows; it does not ask
Git, so it also holds before anything is staged and does not depend on a
particular ignore file being present.
"""
from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from ..contracts import ContractError, DatasetManifest, Provenance, RecordingEntry
from .manifest import resolve_path

PRIVATE_DIR = ("ml", "private")


def check_file_provenance(entry: RecordingEntry, provenance: Provenance, where: str) -> None:
    """Refuse a trace or annotation whose own provenance kind differs from its
    manifest entry. The location guard trusts the manifest's kind, so a file
    labeled human data under a "synthetic" entry would otherwise be processed
    inside the repository and reported as synthetic. Only the kind is compared;
    the free-text source may legitimately differ."""
    if provenance.kind != entry.provenance.kind:
        raise ContractError(
            where,
            f"provenance.kind {provenance.kind!r} does not match {entry.provenance.kind!r} in the manifest entry "
            f"for recording {entry.recording_id!r}; fix whichever label is wrong before using this file",
        )


def is_within(child: Path, parent: Path) -> bool:
    """True when `child` is `parent` or below it. Uses os.path.normcase, so on
    Windows `C:\\Repo` and `c:\\repo` are the same folder."""
    c = os.path.normcase(os.path.abspath(child))
    p = os.path.normcase(os.path.abspath(parent))
    return c == p or c.startswith(p.rstrip(os.sep) + os.sep)


def find_repo_root(start: Path | None = None) -> Path | None:
    """Nearest folder at or above `start` (default: this module's folder) that
    holds a `.git` entry. A worktree has a `.git` file, a clone a folder."""
    here = (start or Path(__file__).parent).resolve()
    for folder in (here, *here.parents):
        if (folder / ".git").exists():
            return folder
    return None


def _classify(path: Path, repo: Path, private: Path) -> str:
    if is_within(path, private):
        return "private-dir"
    if is_within(path, repo):
        return "inside-repo"
    return "outside-repo"


def check_dataset_location(
    manifest: DatasetManifest, manifest_path: Path, repo_root: Path | None = None
) -> dict[str, Any]:
    """Refuse a non-synthetic dataset whose manifest or referenced files lie in
    a Git-tracked part of the repository. Returns {"synthetic", "location"
    (of the manifest file), "checkedFiles"}; raises ContractError listing every
    offending file otherwise."""
    root = repo_root if repo_root is not None else find_repo_root()
    if root is None:
        raise ContractError(
            str(manifest_path), "cannot find the repository root to check the dataset location; pass repo_root"
        )
    repo = Path(root).resolve()
    private = repo.joinpath(*PRIVATE_DIR)
    synthetic = all(r.provenance.kind == "synthetic" for r in manifest.recordings)

    files: list[tuple[str, Path]] = [("manifest file", Path(manifest_path).resolve())]
    for i, r in enumerate(manifest.recordings):
        files.append((f"recordings[{i}].poseTrace", resolve_path(manifest, r.pose_trace)))
        files.extend(
            (f"recordings[{i}].annotations[{j}]", resolve_path(manifest, a)) for j, a in enumerate(r.annotations)
        )

    if not synthetic:
        tracked = [(label, path) for label, path in files if _classify(path, repo, private) == "inside-repo"]
        if tracked:
            listing = "; ".join(f"{label} {path}" for label, path in tracked)
            raise ContractError(
                str(manifest_path),
                f"non-synthetic data inside the Git repository where it could be committed: {listing}. "
                f"Move the dataset outside {repo} or under {private} (ml/private/, ignored by Git).",
            )
    return {
        "synthetic": synthetic,
        "location": _classify(files[0][1], repo, private),
        "checkedFiles": len(files),
    }
