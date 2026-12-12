# Alembic database migration script: 1c2d3e4f5a6b add game token rewards.
"""Add dual-mode games and student token rewards.

Revision ID: 1c2d3e4f5a6b
Revises: f8a2c6d4e0b1
Create Date: 2026-12-03
"""
from alembic import op
import sqlalchemy as sa

revision = "1c2d3e4f5a6b"
down_revision = "f8a2c6d4e0b1"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "student_token_wallets",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("balance", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("earned_today", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("earned_today_date", sa.Date(), nullable=False),
        sa.Column("max_reached_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("notified_at_max", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("user_id", name="uq_student_token_wallet_user"),
        sa.CheckConstraint("balance >= 0 AND balance <= 200", name="ck_token_wallet_balance_cap"),
        sa.CheckConstraint("earned_today >= 0 AND earned_today <= 50", name="ck_token_wallet_daily_cap"),
    )
    op.create_index("ix_student_token_wallets_earned_today_date", "student_token_wallets", ["earned_today_date"])
    op.create_index("ix_student_token_wallets_expires_at", "student_token_wallets", ["expires_at"])

    op.create_table(
        "game_sessions",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("game_type", sa.String(length=32), nullable=False),
        sa.Column("seed", sa.String(length=16), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(length=16), nullable=False, server_default="active"),
        sa.Column("score", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("tokens_awarded", sa.Integer(), nullable=False, server_default="0"),
        sa.CheckConstraint("game_type IN ('stack_burger', 'order_memory')", name="ck_game_session_type"),
        sa.CheckConstraint("status IN ('active', 'completed', 'expired', 'rejected')", name="ck_game_session_status"),
    )
    op.create_index("ix_game_sessions_user_id", "game_sessions", ["user_id"])
    op.create_index("ix_game_sessions_started_at", "game_sessions", ["started_at"])
    op.create_index("ix_game_sessions_status", "game_sessions", ["status"])

    op.create_table(
        "token_transactions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("delta", sa.Integer(), nullable=False),
        sa.Column("reason", sa.String(length=32), nullable=False),
        sa.Column("order_id", sa.Integer(), sa.ForeignKey("orders.id", ondelete="SET NULL"), nullable=True),
        sa.Column("session_id", sa.String(length=36), sa.ForeignKey("game_sessions.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "reason IN ('game_reward', 'order_discount', 'order_refund', 'max_cap_expired')",
            name="ck_token_transaction_reason",
        ),
    )
    op.create_index("ix_token_transactions_user_id", "token_transactions", ["user_id"])
    op.create_index("ix_token_transactions_order_id", "token_transactions", ["order_id"])
    op.create_index("ix_token_transactions_session_id", "token_transactions", ["session_id"])
    op.create_index("ix_token_transactions_created_at", "token_transactions", ["created_at"])

    with op.batch_alter_table("orders") as batch:
        batch.add_column(sa.Column("tokens_redeemed", sa.Integer(), nullable=False, server_default="0"))
        batch.add_column(sa.Column("token_discount_amount", sa.Integer(), nullable=False, server_default="0"))
        batch.add_column(sa.Column("token_expires_at_snapshot", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("tokens_refunded", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade():
    with op.batch_alter_table("orders") as batch:
        batch.drop_column("tokens_refunded")
        batch.drop_column("token_expires_at_snapshot")
        batch.drop_column("token_discount_amount")
        batch.drop_column("tokens_redeemed")
    op.drop_index("ix_token_transactions_created_at", table_name="token_transactions")
    op.drop_index("ix_token_transactions_session_id", table_name="token_transactions")
    op.drop_index("ix_token_transactions_order_id", table_name="token_transactions")
    op.drop_index("ix_token_transactions_user_id", table_name="token_transactions")
    op.drop_table("token_transactions")
    op.drop_index("ix_game_sessions_status", table_name="game_sessions")
    op.drop_index("ix_game_sessions_started_at", table_name="game_sessions")
    op.drop_index("ix_game_sessions_user_id", table_name="game_sessions")
    op.drop_table("game_sessions")
    op.drop_index("ix_student_token_wallets_expires_at", table_name="student_token_wallets")
    op.drop_index("ix_student_token_wallets_earned_today_date", table_name="student_token_wallets")
    op.drop_table("student_token_wallets")
