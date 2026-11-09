"""Parse and validate `gymbro.dataset-manifest` v1 files (see ml/README.md).

The manifest is where identity and file locations enter the pipeline:

- `participantId` / `sessionId` must be present; `null` means unknown and is
  kept as None (never replaced by a recording ID or a made-up value).
- Every file path is a relative POSIX path that stays inside the manifest's
  folder after normalization, so a manifest cannot make the tooling read
  arbitrary files on the machine (for example `../../Users/...`).
- `synthetic: true` must describe every recording, and `synthetic: false`
  must describe none, so synthetic and human data are never mixed silently.
"""
from __future__ import annotations

import posixpath
import re
from pathlib import Path
from typing import Any

from ..contracts import (
    DATASET_MANIFEST_FORMAT,
    ContractError,
    DatasetManifest,
    RecordingEntry,
    check_header,
    load_json,
)
from ._fields import (
    check_keys,
    optional_str,
    parse_provenance,
    prefixed,
    require_bool,
    require_id,
    require_list,
    require_object,
)

_TOP_KEYS = {"format", "version", "datasetId", "synthetic", "recordings"}
_RECORDING_KEYS = {
    "recordingId", "participantId", "sessionId", "exercise", "view",
    "poseTrace", "annotations", "provenance",
}
_DRIVE = re.compile(r"^[A-Za-z]:")


def check_relative_path(value: Any, where: str) -> str:
    """Return `value` if it is a safe relative POSIX path inside the folder."""
    if not isinstance(value, str) or not value:
        raise ContractError(where, f"expected a non-empty relative path, got {value!r}")
    if "\\" in value:
        raise ContractError(where, f"use '/' separators, not backslashes: {value!r}")
    if value.startswith("/") or _DRIVE.match(value) or ":" in value:
        raise ContractError(where, f"must be relative to the manifest folder (no root, drive or ':'): {value!r}")
    depth = 0
    for part in value.split("/"):
        if part == "..":
            depth -= 1
            if depth < 0:
                raise ContractError(where, f"escapes the manifest folder: {value!r}")
        elif part not in ("", "."):
            depth += 1
    if depth == 0:
        raise ContractError(where, f"does not name a file: {value!r}")
    return value


def _parse_recording(value: Any, where: str) -> RecordingEntry:
    obj = require_object(value, where)
    check_keys(obj, _RECORDING_KEYS, set(), where)
    annotations = require_list(obj["annotations"], f"{where}.annotations")
    seen: set[str] = set()
    paths = []
    for i, a in enumerate(annotations):
        path = check_relative_path(a, f"{where}.annotations[{i}]")
        norm = posixpath.normpath(path)
        if norm in seen:
            raise ContractError(f"{where}.annotations[{i}]", f"duplicate annotation path {path!r}")
        seen.add(norm)
        paths.append(path)
    return RecordingEntry(
        recording_id=require_id(obj["recordingId"], f"{where}.recordingId"),
        participant_id=optional_str(obj["participantId"], f"{where}.participantId"),
        session_id=optional_str(obj["sessionId"], f"{where}.sessionId"),
        exercise=require_id(obj["exercise"], f"{where}.exercise"),
        view=require_id(obj["view"], f"{where}.view"),
        pose_trace=check_relative_path(obj["poseTrace"], f"{where}.poseTrace"),
        annotations=tuple(paths),
        provenance=parse_provenance(obj["provenance"], f"{where}.provenance"),
    )


def _check_cross_recording(recordings: list[RecordingEntry], synthetic: bool) -> None:
    ids: dict[str, int] = {}
    traces: dict[str, int] = {}
    session_owner: dict[str, tuple[str | None, int]] = {}
    for i, r in enumerate(recordings):
        where = f"recordings[{i}]"
        if r.recording_id in ids:
            raise ContractError(
                f"{where}.recordingId", f"{r.recording_id!r} already used by recordings[{ids[r.recording_id]}]"
            )
        ids[r.recording_id] = i
        trace = posixpath.normpath(r.pose_trace)
        if trace in traces:
            raise ContractError(
                f"{where}.poseTrace", f"{r.pose_trace!r} is also the trace of recordings[{traces[trace]}]"
            )
        traces[trace] = i
        if r.session_id is not None:
            owner = session_owner.setdefault(r.session_id, (r.participant_id, i))
            if owner[0] != r.participant_id:
                raise ContractError(
                    f"{where}.sessionId",
                    f"session {r.session_id!r} belongs to participant {owner[0]!r} in recordings[{owner[1]}], "
                    f"not {r.participant_id!r}",
                )
        is_syn = r.provenance.kind == "synthetic"
        if synthetic and not is_syn:
            raise ContractError(
                f"{where}.provenance.kind", f"is {r.provenance.kind!r} but the manifest says synthetic: true"
            )
        if not synthetic and is_syn:
            raise ContractError(
                f"{where}.provenance.kind",
                "is 'synthetic' but the manifest says synthetic: false; keep synthetic and human data in separate datasets",
            )


def parse_manifest(obj: Any, base_dir: Path | str, where: str) -> DatasetManifest:
    """Validate a parsed manifest. `base_dir` is the folder relative paths resolve
    against; files are not touched here (see load_manifest)."""
    check_header(obj, DATASET_MANIFEST_FORMAT, where)
    try:
        check_keys(obj, _TOP_KEYS, set(), "")
        dataset_id = require_id(obj["datasetId"], "datasetId")
        synthetic = require_bool(obj["synthetic"], "synthetic")
        raw = require_list(obj["recordings"], "recordings")
        if not raw:
            raise ContractError("recordings", "a manifest must list at least one recording")
        recordings = [_parse_recording(r, f"recordings[{i}]") for i, r in enumerate(raw)]
        _check_cross_recording(recordings, synthetic)
    except ContractError as exc:
        raise prefixed(where, exc) from None
    return DatasetManifest(dataset_id, synthetic, tuple(recordings), Path(base_dir))


def resolve_path(manifest: DatasetManifest, relative: str) -> Path:
    """Absolute path of a manifest-relative file, refusing anything that resolves
    (for example through a symbolic link) outside the manifest folder."""
    base = manifest.base_dir.resolve()
    target = (base / relative).resolve()
    if not target.is_relative_to(base):
        raise ContractError(relative, "resolves outside the manifest folder")
    return target


def _check_files(m: DatasetManifest, where: str) -> None:
    for i, r in enumerate(m.recordings):
        named = [(f"recordings[{i}].poseTrace", r.pose_trace)] + [
            (f"recordings[{i}].annotations[{j}]", a) for j, a in enumerate(r.annotations)
        ]
        for field, rel in named:
            try:
                target = resolve_path(m, rel)
            except ContractError as exc:
                raise ContractError(f"{where}: {field}", exc.detail) from None
            if not target.is_file():
                raise ContractError(f"{where}: {field}", f"{rel!r} does not exist")


def load_manifest(path: Path | str, check_files: bool = True) -> DatasetManifest:
    p = Path(path)
    m = parse_manifest(load_json(p), p.parent, str(p))
    if check_files:
        _check_files(m, str(p))
    return m
