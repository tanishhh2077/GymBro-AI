"""Grouped K-fold cross-validation helpers for choosing detector settings on
train only, so the dev partition is not spent on every idea.

A group is kept whole inside one fold, so recordings that likely share a person
or a source video never sit on both sides of a fit/held-out boundary.
"""
from __future__ import annotations

from collections import defaultdict
from typing import Callable, Iterable, Mapping

from ..contracts import ContractError


def prefix_group(recording_id: str) -> str:
    """The text before the last underscore. RepCount-style IDs (`stu10_12`)
    share this prefix per source; without participant IDs it is the most
    conservative grouping available."""
    return recording_id.rsplit("_", 1)[0]


def assign_folds(recording_ids: Iterable[str], k: int, group_of: Callable[[str], str]) -> dict[str, int]:
    """Deterministic fold per recording: groups, largest first (ties by name),
    each go to the fold that currently holds the fewest recordings (ties to the
    lowest fold number). Independent of input order."""
    if not isinstance(k, int) or k < 2:
        raise ContractError("k", f"must be an integer >= 2, got {k!r}")
    groups: dict[str, list[str]] = defaultdict(list)
    for rid in sorted(set(recording_ids)):
        groups[group_of(rid)].append(rid)
    if len(groups) < k:
        raise ContractError("k", f"{k} folds need at least {k} groups, got {len(groups)}")
    sizes = [0] * k
    folds: dict[str, int] = {}
    for name, members in sorted(groups.items(), key=lambda g: (-len(g[1]), g[0])):
        fold = min(range(k), key=lambda f: (sizes[f], f))
        sizes[fold] += len(members)
        for rid in members:
            folds[rid] = fold
    return folds


def choose_variant(scores: Mapping[str, tuple[float, float | None]], distance: Mapping[str, float]) -> str:
    """The variant with the highest within-one accuracy; ties go to the lower
    normalized count error (missing counts as worst), then to the variant
    closest to the default, then by name."""
    if not scores:
        raise ContractError("scores", "need at least one variant")

    def key(name: str) -> tuple[float, float, float, str]:
        within, nce = scores[name]
        return (-within, float("inf") if nce is None else nce, distance[name], name)

    return min(scores, key=key)
