import uuid
"""Order helpers for tests using the current authenticated order workflow."""
from app.services.order_service import create_order as _create_order


def create_order_for(student_id, raw_items, idempotency_key=None):
    return _create_order(student_id, raw_items, idempotency_key=idempotency_key)


def pay_order(order):
    """Pay an order through the UPI path: the student sends a UTR and the canteen confirms it.

    Each step is the real service function the app uses. Returns the Payment row.
    """
    from app.models.payment import Payment
    from app.services.upi_payment_service import confirm_upi_payment, start_upi_payment, submit_upi_claim

    start_upi_payment(order.id, order.student_id)
    utr = f"{uuid.uuid4().int % 10 ** 12:012d}"
    submit_upi_claim(order.id, order.student_id, utr)
    confirm_upi_payment(order.id, None, "test payment")
    return Payment.query.filter_by(order_id=order.id).order_by(Payment.created_at.desc()).first()
