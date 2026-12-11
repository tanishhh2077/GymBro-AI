from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db import get_db
from app.main import app


def _sqlite_session():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    with Session(engine) as session:
        yield session


class _BrokenSession:
    def execute(self, *args, **kwargs):
        raise OperationalError("SELECT 1", {}, Exception("connection refused"))


def _broken_session():
    yield _BrokenSession()


def test_health_ok():
    app.dependency_overrides[get_db] = _sqlite_session
    try:
        res = TestClient(app).get("/health")
    finally:
        app.dependency_overrides.clear()
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "db": "ok", "coach": "mock"}


def test_health_reports_db_down():
    app.dependency_overrides[get_db] = _broken_session
    try:
        res = TestClient(app).get("/health")
    finally:
        app.dependency_overrides.clear()
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "db": "down", "coach": "mock"}
