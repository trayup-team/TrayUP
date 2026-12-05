"""Drop the leftover Razorpay default from webhook_events.provider.

Revision ID: 4f5a6b7c8d9e
Revises: 3e4f5a6b7c8d
Create Date: 2026-12-05 12:00:00.000000

Every webhook event is now written with its provider set explicitly (PhonePe), so the
database no longer needs a default. Existing rows are not changed. The downgrade puts the
old default back so an older build that relied on it keeps working.
"""

import sqlalchemy as sa
from alembic import op

revision = "4f5a6b7c8d9e"
down_revision = "3e4f5a6b7c8d"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("webhook_events", schema=None) as batch_op:
        batch_op.alter_column(
            "provider",
            existing_type=sa.String(length=32),
            existing_nullable=False,
            server_default=None,
        )


def downgrade():
    with op.batch_alter_table("webhook_events", schema=None) as batch_op:
        batch_op.alter_column(
            "provider",
            existing_type=sa.String(length=32),
            existing_nullable=False,
            server_default="razorpay",
        )
