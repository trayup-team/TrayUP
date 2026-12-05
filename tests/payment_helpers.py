"""Helpers for tests that need a confirmed UPI payment."""
from app.models.payment import Payment
from app.services.upi_payment_service import confirm_upi_payment, submit_upi_claim


def confirm_order_payment(order):
    utr_number = f"{order.id:012d}"
    submit_upi_claim(order.id, order.student_id, utr_number)
    confirmed_order = confirm_upi_payment(order.id, staff_id=None, notes="Test UPI payment")
    payment = Payment.query.filter_by(order_id=order.id).one()
    return payment, confirmed_order
