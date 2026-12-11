from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.coach import Coach, coach_status
from app.db import get_db

router = APIRouter()


@router.get("/health")
def health(coach: Coach, db: Session = Depends(get_db)) -> dict[str, str]:
    try:
        db.execute(text("SELECT 1"))
        db_status = "ok"
    except SQLAlchemyError:
        db_status = "down"
    return {"status": "ok", "db": db_status, "coach": coach_status(coach)}
