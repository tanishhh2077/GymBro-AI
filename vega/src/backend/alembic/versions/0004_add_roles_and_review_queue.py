"""add roles and the review queue: users.role, goals.available_days, plans.checks, ai_flags

users.role gives the second role (admin) that the scope floor needs. goals.available_days
lets the weekly plan use only the days the athlete can train. plans.checks keeps the
result of each safety check for the plan screen. ai_flags is the admin's review queue.

The two unique indexes on (user_id, id) exist so that ai_flags can point to a coach
message or plan through (user_id, id): the database then refuses a flag whose message
or plan belongs to another athlete.

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-05
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

# JSONB on Postgres, plain JSON elsewhere: the same type app/models.py uses.
JSON_TYPE = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")


def upgrade() -> None:
    # Existing accounts become athletes; only the backend's start-up creates an admin.
    op.add_column(
        "users",
        sa.Column("role", sa.String(length=16), server_default="athlete", nullable=False),
    )
    op.add_column("goals", sa.Column("available_days", JSON_TYPE, nullable=True))
    op.add_column("plans", sa.Column("checks", JSON_TYPE, nullable=True))

    op.create_index("uq_plans_user_id_id", "plans", ["user_id", "id"], unique=True)
    op.create_index(
        "uq_coach_messages_user_id_id", "coach_messages", ["user_id", "id"], unique=True
    )

    op.create_table(
        "ai_flags",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("message_id", sa.Integer(), nullable=True),
        sa.Column("plan_id", sa.Integer(), nullable=True),
        sa.Column("source", sa.String(length=16), nullable=False),
        sa.Column("reason", sa.String(length=64), nullable=False),
        sa.Column("comment", sa.String(length=300), nullable=True),
        sa.Column("status", sa.String(length=16), server_default="open", nullable=False),
        sa.Column("admin_note", sa.String(length=1000), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_ai_flags_user_id_users"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["user_id", "message_id"],
            ["coach_messages.user_id", "coach_messages.id"],
            name=op.f("fk_ai_flags_user_id_coach_messages"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id", "plan_id"],
            ["plans.user_id", "plans.id"],
            name=op.f("fk_ai_flags_user_id_plans"),
            ondelete="CASCADE",
        ),
        # A flag points to exactly one coach message or one plan.
        sa.CheckConstraint(
            "(message_id IS NULL) <> (plan_id IS NULL)", name=op.f("ck_ai_flags_one_target")
        ),
    )
    op.create_index(op.f("ix_ai_flags_user_id"), "ai_flags", ["user_id"])
    op.create_index("ix_ai_flags_status_created_at", "ai_flags", ["status", "created_at"])


def downgrade() -> None:
    op.drop_table("ai_flags")
    op.drop_index("uq_coach_messages_user_id_id", table_name="coach_messages")
    op.drop_index("uq_plans_user_id_id", table_name="plans")
    op.drop_column("plans", "checks")
    op.drop_column("goals", "available_days")
    op.drop_column("users", "role")
