# Alembic database migration script: 3e4f5a6b7c8d add supabase high traffic indexes.
"""Add high-traffic lookup indexes for Supabase Free Tier scale.

Revision ID: 3e4f5a6b7c8d
Revises: 2d3e4f5a6b7c
Create Date: 2026-12-03 15:38:00.000000
"""

from alembic import op

revision = "3e4f5a6b7c8d"
down_revision = "2d3e4f5a6b7c"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("orders", schema=None) as batch_op:
        batch_op.create_index("ix_orders_created_at", ["created_at"], unique=False)
        batch_op.create_index("ix_orders_status_created", ["order_status", "created_at"], unique=False)
        batch_op.create_index("ix_orders_student_created", ["student_id", "created_at"], unique=False)

    with op.batch_alter_table("student_token_wallets", schema=None) as batch_op:
        batch_op.create_index("ix_student_token_wallets_user_id", ["user_id"], unique=False)

    with op.batch_alter_table("game_sessions", schema=None) as batch_op:
        batch_op.create_index("ix_game_sessions_status_started", ["status", "started_at"], unique=False)


def downgrade():
    with op.batch_alter_table("game_sessions", schema=None) as batch_op:
        batch_op.drop_index("ix_game_sessions_status_started")

    with op.batch_alter_table("student_token_wallets", schema=None) as batch_op:
        batch_op.drop_index("ix_student_token_wallets_user_id")

    with op.batch_alter_table("orders", schema=None) as batch_op:
        batch_op.drop_index("ix_orders_student_created")
        batch_op.drop_index("ix_orders_status_created")
        batch_op.drop_index("ix_orders_created_at")
