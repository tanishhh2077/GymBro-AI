"""Location guard for datasets (risk R11).

Human (non-synthetic) manifests, traces and annotations identify people, so
they must never sit where Git would track them and a push could publish them.
They are allowed only outside every checkout of the repository (the main
checkout and all its worktrees) or under a checkout's `ml/private/`, and
outputs derived from them also under `ml/runs/` (both ignored by
`ml/.gitignore`). Each file a loader reads must also carry the same
provenance kind as its manifest entry, so a manifest cannot relabel human
data as synthetic. The check uses path containment after
resolving links, with case-insensitive comparison on Windows; it does not run
Git. `ml/private/` and `ml/runs/` count as safe only in the checkout this code
runs from, and only while that checkout's `ml/.gitignore` lists them: another
checkout's branch may lack the ignore file, so `git add -A` there would commit
the data.
"""
from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Sequence

from ..contracts import ContractError, DatasetManifest, Provenance, RecordingEntry
from .manifest import resolve_path

PRIVATE_DIR = ("ml", "private")
RUNS_DIR = ("ml", "runs")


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


def _read_pointer(path: Path, base: Path, prefix: str = "") -> Path | None:
    """Read a one-line path file Git writes (`.git` file, `gitdir`, `commondir`).
    Relative paths are relative to `base`. Missing or unreadable -> None."""
    try:
        text = path.read_text(encoding="utf-8").strip()
    except (OSError, UnicodeDecodeError):
        return None
    if prefix:
        if not text.startswith(prefix):
            return None
        text = text[len(prefix):].strip()
    if not text:
        return None
    target = Path(text)
    return (target if target.is_absolute() else base / target).resolve()


def _common_dir(root: Path) -> Path | None:
    """The shared `.git` folder of the repository `root` belongs to."""
    git = root / ".git"
    if git.is_dir():
        return git.resolve()
    gitdir = _read_pointer(git, root, "gitdir:")
    if gitdir is None:
        return None
    common = _read_pointer(gitdir / "commondir", gitdir)
    if common is None and gitdir.parent.name == "worktrees":
        common = gitdir.parent.parent
    return common if common is not None and common.is_dir() else None


def repository_roots(start: Path | None = None) -> list[Path]:
    """Every working folder of the repository containing `start` (default: this
    module's folder): that checkout first, then the main checkout and every
    other worktree, read from Git's own bookkeeping files without running Git.
    Entries that are missing, unreadable or point at deleted folders are skipped."""
    root = find_repo_root(start)
    if root is None:
        return []
    roots = [root.resolve()]
    common = _common_dir(root)
    if common is not None:
        others: list[Path] = []
        if common.name == ".git":  # not a bare repository: it has a main checkout
            others.append(common.parent)
        worktrees = common / "worktrees"
        try:
            entries = sorted(worktrees.iterdir()) if worktrees.is_dir() else []
        except OSError:
            entries = []
        for entry in entries:
            dot_git = _read_pointer(entry / "gitdir", entry)
            if dot_git is not None and dot_git.parent.is_dir():
                others.append(dot_git.parent)
        seen = {os.path.normcase(roots[0])}
        for other in others:
            key = os.path.normcase(other)
            if key not in seen and (other / ".git").exists():
                seen.add(key)
                roots.append(other)
    return roots


def _roots_or_error(repo_root: Path | None, where: str) -> list[Path]:
    roots = repository_roots(repo_root) if repo_root is not None else repository_roots()
    if not roots and repo_root is not None:
        roots = [Path(repo_root).resolve()]
    if not roots:
        raise ContractError(where, "cannot find the repository root to check the location; pass repo_root")
    return roots


def _ignore_file_lists(root: Path, folder: str) -> bool:
    """True when `<root>/ml/.gitignore` has a plain entry for `folder`
    (`folder`, `folder/`, `/folder` or `/folder/`) and no negation line (`!...`)
    mentions it. Patterns are not expanded. Only trailing whitespace is removed,
    because Git keeps leading spaces as part of a pattern."""
    try:
        lines = [line.rstrip() for line in (root / "ml" / ".gitignore").read_text(encoding="utf-8").splitlines()]
    except (OSError, UnicodeDecodeError):
        return False
    if any(line.startswith("!") and folder in line for line in lines):
        return False
    return any(line.strip("/") == folder for line in lines if not line.startswith("#"))


def _classify(path: Path, roots: list[Path], ignored: tuple[tuple[str, tuple[str, ...]], ...]) -> str:
    """Location of `path` relative to the innermost repository root containing
    it: one of the `ignored` labels, "inside-repo" or "outside-repo". An ignored
    label applies only in roots[0], the running checkout, and only while its
    ml/.gitignore lists that folder."""
    containing = [r for r in roots if is_within(path, r)]
    if not containing:
        return "outside-repo"
    root = max(containing, key=lambda r: len(str(r)))
    if os.path.normcase(str(root)) != os.path.normcase(str(roots[0])):
        return "inside-repo"
    for label, parts in ignored:
        if is_within(path, root.joinpath(*parts)) and _ignore_file_lists(root, parts[-1]):
            return label
    return "inside-repo"


_DATA_PLACES = (("private-dir", PRIVATE_DIR),)
_OUTPUT_PLACES = (("private-dir", PRIVATE_DIR), ("runs-dir", RUNS_DIR))


def check_dataset_location(
    manifest: DatasetManifest, manifest_path: Path, repo_root: Path | None = None
) -> dict[str, Any]:
    """Refuse a non-synthetic dataset whose manifest or referenced files lie in
    a Git-tracked part of any checkout of the repository (main checkout or
    worktree). `repo_root` is any folder inside the repository; by default the
    one this code runs from. Returns {"synthetic", "location" (of the manifest
    file), "checkedFiles"}; raises ContractError listing every offending file."""
    roots = _roots_or_error(repo_root, str(manifest_path))
    synthetic = all(r.provenance.kind == "synthetic" for r in manifest.recordings)

    files: list[tuple[str, Path]] = [("manifest file", Path(manifest_path).resolve())]
    for i, r in enumerate(manifest.recordings):
        files.append((f"recordings[{i}].poseTrace", resolve_path(manifest, r.pose_trace)))
        files.extend(
            (f"recordings[{i}].annotations[{j}]", resolve_path(manifest, a)) for j, a in enumerate(r.annotations)
        )

    if not synthetic:
        tracked = [(label, path) for label, path in files if _classify(path, roots, _DATA_PLACES) == "inside-repo"]
        if tracked:
            listing = "; ".join(f"{label} {path}" for label, path in tracked)
            places = str(roots[0].joinpath(*PRIVATE_DIR)) + " (only while ml/.gitignore lists private/)"
            raise ContractError(
                str(manifest_path),
                f"non-synthetic data inside a Git repository where it could be committed: {listing}. "
                f"Move the dataset outside every checkout or under ml/private/ (ignored by Git): {places}.",
            )
    return {
        "synthetic": synthetic,
        "location": _classify(files[0][1], roots, _DATA_PLACES),
        "checkedFiles": len(files),
    }


def check_input_location(paths: Sequence[Path], synthetic: bool, repo_root: Path | None = None) -> str:
    """Refuse non-synthetic input files (for example pilot exports read without a
    manifest) inside a tracked part of any checkout, on the same rules as
    check_dataset_location. Returns the location of the first file."""
    if not paths:
        raise ContractError("input", "no input files to check")
    roots = _roots_or_error(repo_root, str(paths[0]))
    resolved = [Path(path).resolve() for path in paths]
    if not synthetic:
        tracked = [path for path in resolved if _classify(path, roots, _DATA_PLACES) == "inside-repo"]
        if tracked:
            places = str(roots[0].joinpath(*PRIVATE_DIR)) + " (only while ml/.gitignore lists private/)"
            raise ContractError(
                str(tracked[0]),
                f"{len(tracked)} non-synthetic input file(s) inside a Git repository where they could be committed. "
                f"Move them outside every checkout or under ml/private/ (ignored by Git): {places}.",
            )
    return _classify(resolved[0], roots, _DATA_PLACES)


def check_output_location(out_dir: Path, synthetic: bool, repo_root: Path | None = None) -> dict[str, Any]:
    """Refuse an output folder for non-synthetic results inside a tracked part of
    any checkout. Allowed: outside every checkout, or under a checkout's
    ml/private/ or ml/runs/ (both ignored by Git). Synthetic outputs may go
    anywhere; their location is still recorded."""
    roots = _roots_or_error(repo_root, str(out_dir))
    location = _classify(Path(out_dir).resolve(), roots, _OUTPUT_PLACES)
    if not synthetic and location == "inside-repo":
        places = (f"{roots[0].joinpath(*PRIVATE_DIR)} or {roots[0].joinpath(*RUNS_DIR)} "
                  "(only while ml/.gitignore lists them)")
        raise ContractError(
            str(out_dir),
            "outputs from non-synthetic data would be inside a Git repository where they could be committed. "
            f"Write them outside every checkout, or under ml/private/ or ml/runs/: {places}.",
        )
    return {"synthetic": synthetic, "location": location}
