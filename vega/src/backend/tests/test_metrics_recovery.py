"""Tests for the missed-recovery checks: days without rest, and HRV with resting heart rate.

HRV (heart-rate variability) is the variation in time between heartbeats, in
milliseconds; it drops when the body is not recovering. The recent 7 days are
compared with the 28 days before them.
"""

import datetime as dt

import pytest

from app.metrics import RecoveryMarkers, days_without_rest, recovery_markers

DAY = dt.date(2026, 11, 29)


def _days(first_offset, last_offset):
    """The days from DAY + first_offset to DAY + last_offset, inclusive."""
    return [DAY + dt.timedelta(days=k) for k in range(first_offset, last_offset + 1)]


def test_days_without_rest_counts_training_days_in_a_row_ending_on_the_day():
    training = set(_days(-9, 0)) | {DAY - dt.timedelta(days=12)}

    assert days_without_rest(training, DAY) == 10
    assert days_without_rest(training, DAY - dt.timedelta(days=1)) == 9
    assert days_without_rest(training, DAY + dt.timedelta(days=1)) == 0  # a rest day
    assert days_without_rest(set(), DAY) == 0


def _recovery(baseline_hrv=60.0, recent_hrv=48.0, baseline_rhr=50.0, recent_rhr=56.0):
    """28 baseline days (DAY-34 to DAY-7), then the 7 recent days (DAY-6 to DAY)."""
    hrv = {d: baseline_hrv for d in _days(-34, -7)} | {d: recent_hrv for d in _days(-6, 0)}
    rhr = {d: baseline_rhr for d in _days(-34, -7)} | {d: recent_rhr for d in _days(-6, 0)}
    return hrv, rhr


def test_low_hrv_with_a_raised_resting_heart_rate_is_poor_recovery():
    hrv, rhr = _recovery()

    assert recovery_markers(hrv, rhr, DAY) == RecoveryMarkers(
        day=DAY,
        hrv_7d_ms=48.0,
        hrv_baseline_ms=60.0,
        hrv_pct_of_baseline=80.0,
        resting_hr_7d=56.0,
        resting_hr_baseline=50.0,
        resting_hr_rise_bpm=6.0,
        poor=True,
    )


def test_the_baseline_is_the_28_days_before_the_recent_7():
    # DAY-34 is the oldest baseline day and DAY-35 is outside: (27 * 60 + 32) / 28 = 59.0.
    hrv, rhr = _recovery()
    hrv[DAY - dt.timedelta(days=34)] = 32.0
    hrv[DAY - dt.timedelta(days=35)] = 1.0

    assert recovery_markers(hrv, rhr, DAY).hrv_baseline_ms == 59.0


@pytest.mark.parametrize(
    ("recent_hrv", "recent_rhr", "poor"),
    [
        (54.0, 56.0, False),  # HRV exactly 90 %: not below
        (53.9, 56.0, True),  # 89.8 %
        (48.0, 55.0, True),  # resting heart rate up exactly 5 bpm
        (48.0, 54.9, False),  # up 4.9 bpm
    ],
)
def test_hrv_must_be_below_90_percent_and_resting_heart_rate_up_5_or_more(
    recent_hrv, recent_rhr, poor
):
    hrv, rhr = _recovery(recent_hrv=recent_hrv, recent_rhr=recent_rhr)

    assert recovery_markers(hrv, rhr, DAY).poor is poor


def test_no_markers_without_hrv_or_resting_heart_rate():
    hrv, rhr = _recovery()

    assert recovery_markers({}, rhr, DAY) is None
    assert recovery_markers(hrv, {}, DAY) is None


@pytest.mark.parametrize(("recent_days", "measured"), [(3, False), (4, True)])
def test_markers_need_4_of_the_7_recent_days(recent_days, measured):
    hrv, rhr = _recovery()
    kept = {d: v for d, v in hrv.items() if d < DAY - dt.timedelta(days=6 - recent_days)}

    assert (recovery_markers(kept, rhr, DAY) is not None) is measured


@pytest.mark.parametrize(("baseline_days", "measured"), [(13, False), (14, True)])
def test_markers_need_14_of_the_28_baseline_days(baseline_days, measured):
    hrv, rhr = _recovery()
    baseline = sorted(d for d in rhr if d <= DAY - dt.timedelta(days=7))
    kept = {d: v for d, v in rhr.items() if d not in baseline[baseline_days:]}

    assert (recovery_markers(hrv, kept, DAY) is not None) is measured
