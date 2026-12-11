"""The signed-in athlete's training log (mock-up 04)."""

import datetime as dt
from typing import Annotated

from fastapi import APIRouter, Query

from app.auth import CurrentUser, DbSession
from app.training_log import TrainingLog, build_training_log

router = APIRouter(tags=["training"])


@router.get("/training-log", response_model=TrainingLog)
def get_training_log(
    user: CurrentUser,
    db: DbSession,
    end: Annotated[dt.date | None, Query(description="Last day shown; default today (UTC)")] = None,
) -> TrainingLog:
    """The 12 weeks ending with ``end``'s week: weekly load and cap, daily fitness, fatigue
    and form, the training flags, each check's status this week, and the newest review.
    Only the signed-in athlete's own data."""
    return build_training_log(db, user, end or dt.datetime.now(dt.UTC).date())
