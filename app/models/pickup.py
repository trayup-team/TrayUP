# SQLAlchemy database model for pickup.
from app.extensions import db
from app.models.order import utcnow


class PickupStatus:
    RESERVED = "reserved"  # Place held for the order (waiting for payment, or paid and not yet collected)
    RELEASED = "released"  # Order expired or was cancelled, so the place was given back


class PickupCapacity(db.Model):
    """Places taken for one menu item in one pickup session. One row per (session, item).

    `reserved` is only ever changed by a conditional UPDATE in pickup_service, so it can never
    go above the item limit, even when orders arrive at the same moment.
    """

    __tablename__ = "pickup_capacity"

    __table_args__ = (
        db.CheckConstraint("reserved >= 0", name="ck_pickup_capacity_reserved_non_negative"),
    )

    session_at = db.Column(db.DateTime(timezone=True), primary_key=True)
    menu_item_id = db.Column(
        db.Integer,
        db.ForeignKey("menu_items.id"),
        primary_key=True,
    )
    reserved = db.Column(db.Integer, nullable=False, default=0, server_default="0")


class PickupReservation(db.Model):
    """One order line's place in one pickup session. Released when the order expires or is cancelled."""

    __tablename__ = "pickup_reservations"

    __table_args__ = (
        db.CheckConstraint("quantity > 0", name="ck_pickup_reservations_quantity_positive"),
        # An order lists each menu item at most once, so it has at most one place per item.
        db.UniqueConstraint("order_id", "menu_item_id", name="uq_pickup_reservations_order_item"),
    )

    id = db.Column(db.Integer, primary_key=True)

    order_id = db.Column(
        db.Integer,
        db.ForeignKey("orders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    menu_item_id = db.Column(
        db.Integer,
        db.ForeignKey("menu_items.id"),
        nullable=False,
        index=True,
    )
    session_at = db.Column(db.DateTime(timezone=True), nullable=False, index=True)

    quantity = db.Column(db.Integer, nullable=False)
    status = db.Column(
        db.String(20),
        nullable=False,
        default=PickupStatus.RESERVED,
        index=True,
    )

    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
