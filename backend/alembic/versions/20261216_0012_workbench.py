"""One workbench per authenticated user."""

import sqlalchemy as sa
from sqlalchemy.dialects import mysql

from alembic import op

revision = "20261216_0012_workbench"
down_revision = "20260915_0011_e8_pending_actions"
branch_labels = None
depends_on = None


def upgrade():
    owner = sa.String(36).with_variant(mysql.CHAR(36, charset="ascii", collation="ascii_bin"), "mysql")
    op.create_table(
        "user_workbenches",
        sa.Column("user_id", owner, sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("settings", sa.JSON(), nullable=False),
    )


def downgrade():
    op.drop_table("user_workbenches")
