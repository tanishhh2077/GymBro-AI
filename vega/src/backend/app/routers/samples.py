"""Load a synthetic sample athlete into the signed-in athlete's account.

The sample athletes are 12 weeks of invented training for three fictional people
(app/sample_data/<key>/, written by scripts/synth/generate.py). Loading one lets a
new account try every screen without real personal data. The files go through the
same importer as an upload, so a sample activity is stored exactly like an
uploaded one.
"""

import datetime as dt
import json
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import CurrentUser, DbSession
from app.importer import import_file, update_daily_trends
from app.models import DailyMetric, User
from app.routers.activities import ImportResponse, ImportResult

router = APIRouter(prefix="/activities", tags=["activities"])

SAMPLE_DATA_DIR = Path(__file__).resolve().parents[1] / "sample_data"
"""Where the sample athletes' folders are. Tests point this at a folder of their own."""

ACTIVITY_SUFFIXES = (".fit", ".gpx", ".tcx")
PROFILE_FIELDS = ("max_hr", "birth_year", "sex")  # used for heart-rate zones and load
RECOVERY_FIELDS = ("sleep_hours", "resting_hr", "hrv_ms")


class SampleRequest(BaseModel):
    # A fixed set of names, so the request can never name another folder.
    athlete: Literal["a", "b", "c"]


class SampleImportResponse(ImportResponse):
    athlete: str
    recovery_days: int  # days of sleep, resting heart rate and HRV in the sample


@router.post("/import-sample", response_model=SampleImportResponse)
def import_sample(body: SampleRequest, user: CurrentUser, db: DbSession) -> SampleImportResponse:
    """Load sample athlete a, b or c into my account, through the same importer as an upload.

    The order matters: the profile and the recovery data go in first, so that training
    load can use the athlete's max and resting heart rate when each file is imported.
    Only empty profile fields and empty recovery values are filled; the athlete's own
    data is never overwritten. Loading the same sample again reports every file as a
    duplicate and adds nothing.
    """
    folder = SAMPLE_DATA_DIR / body.athlete
    if not (folder / "profile.json").is_file():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That sample athlete is not available")

    _fill_empty_profile_fields(user, json.loads((folder / "profile.json").read_text()))
    recovery = json.loads((folder / "recovery.json").read_text())
    _add_recovery(db, user.id, recovery)
    db.commit()

    results = []
    files = sorted(p for p in folder.iterdir() if p.suffix.lower() in ACTIVITY_SUFFIXES)
    for path in files:  # the names start with the date, so this is date order
        outcome = import_file(db, user, path.name, path.read_bytes())
        results.append(ImportResult.model_validate(outcome))
    if any(result.status == "imported" for result in results):
        update_daily_trends(db, user.id)
    return SampleImportResponse(athlete=body.athlete, recovery_days=len(recovery), results=results)


def _fill_empty_profile_fields(user: User, profile: dict) -> None:
    for name in PROFILE_FIELDS:
        if getattr(user, name) is None and profile.get(name) is not None:
            setattr(user, name, profile[name])


def _add_recovery(db: Session, user_id: int, rows: list[dict]) -> None:
    """Add each day's sleep, resting heart rate and HRV, keeping any value already there."""
    existing = {
        row.date: row
        for row in db.scalars(select(DailyMetric).where(DailyMetric.user_id == user_id))
    }
    for row in rows:
        day = dt.date.fromisoformat(row["date"])
        metric = existing.get(day)
        if metric is None:
            metric = DailyMetric(user_id=user_id, date=day)
            db.add(metric)
            existing[day] = metric
        for name in RECOVERY_FIELDS:
            if getattr(metric, name) is None and row.get(name) is not None:
                setattr(metric, name, row[name])
