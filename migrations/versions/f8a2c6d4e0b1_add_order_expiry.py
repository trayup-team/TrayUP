# Alembic database migration script: f8a2c6d4e0b1 add order expiry.
"""add explicit expiry timestamp to orders

Revision ID: f8a2c6d4e0b1
Revises: e5f6a7b8c9d0
"""
from alembic import op
import sqlalchemy as sa


revision = "f8a2c6d4e0b1"
down_revision = "e5f6a7b8c9d0"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("orders", schema=None) as batch_op:
        batch_op.add_column(sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.create_index(batch_op.f("ix_orders_expires_at"), ["expires_at"], unique=False)


def downgrade():
    with op.batch_alter_table("orders", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_orders_expires_at"))
        batch_op.drop_column("expires_at")
