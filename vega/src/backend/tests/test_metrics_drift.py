"""Tests for heart-rate drift and the steady-session rule.

Drift compares efficiency (speed divided by heart rate) in the second half of
the distance with the first half: drift % = (first - second) / first * 100.
At the same speed this is 1 - first_hr / second_hr, so 140 then 150 bpm gives
1 - 140/150 = 6.67 %.
"""

import pytest

from app.metrics import HrDrift, heart_rate_drift, is_steady, pace_spread_pct


def _session(seconds=2700, speeds=(3.0, 3.0), hrs=(140, 150), step=30):
    """A recording every ``step`` seconds; the second speed and heart rate start at half time."""
    t = list(range(0, seconds + 1, step))
    half = seconds / 2
    distance, d = [], 0.0
    for i, s in enumerate(t):
        if i:
            d += (speeds[0] if t[i - 1] < half else speeds[1]) * (s - t[i - 1])
        distance.append(d)
    hr = [hrs[0] if s < half else hrs[1] for s in t]
    return {"t": t, "distance": distance, "hr": hr}


def test_heart_rate_rising_at_the_same_pace_is_drift():
    drift = heart_rate_drift(_session(), "run")

    assert drift == HrDrift(
        drift_pct=6.7,
        first_half_speed_ms=3.0,
        second_half_speed_ms=3.0,
        first_half_hr=140.0,
        second_half_hr=150.0,
        flagged=True,
    )


def test_slowing_down_at_a_higher_heart_rate_adds_up():
    # Equal distance halves: 5,700 m at 4.0 m/s (1,425 s), then 5,700 m at 3.8 m/s
    # (1,500 s). Efficiency 4.0/150 then 3.8/153: drift = 1 - 0.95 * 150/153 = 6.86 %.
    t = list(range(0, 2925 + 1, 15))
    distance = [4.0 * s if s <= 1425 else 5700 + 3.8 * (s - 1425) for s in t]
    hr = [150 if s < 1425 else 153 for s in t]

    drift = heart_rate_drift({"t": t, "distance": distance, "hr": hr}, "ride")

    assert drift.drift_pct == 6.9
    assert (drift.first_half_speed_ms, drift.second_half_speed_ms) == (4.0, 3.8)
    assert drift.flagged is True


def test_exactly_5_percent_is_not_flagged_and_just_over_is():
    # 1 - 133/140 = 5.0 %; 1 - 133/140.2 = 5.14 %.
    at_limit = heart_rate_drift(_session(hrs=(133, 140)), "run")
    over = heart_rate_drift(_session(hrs=(133, 140.2)), "run")

    assert (at_limit.drift_pct, at_limit.flagged) == (5.0, False)
    assert (over.drift_pct, over.flagged) == (5.1, True)


def test_a_falling_heart_rate_gives_negative_drift_and_no_flag():
    drift = heart_rate_drift(_session(hrs=(150, 140)), "run")

    assert drift.drift_pct == pytest.approx(-7.1)  # 1 - 150/140
    assert drift.flagged is False


@pytest.mark.parametrize(("minutes", "measured"), [(44, False), (45, True)])
def test_only_sessions_of_45_minutes_or_more_are_measured(minutes, measured):
    drift = heart_rate_drift(_session(seconds=minutes * 60), "run")

    assert (drift is not None) is measured


def test_a_session_with_changing_pace_is_not_steady_and_has_no_drift():
    # 3.0 m/s and 3.5 m/s in turns of 10 minutes: kilometre splits of about 333 s and
    # 286 s, far more than 5 % from their median.
    t = list(range(0, 2700 + 1, 30))
    distance, d = [], 0.0
    for i in range(len(t)):
        if i:
            d += (3.0 if (t[i - 1] // 600) % 2 == 0 else 3.5) * 30
        distance.append(d)

    assert heart_rate_drift({"t": t, "distance": distance, "hr": [140] * len(t)}, "run") is None


def test_no_drift_without_heart_rate_or_distance():
    session = _session()
    no_hr = {"t": session["t"], "distance": session["distance"]}
    no_distance = {"t": session["t"], "hr": session["hr"]}

    assert heart_rate_drift(no_hr, "run") is None
    assert heart_rate_drift(no_distance, "run") is None


@pytest.mark.parametrize("sport", ["swim", "strength", "other"])
def test_drift_is_only_measured_on_runs_and_rides(sport):
    assert heart_rate_drift(_session(), sport) is None


def test_pace_spread_is_the_largest_gap_from_the_median_split():
    assert pace_spread_pct([100, 100, 105]) == pytest.approx(5.0)
    assert pace_spread_pct([300, 330, 360]) == pytest.approx(9.1)  # 30 / 330
    assert pace_spread_pct([]) is None


def test_steady_means_every_full_split_within_5_percent_of_the_median():
    assert is_steady([100, 100, 105]) is True  # exactly 5 %
    assert is_steady([100, 100, 105.1]) is False
    assert is_steady([100]) is False  # one split says nothing about pacing
