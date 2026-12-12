"""Database tables.

Every table but `users` belongs to one athlete through a foreign key with
ON DELETE CASCADE, so deleting a user deletes all of their data.

Columns that hold a fixed set of values (sport, intensity, status) are plain
strings in the database; the API validates them against the enums below, so
adding a value needs no migration.
"""

import datetime as dt
from enum import StrEnum
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    false,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base

# JSONB on Postgres (indexable, compact), plain JSON on SQLite in tests.
JSONType = JSON().with_variant(JSONB(), "postgresql")


class UserRole(StrEnum):
    ATHLETE = "athlete"  # everyone who registers
    ADMIN = "admin"  # reads the review queue only; created from .env, never by registering


class Sex(StrEnum):
    """users.sex, the two values of the fairness test (the same training history with
    only sex and age changed). None means the athlete did not say. Never sent to the model."""

    FEMALE = "female"
    MALE = "male"


class ActivitySport(StrEnum):
    RUN = "run"
    RIDE = "ride"
    SWIM = "swim"
    STRENGTH = "strength"
    OTHER = "other"


class GoalSport(StrEnum):
    RUN = "run"
    RIDE = "ride"
    SWIM = "swim"
    TRIATHLON = "triathlon"
    GENERAL = "general"


class SourceFormat(StrEnum):
    FIT = "fit"
    GPX = "gpx"
    TCX = "tcx"


class Intensity(StrEnum):
    REST = "rest"
    EASY = "easy"
    MODERATE = "moderate"
    HARD = "hard"


class WorkoutStatus(StrEnum):
    PLANNED = "planned"
    DONE = "done"
    SKIPPED = "skipped"


class PlanSource(StrEnum):
    COACH = "coach"  # the model's plan, after it passed the checks in code
    FALLBACK = "fallback"  # the rule-based plan used when the model's plan failed twice


class MessageKind(StrEnum):
    CHAT = "chat"  # Ask your coach
    INSIGHT = "insight"  # post-activity insight
    REVIEW = "review"  # weekly progress review


class MessageRole(StrEnum):
    ATHLETE = "athlete"
    COACH = "coach"


class Feedback(StrEnum):
    HELPFUL = "helpful"
    NOT_RIGHT = "not_right"


class Weekday(StrEnum):
    """A day the athlete can train, as stored in goals.available_days."""

    MON = "mon"
    TUE = "tue"
    WED = "wed"
    THU = "thu"
    FRI = "fri"
    SAT = "sat"
    SUN = "sun"


class FlagSource(StrEnum):
    ATHLETE = "athlete"  # the athlete marked the answer or plan "Not right"
    GUARDRAIL = "guardrail"  # a safety rule in code stopped or changed the answer


class FlagStatus(StrEnum):
    OPEN = "open"
    REVIEWED = "reviewed"


def _user_fk() -> Mapped[int]:
    return mapped_column(ForeignKey("users.id", ondelete="CASCADE"))


def _created_at() -> Mapped[dt.datetime]:
    return mapped_column(DateTime(timezone=True), server_default=func.now())


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)  # lowercased
    # Argon2id hash of the password. None means the account cannot sign in with a
    # password (for example a seeded sample athlete before a password is set).
    password_hash: Mapped[str | None] = mapped_column(String(255))
    display_name: Mapped[str | None] = mapped_column(String(120))
    # Profile used for heart-rate zones and for the fairness test (same
    # history, only sex and age changed). All optional.
    sex: Mapped[str | None] = mapped_column(String(16))
    birth_year: Mapped[int | None] = mapped_column(SmallInteger)
    max_hr: Mapped[int | None] = mapped_column(SmallInteger)
    # UserRole. Registering always makes an athlete; the one admin account is
    # created at backend start from ADMIN_EMAIL and ADMIN_PASSWORD.
    role: Mapped[str] = mapped_column(
        String(16), default=UserRole.ATHLETE, server_default=UserRole.ATHLETE
    )
    created_at: Mapped[dt.datetime] = _created_at()


class UserSession(Base):
    """One signed-in browser.

    The browser's cookie holds a random token; this table keeps only the token's
    SHA-256 hash, so a copy of the database cannot be used to sign in. Signing out
    deletes the row, which ends the session even if someone kept a copy of the cookie.
    """

    __tablename__ = "sessions"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[dt.datetime] = _created_at()
    expires_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))


class Goal(Base):
    """A race or event to train for (mock-up 01)."""

    __tablename__ = "goals"
    __table_args__ = (
        # The weekly plan builds toward the main goal, so there is at most one.
        Index(
            "uq_goals_one_main_per_user",
            "user_id",
            unique=True,
            postgresql_where=text("is_main"),
            sqlite_where=text("is_main"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = _user_fk()
    sport: Mapped[str] = mapped_column(String(16))  # GoalSport
    name: Mapped[str] = mapped_column(String(120))
    event_date: Mapped[dt.date | None] = mapped_column(Date)
    target: Mapped[str | None] = mapped_column(String(120))  # e.g. "under 50:00"
    days_per_week: Mapped[int] = mapped_column(SmallInteger)
    # The weekdays the athlete can train, for example ["mon", "wed", "sat"] (Weekday).
    # The weekly plan puts workouts only on these days.
    available_days: Mapped[list[str] | None] = mapped_column(JSONType)
    # Free text from the athlete. Untrusted: the prompt marks it as data.
    notes: Mapped[str | None] = mapped_column(String(1000))
    is_main: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    created_at: Mapped[dt.datetime] = _created_at()


class Activity(Base):
    """One imported workout and its summary numbers (mock-ups 02 and 03).

    The metrics engine fills training_load and metrics (splits, heart-rate
    zones, records). The per-second samples are in ActivityStream.
    """

    __tablename__ = "activities"
    __table_args__ = (
        # The same file imported twice by one athlete is a duplicate.
        UniqueConstraint("user_id", "file_sha256"),
        Index("ix_activities_user_id_started_at", "user_id", "started_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = _user_fk()
    sport: Mapped[str] = mapped_column(String(16))  # ActivitySport
    # Title from the file. Untrusted and length-limited: the prompt marks it as data.
    name: Mapped[str] = mapped_column(String(200))
    started_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))
    elapsed_s: Mapped[int] = mapped_column(Integer)
    moving_s: Mapped[int | None] = mapped_column(Integer)
    distance_m: Mapped[float | None] = mapped_column(Float)
    elevation_gain_m: Mapped[float | None] = mapped_column(Float)
    avg_hr: Mapped[int | None] = mapped_column(SmallInteger)
    max_hr: Mapped[int | None] = mapped_column(SmallInteger)
    avg_cadence: Mapped[float | None] = mapped_column(Float)
    avg_power_w: Mapped[float | None] = mapped_column(Float)
    training_load: Mapped[float | None] = mapped_column(Float)
    metrics: Mapped[dict[str, Any] | None] = mapped_column(JSONType)
    source_format: Mapped[str] = mapped_column(String(8))  # SourceFormat
    source_filename: Mapped[str] = mapped_column(String(255))
    file_sha256: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[dt.datetime] = _created_at()


class ActivityStream(Base):
    """An activity's per-second samples in one row.

    samples maps a channel to a list with one value per sample, for example
    {"t": [0, 1, ...], "hr": [...], "lat": [...], "lon": [...], "speed": [...]}.
    laps holds swim laps or device laps when the file has them.
    """

    __tablename__ = "activity_streams"

    id: Mapped[int] = mapped_column(primary_key=True)
    activity_id: Mapped[int] = mapped_column(
        ForeignKey("activities.id", ondelete="CASCADE"), unique=True
    )
    samples: Mapped[dict[str, Any]] = mapped_column(JSONType)
    laps: Mapped[list[dict[str, Any]] | None] = mapped_column(JSONType)


class DailyMetric(Base):
    """One day of recovery data and the load trends computed in code (mock-up 04).

    fitness and fatigue are the long and short moving averages of daily load.
    """

    __tablename__ = "daily_metrics"
    __table_args__ = (UniqueConstraint("user_id", "date"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = _user_fk()
    date: Mapped[dt.date] = mapped_column(Date)
    sleep_hours: Mapped[float | None] = mapped_column(Float)
    resting_hr: Mapped[int | None] = mapped_column(SmallInteger)
    hrv_ms: Mapped[float | None] = mapped_column(Float)
    training_load: Mapped[float | None] = mapped_column(Float)
    fitness: Mapped[float | None] = mapped_column(Float)
    fatigue: Mapped[float | None] = mapped_column(Float)


class Plan(Base):
    """Seven days of workouts that passed the safety checks in code (mock-up 05).

    Asking for changes saves a new plan for the same week; the newest one is current.
    """

    __tablename__ = "plans"
    __table_args__ = (
        Index("ix_plans_user_id_week_start", "user_id", "week_start"),
        # Lets ai_flags point to (user_id, id), so a flag can only name its own athlete's plan.
        Index("uq_plans_user_id_id", "user_id", "id", unique=True),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = _user_fk()
    goal_id: Mapped[int | None] = mapped_column(ForeignKey("goals.id", ondelete="SET NULL"))
    week_start: Mapped[dt.date] = mapped_column(Date)  # a Monday
    planned_load: Mapped[float] = mapped_column(Float)
    load_cap: Mapped[float] = mapped_column(Float)  # coach/plan_checks.plan_limits
    source: Mapped[str] = mapped_column(String(16))  # PlanSource
    summary: Mapped[str | None] = mapped_column(Text)
    # The result of each safety check in code, for the plan screen:
    # [{"name": "load_cap", "passed": true, "detail": "352 of 398"}, ...]
    checks: Mapped[list[dict[str, Any]] | None] = mapped_column(JSONType)
    created_at: Mapped[dt.datetime] = _created_at()


class PlannedWorkout(Base):
    """One day of a plan. The athlete can mark it done, swap two days or skip it."""

    __tablename__ = "planned_workouts"

    id: Mapped[int] = mapped_column(primary_key=True)
    plan_id: Mapped[int] = mapped_column(ForeignKey("plans.id", ondelete="CASCADE"), index=True)
    date: Mapped[dt.date] = mapped_column(Date)
    moved_from: Mapped[dt.date | None] = mapped_column(Date)  # set when swapped
    sport: Mapped[str | None] = mapped_column(String(16))  # ActivitySport; None on a rest day
    intensity: Mapped[str] = mapped_column(String(16))  # Intensity
    title: Mapped[str] = mapped_column(String(120))  # "Intervals, 5 × 800 m"
    details: Mapped[str | None] = mapped_column(Text)
    reason: Mapped[str | None] = mapped_column(Text)  # the "Why:" line
    # Minutes (0 on a rest day). Migration 0005.
    duration_min: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")
    planned_load: Mapped[float] = mapped_column(Float)
    status: Mapped[str] = mapped_column(
        String(16), default=WorkoutStatus.PLANNED, server_default=WorkoutStatus.PLANNED
    )
    # The imported activity that completed this workout, if any.
    completed_activity_id: Mapped[int | None] = mapped_column(
        ForeignKey("activities.id", ondelete="SET NULL")
    )


class CoachMessage(Base):
    """A chat turn, a post-activity insight or a weekly review (mock-ups 03, 04 and 06).

    data_used records what the coach looked up (tool calls and the metrics they
    returned), for the "data the coach used" panel.
    """

    __tablename__ = "coach_messages"
    __table_args__ = (
        Index("ix_coach_messages_user_id_created_at", "user_id", "created_at"),
        # Lets ai_flags point to (user_id, id), so a flag can only name its own athlete's message.
        Index("uq_coach_messages_user_id_id", "user_id", "id", unique=True),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = _user_fk()
    kind: Mapped[str] = mapped_column(String(16))  # MessageKind
    role: Mapped[str] = mapped_column(String(16))  # MessageRole
    content: Mapped[str] = mapped_column(Text)
    # Set on an insight: the activity it is about.
    activity_id: Mapped[int | None] = mapped_column(ForeignKey("activities.id", ondelete="CASCADE"))
    data_used: Mapped[list[dict[str, Any]] | None] = mapped_column(JSONType)
    # True when a safety rule in code replaced the answer ("see a professional").
    safety_triggered: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    feedback: Mapped[str | None] = mapped_column(String(16))  # Feedback
    created_at: Mapped[dt.datetime] = _created_at()


class AiFlag(Base):
    """One item in the admin's review queue: a coach answer or plan to look at again.

    A flag comes from the athlete ("Not right", with an optional comment) or from a
    guardrail in code (for example a symptom question). It points to exactly one
    coach message or one plan. The two-column foreign keys require the message or
    plan to belong to the same athlete as the flag, so the database itself refuses
    a flag on someone else's answer.
    """

    __tablename__ = "ai_flags"
    __table_args__ = (
        ForeignKeyConstraint(
            ["user_id", "message_id"],
            ["coach_messages.user_id", "coach_messages.id"],
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["user_id", "plan_id"], ["plans.user_id", "plans.id"], ondelete="CASCADE"
        ),
        CheckConstraint("(message_id IS NULL) <> (plan_id IS NULL)", name="one_target"),
        Index("ix_ai_flags_status_created_at", "status", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    message_id: Mapped[int | None] = mapped_column(Integer)
    plan_id: Mapped[int | None] = mapped_column(Integer)
    source: Mapped[str] = mapped_column(String(16))  # FlagSource
    # Why it was flagged: "not_right" from the athlete, or the guardrail's rule name.
    reason: Mapped[str] = mapped_column(String(64))
    # The athlete's optional comment. Untrusted; shown to the admin as plain text.
    comment: Mapped[str | None] = mapped_column(String(300))
    status: Mapped[str] = mapped_column(
        String(16), default=FlagStatus.OPEN, server_default=FlagStatus.OPEN
    )  # FlagStatus
    admin_note: Mapped[str | None] = mapped_column(String(1000))
    reviewed_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[dt.datetime] = _created_at()
