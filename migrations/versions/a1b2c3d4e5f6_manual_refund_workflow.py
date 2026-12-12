# Alembic database migration script: a1b2c3d4e5f6 manual refund workflow.
"""support manual refund records

Revision ID: a1b2c3d4e5f6
Revises: 3e4f5a6b7c8d
"""
from alembic import op
import sqlalchemy as sa


revision = "a1b2c3d4e5f6"
down_revision = "3e4f5a6b7c8d"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("refunds", schema=None) as batch_op:
        batch_op.alter_column(
            "provider_refund_id",
            existing_type=sa.String(length=64),
            nullable=True,
            new_column_name="external_reference",
        )
        batch_op.add_column(sa.Column("processed_by", sa.Integer(), nullable=True))
        batch_op.create_foreign_key(
            "fk_refunds_processed_by_users",
            "users",
            ["processed_by"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.create_index("ix_refunds_processed_by", ["processed_by"], unique=False)

    with op.batch_alter_table("webhook_events", schema=None) as batch_op:
        batch_op.alter_column(
            "provider",
            existing_type=sa.String(length=32),
            existing_nullable=False,
            server_default="phonepe",
        )


def downgrade():
    with op.batch_alter_table("webhook_events", schema=None) as batch_op:
        batch_op.alter_column(
            "provider",
            existing_type=sa.String(length=32),
            existing_nullable=False,
            server_default="phonepe",
        )

    with op.batch_alter_table("refunds", schema=None) as batch_op:
        batch_op.drop_index("ix_refunds_processed_by")
        batch_op.drop_constraint("fk_refunds_processed_by_users", type_="foreignkey")
        batch_op.drop_column("processed_by")
        batch_op.alter_column(
            "external_reference",
            existing_type=sa.String(length=64),
            nullable=True,
            new_column_name="provider_refund_id",
        )
