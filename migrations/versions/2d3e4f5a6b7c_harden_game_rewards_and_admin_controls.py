# Alembic database migration script: 2d3e4f5a6b7c harden game rewards and admin controls.
"""Harden game reward constraints, add game configs and ledger audit fields.

Revision ID: 2d3e4f5a6b7c
Revises: 1c2d3e4f5a6b
Create Date: 2026-12-03
"""
from alembic import op
import sqlalchemy as sa

revision = "2d3e4f5a6b7c"
down_revision = "1c2d3e4f5a6b"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "game_configs",
        sa.Column("game_type", sa.String(length=32), primary_key=True),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
    )

    with op.batch_alter_table("game_sessions") as batch:
        batch.drop_constraint("ck_game_session_type", type_="check")
        batch.create_check_constraint(
            "ck_game_session_type",
            "game_type IN ('stack_burger', 'order_memory', 'dino_runner', 'flappy_bird', 'snake_classic', 'hopy_jumper')",
        )
        batch.create_index("ix_game_sessions_user_status", ["user_id", "status"])

    with op.batch_alter_table("token_transactions") as batch:
        batch.add_column(sa.Column("actor_user_id", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("note", sa.String(length=200), nullable=True))
        batch.create_foreign_key(
            "fk_token_transactions_actor_user_id_users",
            "users",
            ["actor_user_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch.drop_constraint("ck_token_transaction_reason", type_="check")
        batch.create_check_constraint(
            "ck_token_transaction_reason",
            "reason IN ('game_reward', 'order_discount', 'order_refund', 'max_cap_expired', 'admin_adjustment')",
        )
        batch.create_unique_constraint("uq_token_transactions_session_id", ["session_id"])
        batch.create_index("ix_token_transactions_actor_user_id", ["actor_user_id"])
        batch.create_index("ix_token_transactions_user_created", ["user_id", "created_at"])


def downgrade():
    # Clean up any rows using newly added enum values so the downgrade check constraints succeed.
    op.execute(
        sa.text(
            "DELETE FROM token_transactions WHERE reason NOT IN "
            "('game_reward', 'order_discount', 'order_refund', 'max_cap_expired')"
        )
    )
    op.execute(
        sa.text(
            "DELETE FROM game_sessions WHERE game_type NOT IN ('stack_burger', 'order_memory')"
        )
    )

    with op.batch_alter_table("token_transactions") as batch:
        batch.drop_index("ix_token_transactions_user_created")
        batch.drop_index("ix_token_transactions_actor_user_id")
        batch.drop_constraint("uq_token_transactions_session_id", type_="unique")
        batch.drop_constraint("ck_token_transaction_reason", type_="check")
        batch.create_check_constraint(
            "ck_token_transaction_reason",
            "reason IN ('game_reward', 'order_discount', 'order_refund', 'max_cap_expired')",
        )
        batch.drop_constraint("fk_token_transactions_actor_user_id_users", type_="foreignkey")
        batch.drop_column("note")
        batch.drop_column("actor_user_id")

    with op.batch_alter_table("game_sessions") as batch:
        batch.drop_index("ix_game_sessions_user_status")
        batch.drop_constraint("ck_game_session_type", type_="check")
        batch.create_check_constraint(
            "ck_game_session_type",
            "game_type IN ('stack_burger', 'order_memory')",
        )

    op.drop_table("game_configs")
