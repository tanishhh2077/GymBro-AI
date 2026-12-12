"""Shared fixtures: an in-memory SQLite database with foreign keys on, and an API client on it."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app import (
    models,  # noqa: F401  (registers tables on Base.metadata)
    rate_limit,
)
from app.db import Base, get_db
from app.main import app


@pytest.fixture(autouse=True)
def _forget_sign_in_attempts():
    """The sign-in and registration limits count attempts in module memory, which would
    otherwise carry over from one test to the next; every test starts with none."""
    rate_limit.reset()


@pytest.fixture
def engine():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )

    @event.listens_for(engine, "connect")
    def _enable_foreign_keys(dbapi_connection, _record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    yield engine
    engine.dispose()


@pytest.fixture
def db(engine):
    with Session(engine) as session:
        yield session


@pytest.fixture
def client(engine):
    """An API client whose requests use the test database instead of Postgres."""
    make_session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    def _test_db():
        with make_session() as session:
            yield session

    app.dependency_overrides[get_db] = _test_db
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()
