"""Heart-rate zones: how long an activity spent at each effort level.

Zones are bands of heart rate as a percentage of the athlete's maximum heart
rate, like the gears of a bike: zone 1 is easy spinning, zone 5 is an
all-out sprint. A reading exactly on an edge belongs to the higher zone.
"""

import datetime as dt
from dataclasses import dataclass

from app.metrics.streams import Samples, check_samples, heart_rate, timed_values

ZONES = (
    # (zone, name, lowest % of max HR (included), highest % (not included))
    (1, "Recovery", 0, 60),
    (2, "Easy", 60, 70),
    (3, "Steady", 70, 80),
    (4, "Threshold", 80, 90),
    (5, "Max", 90, None),
)


@dataclass(frozen=True, slots=True)
class ZoneTime:
    """Time spent in one heart-rate zone."""

    zone: int  # 1 to 5
    name: str  # Recovery, Easy, Steady, Threshold or Max
    low_pct: int  # lowest heart rate in the zone, as % of max HR (included)
    high_pct: int | None  # highest, as % of max HR (not included); None for zone 5
    seconds: float  # time in this zone


def athlete_max_hr(max_hr: int | None, birth_year: int | None, on: dt.date) -> int | None:
    """The athlete's maximum heart rate in bpm.

    The value the athlete set if there is one; otherwise the common estimate
    220 minus age, with age taken as ``on.year - birth_year`` (only the birth
    year is stored); otherwise None, and zones cannot be computed. Pass the
    date to compute the age on; the engine never reads the clock.
    """
    if max_hr is not None:
        return max_hr
    if birth_year is not None:
        return 220 - (on.year - birth_year)
    return None


def heart_rate_zones(samples: Samples, max_hr: float | None) -> list[ZoneTime] | None:
    """Seconds spent in each of the five zones, or None without max HR or heart-rate data.

    Each reading counts for the time until the next sample (see ``streams``),
    so a recording with uneven gaps is still weighted correctly. Dropouts and
    paused stretches add no time.
    """
    t = check_samples(samples)
    hr = heart_rate(samples)
    if max_hr is None or hr is None:
        return None
    seconds = [0.0] * len(ZONES)
    for value, s in timed_values(t, hr):
        # The highest zone whose lower edge the reading reaches. Comparing
        # hr * 100 with max_hr * pct keeps whole numbers exact (70 % of 190 is 133).
        index = 0
        for i, (_, _, low, _) in enumerate(ZONES):
            if value * 100 >= max_hr * low:
                index = i
        seconds[index] += s
    return [
        ZoneTime(zone=z, name=name, low_pct=low, high_pct=high, seconds=seconds[z - 1])
        for z, name, low, high in ZONES
    ]
