# SQLAlchemy database model for game token.
from datetime import datetime, timezone

from app.extensions import db

ALL_GAME_TYPES = (
    "order_memory",
    "dino_runner",
    "flappy_bird",
    "snake_classic",
    "hopy_jumper",
)

ALL_TOKEN_REASONS = (
    "game_reward",
    "order_discount",
    "order_refund",
    "max_cap_expired",
    "admin_adjustment",
)


def utcnow():
    return datetime.now(timezone.utc)


class StudentTokenWallet(db.Model):
    __tablename__ = "student_token_wallets"
    __table_args__ = (
        db.CheckConstraint("balance >= 0 AND balance <= 200", name="ck_token_wallet_balance_cap"),
        db.CheckConstraint("earned_today >= 0 AND earned_today <= 50", name="ck_token_wallet_daily_cap"),
        db.UniqueConstraint("user_id", name="uq_student_token_wallet_user"),
    )

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    balance = db.Column(db.Integer, nullable=False, default=0, server_default="0")
    earned_today = db.Column(db.Integer, nullable=False, default=0, server_default="0")
    earned_today_date = db.Column(db.Date, nullable=False, index=True)
    max_reached_at = db.Column(db.DateTime(timezone=True), nullable=True)
    expires_at = db.Column(db.DateTime(timezone=True), nullable=True, index=True)
    notified_at_max = db.Column(db.Boolean, nullable=False, default=False, server_default=db.false())
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    user = db.relationship("User", lazy="select")


class GameSession(db.Model):
    __tablename__ = "game_sessions"
    __table_args__ = (
        db.CheckConstraint(
            "game_type IN ('stack_burger', 'order_memory', 'dino_runner', 'flappy_bird', 'snake_classic', 'hopy_jumper')",
            name="ck_game_session_type",
        ),
        db.CheckConstraint("status IN ('active', 'completed', 'expired', 'rejected')", name="ck_game_session_status"),
        db.Index("ix_game_sessions_user_status", "user_id", "status"),
        db.Index("ix_game_sessions_status_started", "status", "started_at"),
    )

    id = db.Column(db.String(36), primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    game_type = db.Column(db.String(32), nullable=False)
    seed = db.Column(db.String(16), nullable=False)
    started_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    completed_at = db.Column(db.DateTime(timezone=True), nullable=True)
    status = db.Column(db.String(16), nullable=False, default="active", server_default="active", index=True)
    score = db.Column(db.Integer, nullable=False, default=0, server_default="0")
    tokens_awarded = db.Column(db.Integer, nullable=False, default=0, server_default="0")

    user = db.relationship("User", lazy="select")


class TokenTransaction(db.Model):
    __tablename__ = "token_transactions"
    __table_args__ = (
        db.CheckConstraint(
            "reason IN ('game_reward', 'order_discount', 'order_refund', 'max_cap_expired', 'admin_adjustment')",
            name="ck_token_transaction_reason",
        ),
        db.UniqueConstraint("session_id", name="uq_token_transactions_session_id"),
        db.Index("ix_token_transactions_user_created", "user_id", "created_at"),
    )

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    delta = db.Column(db.Integer, nullable=False)
    reason = db.Column(db.String(32), nullable=False)
    order_id = db.Column(db.Integer, db.ForeignKey("orders.id", ondelete="SET NULL"), nullable=True, index=True)
    session_id = db.Column(db.String(36), db.ForeignKey("game_sessions.id", ondelete="SET NULL"), nullable=True, index=True)
    actor_user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    note = db.Column(db.String(200), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, index=True)

    user = db.relationship("User", foreign_keys=[user_id], lazy="select")
    actor = db.relationship("User", foreign_keys=[actor_user_id], lazy="select")
    order = db.relationship("Order", lazy="select")
    game_session = db.relationship("GameSession", lazy="select")


class GameConfig(db.Model):
    __tablename__ = "game_configs"

    game_type = db.Column(db.String(32), primary_key=True)
    is_enabled = db.Column(db.Boolean, nullable=False, default=True, server_default=db.true())
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)
    updated_by = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
