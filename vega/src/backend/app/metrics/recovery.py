"""The missed-recovery checks: too many days without rest, or poor recovery markers.

Training breaks the body down and rest builds it back up, like a field that
needs fallow seasons. Two signs that rest is missing:

- days without rest: ``REST_DAY_LIMIT`` or more training days in a row;
- recovery markers: HRV (heart-rate variability, the variation in milliseconds
  between heartbeats, which drops when the body is stressed) well below its
  usual level while the resting heart rate is well above its usual level.

Days are UTC calendar days, as in ``daily_metrics``.
"""

import datetime as dt
from collections.abc import Collection, Mapping
from dataclasses import dataclass

REST_DAY_LIMIT = 10
"""10 or more days in a row with at least one activity each is "no rest day in 10 days"."""

RECENT_DAYS = 7
BASELINE_DAYS = 28
"""The recent level is the average of the 7 days ending on the day checked. The usual
level (the baseline) is the average of the 28 days before those 7.

The baseline leaves the recent days out: if it included them, a week of poor
recovery would pull the baseline toward itself and hide part of the drop.
"""

MIN_RECENT_VALUES = 4
MIN_BASELINE_VALUES = 14
"""Each average needs readings on at least half its days (4 of 7, 14 of 28)."""

HRV_LOW_PCT = 90.0
"""Recent HRV below 90 % of the baseline (as shown, to one decimal; 90.0 is not below)."""

RESTING_HR_RISE_BPM = 5.0
"""Recent resting heart rate up 5 bpm or more on the baseline (to one decimal)."""


@dataclass(frozen=True, slots=True)
class RecoveryMarkers:
    """HRV and resting heart rate on one day, recent against usual."""

    day: dt.date
    hrv_7d_ms: float  # average HRV of the 7 days ending on ``day``
    hrv_baseline_ms: float  # average HRV of the 28 days before those 7
    hrv_pct_of_baseline: float  # hrv_7d_ms / hrv_baseline_ms * 100
    resting_hr_7d: float  # bpm
    resting_hr_baseline: float
    resting_hr_rise_bpm: float  # resting_hr_7d - resting_hr_baseline
    poor: bool  # HRV below HRV_LOW_PCT and resting heart rate up RESTING_HR_RISE_BPM or more


def days_without_rest(training_days: Collection[dt.date], day: dt.date) -> int:
    """How many days in a row, ending on ``day``, had at least one activity.

    0 when ``day`` itself was a rest day.
    """
    count = 0
    while day - dt.timedelta(days=count) in training_days:
        count += 1
    return count


def _readings_between(
    values: Mapping[dt.date, float], first: dt.date, last: dt.date
) -> list[float]:
    return [v for d, v in values.items() if first <= d <= last and v is not None]


def recovery_markers(
    hrv_ms: Mapping[dt.date, float],
    resting_hr: Mapping[dt.date, float],
    day: dt.date,
) -> RecoveryMarkers | None:
    """HRV and resting heart rate of the last 7 days against the 28 days before them.

    ``hrv_ms`` and ``resting_hr`` map a day to that day's reading; days without
    a reading are left out. Returns None when either average lacks readings
    (see ``MIN_RECENT_VALUES`` and ``MIN_BASELINE_VALUES``).
    """
    recent_first = day - dt.timedelta(days=RECENT_DAYS - 1)
    base_last = recent_first - dt.timedelta(days=1)
    base_first = base_last - dt.timedelta(days=BASELINE_DAYS - 1)
    spans = []
    for values in (hrv_ms, resting_hr):
        recent = _readings_between(values, recent_first, day)
        base = _readings_between(values, base_first, base_last)
        if len(recent) < MIN_RECENT_VALUES or len(base) < MIN_BASELINE_VALUES:
            return None
        spans.append((sum(recent) / len(recent), sum(base) / len(base)))
    (hrv_recent, hrv_base), (rhr_recent, rhr_base) = spans
    pct = round(hrv_recent / hrv_base * 100, 1)
    rise = round(rhr_recent - rhr_base, 1)
    return RecoveryMarkers(
        day=day,
        hrv_7d_ms=round(hrv_recent, 1),
        hrv_baseline_ms=round(hrv_base, 1),
        hrv_pct_of_baseline=pct,
        resting_hr_7d=round(rhr_recent, 1),
        resting_hr_baseline=round(rhr_base, 1),
        resting_hr_rise_bpm=rise,
        poor=pct < HRV_LOW_PCT and rise >= RESTING_HR_RISE_BPM,
    )
