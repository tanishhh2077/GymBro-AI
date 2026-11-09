"""Participant-separated dataset splits in `gymbro.split` v1 format.

A split file:

    {"format": "gymbro.split", "version": 1, "datasetId": "...",
     "groupBy": "participant", "seed": 0,
     "fractions": {"train": 0.6, "dev": 0.2, "test": 0.2},
     "participantSeparation": "participant" | "recording-only",
     "partitions": {"train": [recordingId, ...], "dev": [...], "test": [...]}}

Whole groups are assigned, never single frames or windows, so one person's
correlated observations cannot sit on both sides of an evaluation (R05).
Fractions apply to the number of groups, not recordings. A recording whose
participant is unknown can only be split when the caller allows it; it then
forms its own group (or joins the other recordings of its session), and the
split says "recording-only" so a report cannot claim participant separation.
"""
from __future__ import annotations

import math
import random
from pathlib import Path
from typing import Any

from ..contracts import (
    FORMAT_VERSION,
    SPLIT_FORMAT,
    ContractError,
    DatasetManifest,
    check_header,
    finite,
    load_json,
    write_json,
)
from ._fields import check_keys, prefixed, require_id, require_list, require_object

PARTITIONS = ("train", "dev", "test")
SEPARATIONS = ("participant", "recording-only")
_KEYS = {"format", "version", "datasetId", "groupBy", "seed", "fractions", "participantSeparation", "partitions"}


def _check_fractions(fractions: Any, where: str = "fractions") -> dict[str, float]:
    if not isinstance(fractions, dict) or set(fractions) != set(PARTITIONS):
        raise ContractError(where, f"must have exactly the keys {', '.join(PARTITIONS)}; got {fractions!r}")
    for name in PARTITIONS:
        value = fractions[name]
        if not finite(value) or value <= 0:
            raise ContractError(f"{where}.{name}", f"each partition needs a positive finite fraction, got {value!r}")
    total = sum(fractions[name] for name in PARTITIONS)
    if abs(total - 1.0) > 1e-9:
        raise ContractError(where, f"must sum to 1, got {total!r}")
    return {name: fractions[name] for name in PARTITIONS}


def _group_key(r) -> tuple[str, str]:
    # Tagged keys so a participant called "x" never merges with a recording called "x".
    if r.participant_id is not None:
        return ("participant", r.participant_id)
    if r.session_id is not None:
        return ("session", r.session_id)
    return ("recording", r.recording_id)


def _group_counts(n: int, fractions: dict[str, float]) -> list[int]:
    """Largest-remainder allocation of n groups; ties go to the earlier partition."""
    exact = [n * fractions[p] for p in PARTITIONS]
    counts = [math.floor(x) for x in exact]
    order = sorted(range(len(PARTITIONS)), key=lambda i: (-(exact[i] - counts[i]), i))
    for i in order[: n - sum(counts)]:
        counts[i] += 1
    return counts


def make_split(
    manifest: DatasetManifest,
    fractions: dict[str, float],
    seed: int,
    allow_unknown_participants: bool = False,
) -> dict[str, Any]:
    """Assign whole participant groups to train/dev/test deterministically.

    The result depends only on the set of recordings, the fractions and the
    seed: group keys are sorted before a `random.Random(seed)` shuffle, so
    neither manifest order nor Python's per-process string hashing matters.
    """
    fractions = _check_fractions(fractions)
    if not isinstance(seed, int) or isinstance(seed, bool):
        raise ContractError("seed", f"expected an integer, got {seed!r}")
    unknown = sorted(r.recording_id for r in manifest.recordings if r.participant_id is None)
    if unknown and not allow_unknown_participants:
        raise ContractError(
            "participantId",
            f"recordings with unknown participant: {', '.join(map(repr, unknown))}; a participant-separated "
            "split is impossible. Pass allow_unknown_participants=True for a recording-only split.",
        )
    groups: dict[tuple[str, str], list[str]] = {}
    for r in manifest.recordings:
        groups.setdefault(_group_key(r), []).append(r.recording_id)
    keys = sorted(groups)
    random.Random(seed).shuffle(keys)
    counts = _group_counts(len(keys), fractions)
    empty = [p for p, c in zip(PARTITIONS, counts) if c == 0]
    if empty:
        raise ContractError(
            "partitions",
            f"with {len(keys)} participant group(s), partition(s) {', '.join(empty)} would be empty; "
            f"train, dev and test each need at least one group. Add participants or change the fractions.",
        )
    partitions: dict[str, list[str]] = {}
    start = 0
    for name, count in zip(PARTITIONS, counts):
        partitions[name] = sorted(rid for key in keys[start : start + count] for rid in groups[key])
        start += count
    return {
        "format": SPLIT_FORMAT,
        "version": FORMAT_VERSION,
        "datasetId": manifest.dataset_id,
        "groupBy": "participant",
        "seed": seed,
        "fractions": fractions,
        "participantSeparation": "recording-only" if unknown else "participant",
        "partitions": partitions,
    }


def parse_split(obj: Any, where: str) -> dict[str, Any]:
    """Check a split's structure (not its agreement with a manifest)."""
    check_header(obj, SPLIT_FORMAT, where)
    try:
        check_keys(obj, _KEYS, set(), "")
        require_id(obj["datasetId"], "datasetId")
        if obj["groupBy"] != "participant":
            raise ContractError("groupBy", f"only 'participant' is supported, got {obj['groupBy']!r}")
        seed = obj["seed"]
        if not isinstance(seed, int) or isinstance(seed, bool):
            raise ContractError("seed", f"expected an integer, got {seed!r}")
        _check_fractions(obj["fractions"])
        if obj["participantSeparation"] not in SEPARATIONS:
            raise ContractError("participantSeparation", f"must be one of {', '.join(SEPARATIONS)}")
        parts = require_object(obj["partitions"], "partitions")
        if set(parts) != set(PARTITIONS):
            raise ContractError("partitions", f"must have exactly the keys {', '.join(PARTITIONS)}; got {sorted(parts)}")
        for name in PARTITIONS:
            for i, rid in enumerate(require_list(parts[name], f"partitions.{name}")):
                require_id(rid, f"partitions.{name}[{i}]")
    except ContractError as exc:
        raise prefixed(where, exc) from None
    return obj


def validate_split(split: Any, manifest: DatasetManifest, where: str = "split") -> None:
    """Reject a split that does not cover the manifest exactly once or that puts
    one participant or session in more than one partition. Every offending ID
    is listed so the split can be repaired in one pass."""
    parse_split(split, where)
    if split["datasetId"] != manifest.dataset_id:
        raise ContractError(f"{where}: datasetId", f"{split['datasetId']!r} does not match manifest {manifest.dataset_id!r}")
    by_id = {r.recording_id: r for r in manifest.recordings}
    placed: dict[str, list[str]] = {}
    for name in PARTITIONS:
        for rid in split["partitions"][name]:
            placed.setdefault(rid, []).append(name)
    problems: list[str] = []
    ghosts = sorted(set(placed) - set(by_id))
    if ghosts:
        problems.append(f"recordings not in the manifest: {', '.join(map(repr, ghosts))}")
    missing = sorted(set(by_id) - set(placed))
    if missing:
        problems.append(f"manifest recordings missing from every partition: {', '.join(map(repr, missing))}")
    repeated = sorted(rid for rid, names in placed.items() if len(names) > 1)
    if repeated:
        problems.append(
            "recordings listed more than once: "
            + "; ".join(f"{rid!r} in {', '.join(placed[rid])}" for rid in repeated)
        )
    if split["participantSeparation"] == "participant":
        anonymous = sorted(rid for rid, r in by_id.items() if r.participant_id is None)
        if anonymous:
            problems.append(
                "participantSeparation is 'participant' but these recordings have unknown participants: "
                + ", ".join(map(repr, anonymous))
            )
    for label, attr in (("participant", "participant_id"), ("session", "session_id")):
        homes: dict[str, dict[str, list[str]]] = {}
        for rid, names in placed.items():
            r = by_id.get(rid)
            key = getattr(r, attr) if r is not None else None
            if key is None:
                continue
            for name in names:
                homes.setdefault(key, {}).setdefault(name, []).append(rid)
        for key in sorted(homes):
            if len(homes[key]) > 1:
                detail = "; ".join(
                    f"{name}: {', '.join(map(repr, sorted(homes[key][name])))}"
                    for name in PARTITIONS if name in homes[key]
                )
                problems.append(f"{label} {key!r} appears in more than one partition ({detail})")
    if problems:
        raise ContractError(where, "; ".join(problems))


def load_split(path: Path | str) -> dict[str, Any]:
    return parse_split(load_json(path), str(path))


def write_split(path: Path | str, split: dict[str, Any]) -> None:
    parse_split(split, str(path))
    write_json(path, split)
