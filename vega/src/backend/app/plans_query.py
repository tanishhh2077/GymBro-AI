"""Which plan is "current", shared by GET /plans/current and the coach's get_plan tool."""

import datetime as dt

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Plan


def find_current_plan(db: Session, user_id: int, today: dt.date) -> Plan | None:
    """The athlete's plan for the earliest week from this Monday on; the newest plan of
    that week. None when there is none."""
    this_monday = today - dt.timedelta(days=today.weekday())
    return db.scalar(
        select(Plan)
        .where(Plan.user_id == user_id, Plan.week_start >= this_monday)
        .order_by(Plan.week_start.asc(), Plan.created_at.desc(), Plan.id.desc())
        .limit(1)
    )
