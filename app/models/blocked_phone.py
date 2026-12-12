# SQLAlchemy database model for blocked phone.
from datetime import datetime, timezone

from app.extensions import db


def utcnow():
    return datetime.now(timezone.utc)


class BlockedPhone(db.Model):
    """Blacklisted Indian mobile numbers that cannot register, log in, or place orders."""

    __tablename__ = "blocked_phones"

    id = db.Column(db.Integer, primary_key=True)
    mobile_number = db.Column(db.String(16), unique=True, nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    reason = db.Column(db.String(255), nullable=True)
    blocked_by_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
