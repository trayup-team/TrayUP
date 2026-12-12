# SQLAlchemy database model for geofence audit.
"""Immutable geofence audit log and durable real-time order notification events."""

from datetime import datetime, timezone

from app.extensions import db


def utcnow():
    return datetime.now(timezone.utc)


class GeofenceAuditLog(db.Model):
    """Append-only record of geofence configuration changes, overrides, and security alerts."""

    __tablename__ = "geofence_audit_logs"

    id = db.Column(db.Integer, primary_key=True)
    admin_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True, index=True)
    action = db.Column(db.String(64), nullable=False, index=True)
    status = db.Column(db.String(24), nullable=False, default="success")
    previous_radius_m = db.Column(db.Integer, nullable=True)
    new_radius_m = db.Column(db.Integer, nullable=True)
    previous_lat = db.Column(db.Float, nullable=True)
    previous_lng = db.Column(db.Float, nullable=True)
    new_lat = db.Column(db.Float, nullable=True)
    new_lng = db.Column(db.Float, nullable=True)
    previous_enabled = db.Column(db.Boolean, nullable=True)
    new_enabled = db.Column(db.Boolean, nullable=True)
    metadata_json = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, index=True)


class OrderNotificationEvent(db.Model):
    """Durable real-time event log for kitchen and student notification reconciliation."""

    __tablename__ = "order_notification_events"

    id = db.Column(db.Integer, primary_key=True)
    event_id = db.Column(db.String(64), nullable=False, unique=True, index=True)
    order_id = db.Column(db.Integer, db.ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    event_type = db.Column(db.String(48), nullable=False, index=True)
    target_role = db.Column(db.String(24), nullable=False, index=True)
    target_user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    payload_json = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, index=True)
