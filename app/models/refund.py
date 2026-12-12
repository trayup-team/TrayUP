# SQLAlchemy database model for refund.
from app.extensions import db
from app.models.order import utcnow


class RefundStatus:
    PENDING = "pending"      # Requested by an administrator; transfer not yet confirmed
    PROCESSED = "processed"  # Money returned to the customer
    FAILED = "failed"        # Manual transfer failed


class Refund(db.Model):
    __tablename__ = "refunds"

    __table_args__ = (
        db.CheckConstraint("amount_paise > 0", name="ck_refunds_amount_positive"),
    )

    id = db.Column(db.Integer, primary_key=True)

    payment_id = db.Column(
        db.Integer,
        db.ForeignKey("payments.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    order_id = db.Column(
        db.Integer,
        db.ForeignKey("orders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    external_reference = db.Column(db.String(64), unique=True, nullable=True)

    amount_paise = db.Column(db.Integer, nullable=False)
    status = db.Column(db.String(20), nullable=False, default=RefundStatus.PENDING, index=True)
    reason = db.Column(db.String(255), nullable=True)

    requested_by = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    processed_by = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="SET NULL", name="fk_refunds_processed_by_users"),
        nullable=True,
        index=True,
    )

    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    processed_at = db.Column(db.DateTime(timezone=True), nullable=True)
