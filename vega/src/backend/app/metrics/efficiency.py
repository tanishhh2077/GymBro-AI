"""Zone-2 efficiency and the plateau flag.

Zone-2 efficiency is how far an athlete travels per heartbeat at an easy,
aerobic effort (zone 2: 60 to 70 % of maximum heart rate). It is speed divided
by heart rate, shown as metres per heartbeat. As aerobic fitness grows the
same heart rate carries the athlete faster, so efficiency rises. A plateau is
that rise stopping: like a savings account whose balance grew every month and
then stopped growing. Computed when needed (for example by the training log)
from the stored splits, separately for runs and rides, because a bike covers
far more ground per heartbeat than a runner.
"""

import datetime as dt
from collections.abc import Sequence
from dataclasses import dataclass

from app.metrics.drift import is_steady
from app.metrics.history import SessionRecord, full_split_paces

ZONE2_LOW_PCT, ZONE2_HIGH_PCT = 60, 70
"""Zone 2 in % of maximum heart rate: 60 included, 70 not (as in ``zones``)."""

ZONE2_MIN_S = 20 * 60
"""A session counts once it has at least 20 minutes of splits in zone 2."""

EFFICIENCY_SPORTS = ("run", "ride")

PLATEAU_WINDOW_DAYS = 28
"""Flatness is judged over 4 weeks (28 days) ending on the day checked."""

PLATEAU_MIN_SESSIONS = 6
PLATEAU_MIN_PER_HALF = 2
"""The 4 weeks need 6 zone-2 sessions, at least 2 in each two-week half."""

PLATEAU_FLAT_PCT = 1.0
"""Flat: the second half's average efficiency is within 1 % (inclusive) of the first's.

The same 1 % is the bar for the rise before a plateau, which must be more than 1 %.
"""


@dataclass(frozen=True, slots=True)
class Zone2Effort:
    """The zone-2 efficiency of one session."""

    activity_id: int
    day: dt.date
    sport: str
    efficiency: float  # metres per heartbeat over the session's zone-2 splits
    zone2_s: float  # seconds of splits in zone 2


@dataclass(frozen=True, slots=True)
class Plateau:
    """The plateau check of one sport on one day."""

    sport: str
    day: dt.date  # the last day of the 4 weeks checked
    sessions: int  # zone-2 sessions in those 4 weeks
    first_half_efficiency: float  # average over the first two weeks, metres per heartbeat
    second_half_efficiency: float  # average over the last two weeks
    change_pct: float  # (second - first) / first * 100
    previous_change_pct: float | None  # the same for the 4 weeks before; None without them
    activity_ids: tuple[int, ...]  # the zone-2 sessions of both 4-week spans, oldest first
    plateau: bool


def zone2_effort(session: SessionRecord, max_hr: float | None) -> Zone2Effort | None:
    """Zone-2 efficiency of a steady run or ride, from its stored splits.

    Only splits whose average heart rate is in zone 2 count: their total
    distance over their total time is the speed, and their time-weighted
    average heart rate is the heart rate. Returns None for other sports, without
    a maximum heart rate, when the session is not steady (``drift.is_steady``),
    or with less than ``ZONE2_MIN_S`` of zone-2 splits.

    Using only the zone-2 part means a long ride whose heart rate drifts above
    zone 2 in its last hours still counts, by its first hours.
    """
    if session.sport not in EFFICIENCY_SPORTS or max_hr is None:
        return None
    if not is_steady(full_split_paces(session.splits)):
        return None
    zone2 = [
        split
        for split in session.splits
        if split.get("avg_hr") is not None
        and max_hr * ZONE2_LOW_PCT <= split["avg_hr"] * 100 < max_hr * ZONE2_HIGH_PCT
        and split["elapsed_s"] > 0
    ]
    seconds = sum(float(split["elapsed_s"]) for split in zone2)
    if seconds < ZONE2_MIN_S:
        return None
    metres = sum(float(split["distance_m"]) for split in zone2)
    hr = sum(float(split["avg_hr"]) * float(split["elapsed_s"]) for split in zone2) / seconds
    return Zone2Effort(
        activity_id=session.activity_id,
        day=session.day,
        sport=session.sport,
        efficiency=round(metres / seconds / hr * 60, 4),
        zone2_s=seconds,
    )


def _window(
    efforts: Sequence[Zone2Effort], last_day: dt.date
) -> tuple[list[Zone2Effort], float, float, float] | None:
    """The efforts in the 28 days ending on ``last_day``, both halves' averages and the change.

    None when the window has fewer than ``PLATEAU_MIN_SESSIONS`` efforts or a
    half has fewer than ``PLATEAU_MIN_PER_HALF``.
    """
    first_day = last_day - dt.timedelta(days=PLATEAU_WINDOW_DAYS - 1)
    second_half_start = first_day + dt.timedelta(days=PLATEAU_WINDOW_DAYS // 2)
    inside = [e for e in efforts if first_day <= e.day <= last_day]
    first = [e.efficiency for e in inside if e.day < second_half_start]
    second = [e.efficiency for e in inside if e.day >= second_half_start]
    if len(inside) < PLATEAU_MIN_SESSIONS or min(len(first), len(second)) < PLATEAU_MIN_PER_HALF:
        return None
    first_mean, second_mean = sum(first) / len(first), sum(second) / len(second)
    change = round((second_mean - first_mean) / first_mean * 100, 1)
    return inside, first_mean, second_mean, change


def check_plateau(efforts: Sequence[Zone2Effort], sport: str, day: dt.date) -> Plateau | None:
    """Whether ``sport``'s zone-2 efficiency has reached a plateau by ``day``.

    The 28 days ending on ``day`` are split into two halves of 14 days. A
    plateau needs both:

    - flat now: the second half's average efficiency within ``PLATEAU_FLAT_PCT``
      of the first half's;
    - a rise before: the same comparison over the 28 days before that window
      shows a rise of more than ``PLATEAU_FLAT_PCT``.

    A plateau is a rise that stopped, so efficiency that has been flat all along
    is not one. Comparing half with half (rather than the highest with the
    lowest session) lets easy rides and long rides, which sit at different
    efficiencies, be mixed, as long as the athlete's week keeps the same mix.

    Returns None when the 28 days do not have enough sessions (see ``_window``).
    """
    own = sorted((e for e in efforts if e.sport == sport), key=lambda e: (e.day, e.activity_id))
    current = _window(own, day)
    if current is None:
        return None
    inside, first_mean, second_mean, change = current
    before = _window(own, day - dt.timedelta(days=PLATEAU_WINDOW_DAYS))
    previous_change = None if before is None else before[3]
    used = (before[0] if before is not None else []) + inside
    return Plateau(
        sport=sport,
        day=day,
        sessions=len(inside),
        first_half_efficiency=round(first_mean, 4),
        second_half_efficiency=round(second_mean, 4),
        change_pct=change,
        previous_change_pct=previous_change,
        activity_ids=tuple(e.activity_id for e in used),
        plateau=abs(change) <= PLATEAU_FLAT_PCT
        and previous_change is not None
        and previous_change > PLATEAU_FLAT_PCT,
    )
