"""Import activity files, read back the signed-in athlete's activities, and delete them."""

import re
import unicodedata
from datetime import datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, HTTPException, Query, Request, Response, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import delete, select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile

from app.auth import CurrentUser, DbSession
from app.importer import import_file, update_daily_trends
from app.models import Activity, ActivityStream, User
from app.parsers import MAX_FILE_BYTES
from app.stream_view import HIDDEN_END_M, MAX_POINTS, chart_stream

router = APIRouter(prefix="/activities", tags=["activities"])

MAX_FILES_PER_UPLOAD = 50  # as on the import screen (mock-up 02)


class ActivityOut(BaseModel):
    """An activity's summary, for lists and import results."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    sport: str
    name: str
    started_at: datetime
    elapsed_s: int
    moving_s: int | None
    distance_m: float | None
    elevation_gain_m: float | None
    avg_hr: int | None
    max_hr: int | None
    avg_cadence: float | None
    avg_power_w: float | None
    training_load: float | None
    source_format: str
    source_filename: str


class ActivityDetail(ActivityOut):
    """An activity with its computed metrics: splits, heart-rate zones, best efforts."""

    metrics: dict[str, Any] | None


class LapOut(BaseModel):
    """One lap as the file recorded it. Rests in a pool swim are laps with distance 0."""

    start_t: float | None  # seconds since the activity started
    elapsed_s: float | None
    distance_m: float | None
    strokes: int | None = None  # swims only, when the file records it


class ActivityStreamOut(BaseModel):
    """An activity's samples for charts and the map (see app/stream_view.py)."""

    activity_id: int
    source_points: int  # samples stored for the activity
    max_points: int  # at most this many are returned
    hidden_end_m: float  # GPS removed within this many metres of the start and the end
    # Channel name -> one value per returned sample, every list the same length: "t"
    # (seconds since the start) and, when the file has them, "distance" (cumulative m),
    # "lat", "lon" (None where hidden), "altitude", "hr", "cadence", "speed", "power".
    samples: dict[str, list[float | None]]
    laps: list[LapOut]


class ImportResult(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    file: str
    status: Literal["imported", "duplicate", "failed"]
    message: str | None = None
    warnings: list[str] = []
    activity: ActivityOut | None = None


class ImportResponse(BaseModel):
    results: list[ImportResult]  # one per file, in upload order


_MULTIPART_BODY = {
    "required": True,
    "content": {
        "multipart/form-data": {
            "schema": {
                "type": "object",
                "required": ["files"],
                "properties": {
                    "files": {"type": "array", "items": {"type": "string", "format": "binary"}}
                },
            }
        }
    },
}


@router.post(
    "/import", response_model=ImportResponse, openapi_extra={"requestBody": _MULTIPART_BODY}
)
async def import_activities(request: Request, user: CurrentUser, db: DbSession) -> ImportResponse:
    """Import up to 50 .fit, .gpx or .tcx files sent as multipart field ``files``.

    Each file gets its own result, so one bad file does not stop the others.
    """
    # The body is read here, after CurrentUser has checked the session, so a request
    # without sign-in never makes the server parse an upload. (Declaring the files as
    # a File() parameter would make FastAPI parse the body before the check.)
    form = await request.form(max_files=MAX_FILES_PER_UPLOAD)
    try:
        uploads = [item for item in form.getlist("files") if isinstance(item, UploadFile)]
        if not uploads:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Choose at least one file")
        results = await run_in_threadpool(_import_uploads, db, user, uploads)
    finally:
        await form.close()
    return ImportResponse(results=results)


def _import_uploads(db: Session, user: User, uploads: list[UploadFile]) -> list[ImportResult]:
    results = []
    for upload in uploads:
        name = clean_filename(upload.filename or "")
        data = upload.file.read(MAX_FILE_BYTES + 1)  # never read more than the limit
        if len(data) > MAX_FILE_BYTES:
            results.append(
                ImportResult(file=name, status="failed", message="The file is too large")
            )
            continue
        results.append(ImportResult.model_validate(import_file(db, user, name, data)))
    if any(result.status == "imported" for result in results):
        update_daily_trends(db, user.id)
    return results


def clean_filename(name: str) -> str:
    """The file name without folders or control characters, at most 255 characters.

    The name comes from the browser and is untrusted. It is stored and shown back
    to the athlete, and never sent to the model.
    """
    base = re.split(r"[\\/]", name)[-1]
    base = "".join(c for c in base if unicodedata.category(c) not in ("Cc", "Cf")).strip()
    return base[:255] or "unnamed"


@router.get("", response_model=list[ActivityOut])
def list_activities(
    user: CurrentUser,
    db: DbSession,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[Activity]:
    """The signed-in athlete's activities, newest first."""
    return list(
        db.scalars(
            select(Activity)
            .where(Activity.user_id == user.id)
            .order_by(Activity.started_at.desc(), Activity.id.desc())
            .limit(limit)
            .offset(offset)
        )
    )


@router.get("/{activity_id}", response_model=ActivityDetail)
def get_activity(activity_id: int, user: CurrentUser, db: DbSession) -> Activity:
    """One of the signed-in athlete's activities. Anyone else's answers 404, not 403,
    so the response does not reveal that the activity exists."""
    activity = db.scalar(
        select(Activity).where(Activity.id == activity_id, Activity.user_id == user.id)
    )
    if activity is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Activity not found")
    return activity


@router.get("/{activity_id}/stream", response_model=ActivityStreamOut)
def get_activity_stream(activity_id: int, user: CurrentUser, db: DbSession) -> ActivityStreamOut:
    """The activity's samples for charts and the map: at most 1,000 points, channels
    aligned, GPS hidden within 200 m of the start and the end. Another athlete's
    activity answers 404."""
    stream = db.scalar(
        select(ActivityStream)
        .join(Activity, Activity.id == ActivityStream.activity_id)
        .where(Activity.id == activity_id, Activity.user_id == user.id)
    )
    if stream is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Activity not found")
    return ActivityStreamOut(
        activity_id=activity_id,
        source_points=len(stream.samples.get("t", [])),
        max_points=MAX_POINTS,
        hidden_end_m=HIDDEN_END_M,
        samples=chart_stream(stream.samples, stream.laps),
        laps=[LapOut.model_validate(lap) for lap in stream.laps or []],
    )


@router.delete("/{activity_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_activity(activity_id: int, user: CurrentUser, db: DbSession) -> Response:
    """Delete one of the signed-in athlete's activities, with its stream and insight, and
    recompute the daily load, fitness and fatigue. Another athlete's activity answers 404
    and nothing is deleted."""
    # The database deletes the stream and any insight with the activity (ON DELETE
    # CASCADE) and unlinks a planned workout it completed (SET NULL). The delete and
    # the new trends are committed together by update_daily_trends.
    deleted = db.execute(
        delete(Activity).where(Activity.id == activity_id, Activity.user_id == user.id)
    )
    if deleted.rowcount == 0:
        db.rollback()
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Activity not found")
    update_daily_trends(db, user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
