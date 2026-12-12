# SQLAlchemy database model for canteen.
from datetime import datetime, time, timezone

from app.extensions import db


def utcnow():
    return datetime.now(timezone.utc)


class CanteenSettings(db.Model):
    """Singleton settings row controlling ordering and public canteen details."""

    __tablename__ = "canteen_settings"
    __table_args__ = (db.CheckConstraint("id = 1", name="ck_canteen_settings_singleton"),)

    id = db.Column(db.Integer, primary_key=True, autoincrement=False)
    is_accepting_orders = db.Column(db.Boolean, nullable=False, default=True, server_default=db.true())
    closed_message = db.Column(db.String(200), nullable=True)
    canteen_name = db.Column(db.String(120), nullable=False, default="Charts and Juice", server_default="Charts and Juice")
    opens_at = db.Column(db.Time, nullable=False, default=time(8, 0), server_default="08:00:00")
    closes_at = db.Column(db.Time, nullable=False, default=time(18, 0), server_default="18:00:00")
    payment_provider = db.Column(db.String(32), nullable=False, default="sandbox", server_default="sandbox")
    merchant_display_name = db.Column(
        db.String(100), nullable=False, default="Charts and Juice", server_default="Charts and Juice"
    )
    upi_vpa = db.Column(db.String(100), nullable=True)
    second_canteen_enabled = db.Column(db.Boolean, nullable=False, default=True, server_default=db.true())
    second_canteen_name = db.Column(
        db.String(120), nullable=False, default="Nescafe", server_default="Nescafe"
    )
    second_merchant_display_name = db.Column(
        db.String(100), nullable=False, default="Nescafe", server_default="Nescafe"
    )
    second_upi_vpa = db.Column(db.String(100), nullable=True)
    cash_enabled = db.Column(db.Boolean, nullable=False, default=False, server_default=db.false())
    cash_max_order_paise = db.Column(db.Integer, nullable=False, default=15000, server_default="15000")
    geofence_enabled = db.Column(db.Boolean, nullable=False, default=False, server_default=db.false())
    geofence_name = db.Column(
        db.String(120),
        nullable=False,
        default="CMR University SOET Building",
        server_default="CMR University SOET Building",
    )
    geofence_lat = db.Column(db.Float, nullable=False, default=13.119126, server_default="13.119126")
    geofence_lng = db.Column(db.Float, nullable=False, default=77.660266, server_default="77.660266")
    geofence_radius_m = db.Column(db.Integer, nullable=False, default=60, server_default="60")
    geofence_max_accuracy_m = db.Column(db.Integer, nullable=False, default=30, server_default="30")
    geofence_version = db.Column(db.Integer, nullable=False, default=1, server_default="1")
    geofence_updated_at = db.Column(db.DateTime(timezone=True), nullable=True)
    geofence_updated_by_id = db.Column(db.Integer, nullable=True)
    geofence_override_until = db.Column(db.DateTime(timezone=True), nullable=True)
    geofence_override_reason = db.Column(db.String(200), nullable=True)
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)
