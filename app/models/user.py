from datetime import datetime, timezone

from flask_login import UserMixin
from sqlalchemy import false as sql_false
from werkzeug.security import check_password_hash, generate_password_hash

from app.extensions import db


def utcnow():
    return datetime.now(timezone.utc)


class UserRole:
    ADMIN = "ADMIN"
    KITCHEN = "KITCHEN"
    STUDENT = "STUDENT"


class User(UserMixin, db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=True, index=True)
    mobile_number = db.Column(db.String(16), unique=True, nullable=True, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(20), nullable=False, default=UserRole.STUDENT, index=True)

    # Overrides UserMixin.is_active. load_user() rejects inactive users.
    is_active = db.Column(db.Boolean, nullable=False, default=True)

<<<<<<< HEAD
=======
    # User blocking and payment rejection tracking.
    is_blocked = db.Column(db.Boolean, nullable=False, default=False, server_default=sql_false())
    blocked_at = db.Column(db.DateTime(timezone=True), nullable=True)
    blocked_reason = db.Column(db.String(255), nullable=True)
    blocked_by_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    payment_rejection_count = db.Column(db.Integer, nullable=False, default=0, server_default="0")
    mobile_verified = db.Column(db.Boolean, nullable=False, default=False, server_default=sql_false())
    email_verified = db.Column(db.Boolean, nullable=False, default=False, server_default=sql_false())
    auth_provider = db.Column(db.String(32), nullable=False, default="email", server_default="email")
    google_sub = db.Column(db.String(64), unique=True, nullable=True, index=True)

>>>>>>> 2113144 (Upgraded code)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    password_changed_at = db.Column(db.DateTime(timezone=True), nullable=True)

    # Two-factor authentication (TOTP). Administrators must enable it before they can use
    # admin features; see app/__init__.py. The secret is base32 and is only used by the server.
    mfa_enabled = db.Column(db.Boolean, nullable=False, default=False, server_default=sql_false())
    mfa_secret = db.Column(db.String(64), nullable=True)
    mfa_last_step = db.Column(db.BigInteger, nullable=True)
    mfa_failed_attempts = db.Column(db.Integer, nullable=False, default=0, server_default="0")
    mfa_locked_until = db.Column(db.DateTime(timezone=True), nullable=True)

    @property
    def mfa_required(self):
        return self.role == UserRole.ADMIN

    def set_password(self, raw_password):
        self.password_hash = generate_password_hash(raw_password, method="scrypt")

    def check_password(self, raw_password):
        if not isinstance(self.password_hash, str) or not self.password_hash or not isinstance(raw_password, str):
            return False
        try:
            return check_password_hash(self.password_hash, raw_password)
        except (ValueError, TypeError, AttributeError):
            return False
