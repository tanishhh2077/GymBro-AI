"""add planned_workouts.duration_min

The weekly plan stores each workout's minutes (0 on a rest day), so the plan screen
can show them and the safety checks can be re-run from the stored rows.

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-06
"""

import sqlalchemy as sa

from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "planned_workouts",
        sa.Column("duration_min", sa.SmallInteger(), server_default="0", nullable=False),
    )


def downgrade() -> None:
    op.drop_column("planned_workouts", "duration_min")
