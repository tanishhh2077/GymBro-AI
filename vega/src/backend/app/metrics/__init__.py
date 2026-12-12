"""Vega's metrics engine: every number the coach talks about is computed here.

Plain functions over plain data (no database, no web framework, no clock, no
I/O), so the import endpoint and the coach can both call them and the results
are the same every time. The model only interprets these numbers; it never
computes them.

The input shape of an activity's samples is described in ``streams``.

Results are frozen (read-only) dataclasses. The per-activity results
(summary, splits, zones, best efforts, records, load) hold only numbers,
strings, booleans and None, so ``json.dumps(dataclasses.asdict(result))``
works and the result can go straight into the ``activities.metrics`` JSON
column. The trend results (``DayTrend``, ``LoadCap``) also hold a
``datetime.date``, which FastAPI turns into an ISO date string.

Where each part lives:

- ``streams``: the input contract and shared helpers (time weighting, distance).
- ``summary``: elapsed and moving time, distance, climb, heart rate, cadence, power.
- ``splits``: per-kilometre (or per-100 m for swims) splits.
- ``zones``: time in heart-rate zones, and the athlete's maximum heart rate.
- ``records``: best efforts over 1, 5 and 10 km, and new personal records.
- ``load``: training load of one activity (Banister TRIMP, or a duration estimate).
- ``trends``: fitness, fatigue and form, the weekly load cap and the load-spike flag.
- ``drift``: heart-rate drift of one steady session, and the rule for a steady session.
- ``history``: ``SessionRecord``, one stored activity as the checks across sessions read it.
- ``pacing``: the fast-start flag (long runs, easy pace, pace of each third).
- ``efficiency``: zone-2 efficiency (metres per heartbeat) and the plateau flag.
- ``recovery``: the missed-recovery checks (days without rest, HRV and resting heart rate).
"""

from app.metrics.drift import HrDrift, heart_rate_drift, is_steady, pace_spread_pct
from app.metrics.efficiency import Plateau, Zone2Effort, check_plateau, zone2_effort
from app.metrics.history import SessionRecord, full_split_paces
from app.metrics.load import TrainingLoad, training_load
from app.metrics.pacing import (
    EasyPace,
    FastStart,
    check_fast_start,
    easy_pace,
    is_long_run,
    third_paces,
)
from app.metrics.records import BestEffort, PersonalRecord, best_efforts, new_records
from app.metrics.recovery import RecoveryMarkers, days_without_rest, recovery_markers
from app.metrics.splits import Split, compute_splits
from app.metrics.summary import ActivitySummary, summarize
from app.metrics.trends import (
    DayTrend,
    LoadCap,
    fitness_fatigue,
    is_load_spike,
    weekly_load,
    weekly_load_cap,
)
from app.metrics.zones import ZoneTime, athlete_max_hr, heart_rate_zones

__all__ = [
    "ActivitySummary",
    "BestEffort",
    "DayTrend",
    "EasyPace",
    "FastStart",
    "HrDrift",
    "LoadCap",
    "PersonalRecord",
    "Plateau",
    "RecoveryMarkers",
    "SessionRecord",
    "Split",
    "TrainingLoad",
    "Zone2Effort",
    "ZoneTime",
    "athlete_max_hr",
    "best_efforts",
    "check_fast_start",
    "check_plateau",
    "compute_splits",
    "days_without_rest",
    "easy_pace",
    "fitness_fatigue",
    "full_split_paces",
    "heart_rate_drift",
    "heart_rate_zones",
    "is_load_spike",
    "is_long_run",
    "is_steady",
    "new_records",
    "pace_spread_pct",
    "recovery_markers",
    "summarize",
    "third_paces",
    "training_load",
    "weekly_load",
    "weekly_load_cap",
    "zone2_effort",
]
