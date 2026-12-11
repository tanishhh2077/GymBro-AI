"""The input of the checks that look across many sessions (fast start, plateau).

Those checks read the numbers stored when each activity was imported (its
summary and its splits), not the per-second samples, so they work for every
activity already in the database and never load a stream.
"""

import datetime as dt
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True, slots=True)
class SessionRecord:
    """One stored activity, as the history-based checks read it."""

    activity_id: int
    day: dt.date  # the UTC calendar day the activity started on
    sport: str  # run, ride, swim, strength or other
    elapsed_s: float
    distance_m: float | None
    avg_hr: float | None  # average heart rate in bpm, None without heart rate
    # The splits as stored in activities.metrics["splits"]: dicts with distance_m,
    # elapsed_s, pace_s, avg_hr and partial (see ``splits.Split``).
    splits: Sequence[Mapping[str, Any]]


def full_split_paces(splits: Sequence[Mapping[str, Any]]) -> list[float]:
    """The paces of the full splits, leaving out a shorter last split."""
    return [float(split["pace_s"]) for split in splits if not split.get("partial")]
