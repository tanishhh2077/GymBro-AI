"""Import activity files for an athlete: parse, compute the numbers, store, update trends.

The import endpoint calls ``import_file`` for every uploaded file and then
``update_daily_trends`` once. A script (for example one that loads the synthetic
sample athlete) can call the same two functions without going through HTTP.
"""

import datetime as dt
import hashlib
from collections import defaultdict
from dataclasses import asdict, dataclass, field

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.metrics import (
    athlete_max_hr,
    best_efforts,
    compute_splits,
    fitness_fatigue,
    heart_rate_drift,
    heart_rate_zones,
    summarize,
    training_load,
)
from app.models import Activity, ActivityStream, DailyMetric, User
from app.parsers import ParsedActivity, ParseError, parse_activity_file


@dataclass
class ImportOutcome:
    """What happened to one file."""

    file: str
    status: str  # "imported", "duplicate" or "failed"
    message: str | None = None  # why it failed, or that it was already imported
    warnings: list[str] = field(default_factory=list)  # for example "No heart rate in file"
    activity: Activity | None = None


def import_file(db: Session, user: User, filename: str, data: bytes) -> ImportOutcome:
    """Import one file for ``user`` and commit it. A bad file gives a "failed" outcome.

    ``filename`` must already be cleaned (no folders, no control characters). The
    same bytes imported twice by one athlete are a duplicate, whatever the name.
    """
    digest = hashlib.sha256(data).hexdigest()
    already = db.scalar(
        select(Activity.id).where(Activity.user_id == user.id, Activity.file_sha256 == digest)
    )
    if already is not None:
        return ImportOutcome(filename, "duplicate", "Already imported")
    try:
        parsed = parse_activity_file(filename, data)
    except ParseError as error:
        return ImportOutcome(filename, "failed", str(error))

    activity = _new_activity(db, user, parsed, filename, digest)
    db.add(activity)
    db.flush()
    db.add(ActivityStream(activity_id=activity.id, samples=parsed.samples, laps=parsed.laps))
    db.commit()
    return ImportOutcome(filename, "imported", warnings=list(parsed.warnings), activity=activity)


def _new_activity(
    db: Session, user: User, parsed: ParsedActivity, filename: str, digest: str
) -> Activity:
    """The activity row, with its summary and metrics computed by the metrics engine."""
    day = parsed.started_at.date()
    summary = summarize(parsed.samples, parsed.sport, parsed.laps)
    max_hr = athlete_max_hr(user.max_hr, user.birth_year, on=day)
    resting_hr = _resting_hr(db, user.id, day)
    load = training_load(parsed.samples, parsed.sport, max_hr, resting_hr, parsed.laps)
    zones = heart_rate_zones(parsed.samples, max_hr)
    drift = heart_rate_drift(parsed.samples, parsed.sport, parsed.laps)
    metrics = {
        "splits": [
            asdict(split) for split in compute_splits(parsed.samples, parsed.sport, parsed.laps)
        ],
        "hr_zones": [asdict(zone) for zone in zones] if zones is not None else None,
        "best_efforts": [asdict(effort) for effort in best_efforts(parsed.samples, parsed.laps)],
        "load_method": load.method,  # "heart_rate" or "duration", so the coach can say which
        # Heart-rate drift needs the per-second samples, so it is computed here, once.
        # None when it does not apply (not a steady run or ride of 45 minutes or more).
        "hr_drift": asdict(drift) if drift is not None else None,
    }
    return Activity(
        user_id=user.id,
        sport=parsed.sport,
        name=parsed.name,
        started_at=parsed.started_at,
        elapsed_s=summary.elapsed_s,
        moving_s=summary.moving_s,
        distance_m=summary.distance_m,
        elevation_gain_m=summary.elevation_gain_m,
        avg_hr=summary.avg_hr,
        max_hr=summary.max_hr,
        avg_cadence=summary.avg_cadence,
        avg_power_w=summary.avg_power_w,
        training_load=load.value,
        metrics=metrics,
        source_format=parsed.source_format,
        source_filename=filename,
        file_sha256=digest,
    )


def _resting_hr(db: Session, user_id: int, day: dt.date) -> int | None:
    """The athlete's most recent resting heart rate on or before ``day``, if any."""
    return db.scalar(
        select(DailyMetric.resting_hr)
        .where(
            DailyMetric.user_id == user_id,
            DailyMetric.date <= day,
            DailyMetric.resting_hr.is_not(None),
        )
        .order_by(DailyMetric.date.desc())
        .limit(1)
    )


def has_recovery_data():
    """SQL condition: the daily_metrics row holds sleep, resting heart rate or HRV."""
    return or_(
        DailyMetric.sleep_hours.is_not(None),
        DailyMetric.resting_hr.is_not(None),
        DailyMetric.hrv_ms.is_not(None),
    )


def daily_loads(db: Session, user_id: int) -> dict[dt.date, float]:
    """Each day's total training load, for ``metrics.trends`` (UTC calendar days).

    The earliest key is where the athlete's history starts: the earlier of the
    first activity's day and the first day with recovery data (sleep, resting
    heart rate or HRV). A recovery day before the first activity goes in with
    load 0, so a week whose recovery data starts on Monday and whose first
    workout is on Tuesday is a full week for the weekly cap (the sample
    athletes are loaded this way). Days without an activity are left out and
    count as 0. Without any activity there is no load history: ``{}``.
    """
    loads: dict[dt.date, float] = defaultdict(float)
    activities = db.execute(
        select(Activity.started_at, Activity.training_load).where(Activity.user_id == user_id)
    )
    for started_at, load in activities:
        loads[utc_day(started_at)] += load or 0.0
    if not loads:
        return {}
    first_recovery_day = db.scalar(
        select(func.min(DailyMetric.date)).where(
            DailyMetric.user_id == user_id, has_recovery_data()
        )
    )
    if first_recovery_day is not None and first_recovery_day < min(loads):
        loads[first_recovery_day] = 0.0
    return dict(loads)


def update_daily_trends(db: Session, user_id: int) -> None:
    """Recompute each day's total load, fitness and fatigue from all the athlete's activities.

    Days are calendar days in UTC. The trends cover every day from the start of
    the history (see ``daily_loads``) to the last activity; a day in that span
    without an activity is a rest day with load 0. A day outside it (for
    example one whose only activity was deleted) has its load, fitness and
    fatigue cleared; the row is deleted when it holds nothing else. Recovery
    data on a day (sleep, resting heart rate, HRV) is always kept. Commits.
    """
    trends = {trend.day: trend for trend in fitness_fatigue(daily_loads(db, user_id))}
    days = {
        row.date: row
        for row in db.scalars(select(DailyMetric).where(DailyMetric.user_id == user_id))
    }
    for day, row in days.items():
        if day in trends:
            continue
        if row.sleep_hours is None and row.resting_hr is None and row.hrv_ms is None:
            db.delete(row)
        else:
            row.training_load = row.fitness = row.fatigue = None
    for day, trend in trends.items():
        row = days.get(day)
        if row is None:
            row = DailyMetric(user_id=user_id, date=day)
            db.add(row)
        row.training_load = trend.load
        row.fitness = trend.fitness
        row.fatigue = trend.fatigue
    db.commit()


def utc_day(timestamp: dt.datetime) -> dt.date:
    """The UTC calendar day of a stored timestamp.

    Postgres returns aware datetimes; SQLite (tests) returns naive ones already in UTC.
    """
    if timestamp.tzinfo is None:
        return timestamp.date()
    return timestamp.astimezone(dt.UTC).date()
