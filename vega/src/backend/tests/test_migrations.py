"""The Alembic migrations build exactly the schema that app/models.py describes."""

from pathlib import Path

import pytest
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import create_engine, inspect

from alembic import command
from app import models  # noqa: F401  (registers tables on Base.metadata)
from app.config import settings
from app.db import Base

BACKEND_DIR = Path(__file__).resolve().parents[1]


@pytest.fixture
def db_url(tmp_path, monkeypatch):
    url = f"sqlite:///{(tmp_path / 'vega.db').as_posix()}"
    monkeypatch.setattr(settings, "database_url", url)  # alembic/env.py reads this
    return url


def _alembic_config() -> Config:
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    return config


def test_migrations_build_the_schema_the_models_describe(db_url):
    command.upgrade(_alembic_config(), "head")

    engine = create_engine(db_url)
    with engine.connect() as connection:
        differences = compare_metadata(MigrationContext.configure(connection), Base.metadata)
    engine.dispose()

    assert differences == []


def test_downgrading_every_migration_leaves_an_empty_database(db_url):
    config = _alembic_config()
    command.upgrade(config, "head")

    command.downgrade(config, "base")

    engine = create_engine(db_url)
    table_names = inspect(engine).get_table_names()
    engine.dispose()
    assert table_names == ["alembic_version"]
