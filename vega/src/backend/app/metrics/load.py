"""Training load: one number for how hard an activity was on the body.

Training load combines how long and how hard an athlete worked, like a bill
that charges per minute with a higher rate the higher the heart rate. The
daily totals feed fitness, fatigue and the weekly cap (see ``trends``).
"""

import math
from collections.abc import Sequence
from dataclasses import dataclass

from app.metrics.streams import (
    Lap,
    Samples,
    check_samples,
    check_sport,
    heart_rate,
    timed_values,
)
from app.metrics.summary import moving_time_s

TRIMP_A = 0.64
TRIMP_B = 1.92
"""Constants of Banister's TRIMP (training impulse), 1991.

Each minute adds ``x * TRIMP_A * e^(TRIMP_B * x)``, where ``x`` is the
heart-rate reserve fraction ``(hr - resting) / (max - resting)``, kept
between 0 and 1. The exponential makes a minute near the maximum count far
more than a minute at an easy heart rate, because hard minutes tire the body
much more. These are the constants Banister published from men's blood
lactate data; they are the ones most training tools use. Vega uses the same
constants for every athlete, so the same heart-rate history always gives the
same load (this matters for the fairness test).
"""

FALLBACK_LOAD_PER_MIN = {"run": 1.2, "ride": 1.0, "swim": 1.0, "strength": 0.8, "other": 0.8}
"""Load per minute for an activity without usable heart rate, by sport.

Each factor is roughly the TRIMP of one minute at a typical heart-rate
reserve fraction for the sport: 0.6 for a run (1.22 per minute), 0.55 for a
ride or swim (1.01), 0.5 for strength and anything else (0.84). So an
estimate sits on the same scale as a heart-rate load.
"""


@dataclass(frozen=True, slots=True)
class TrainingLoad:
    """The load of one activity and how it was computed."""

    value: float  # load points (TRIMP scale); an easy 40-minute run is about 50
    method: str  # "heart_rate" (Banister TRIMP) or "duration" (minutes x sport factor)


def training_load(
    samples: Samples,
    sport: str,
    max_hr: float | None,
    resting_hr: float | None,
    laps: Sequence[Lap] | None = None,
) -> TrainingLoad:
    """Training load of one activity.

    With heart rate, a known maximum and a known resting heart rate (maximum
    above resting), the load is Banister's TRIMP added up reading by reading:
    each reading counts for the minutes it covers (see ``streams``), so dropouts
    and paused stretches add nothing.

    Otherwise the load is estimated as minutes times ``FALLBACK_LOAD_PER_MIN``
    for the sport. The minutes are the moving time, or the elapsed time when
    moving time is unknown (for example a strength session).
    """
    check_sport(sport)
    t = check_samples(samples)
    hr = heart_rate(samples)
    if hr and max_hr is not None and resting_hr is not None and max_hr > resting_hr:
        load = 0.0
        for bpm, seconds in timed_values(t, hr):
            x = min(max((bpm - resting_hr) / (max_hr - resting_hr), 0.0), 1.0)
            load += seconds / 60 * x * TRIMP_A * math.exp(TRIMP_B * x)
        return TrainingLoad(value=round(load, 1), method="heart_rate")

    moving = moving_time_s(samples, sport, laps)
    seconds = moving if moving is not None else (t[-1] - t[0] if t else 0.0)
    return TrainingLoad(
        value=round(seconds / 60 * FALLBACK_LOAD_PER_MIN[sport], 1), method="duration"
    )
