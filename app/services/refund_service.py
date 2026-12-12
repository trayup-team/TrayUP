# Business logic service for refund service.
from datetime import timezone

from sqlalchemy.exc import IntegrityError

from app.extensions import db
from app.models.order import Order, PaymentStatus
from app.models.payment import Payment, PaymentRecordStatus
from app.models.refund import Refund, RefundStatus
from app.services.errors import OrderError
from app.services.time_utils import utcnow
from app.services.game_service import restore_order_tokens


def _as_utc(value):
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _sync_payment_status(payment):
    refunds = Refund.query.filter_by(payment_id=payment.id).all()
    processed = sum(r.amount_paise for r in refunds if r.status == RefundStatus.PROCESSED)
    pending = sum(r.amount_paise for r in refunds if r.status == RefundStatus.PENDING)
    remaining = payment.amount_paise - processed

    if processed and remaining <= 0:
        payment.status = PaymentRecordStatus.REFUNDED
        order_status = PaymentStatus.REFUNDED
    elif processed:
        payment.status = PaymentRecordStatus.PARTIALLY_REFUNDED
        order_status = PaymentStatus.PARTIALLY_REFUNDED
    elif pending:
        payment.status = PaymentRecordStatus.REFUND_REQUIRED
        order_status = PaymentStatus.PAID
    else:
        payment.status = PaymentRecordStatus.PAID
        order_status = PaymentStatus.PAID

    order = db.session.get(Order, payment.order_id)
    if order:
        order.payment_status = order_status


def _restore_tokens_if_fully_refunded(order):
    if order is None or not int(getattr(order, "tokens_redeemed", 0) or 0):
        return 0
    processed_total = sum(
        int(row.amount_paise or 0)
        for row in Refund.query.filter_by(order_id=order.id, status=RefundStatus.PROCESSED).all()
    )
    if processed_total >= int(order.total_paise or 0):
        return restore_order_tokens(order, utcnow())
    return 0


def request_refund(payment_id, admin_id, amount_paise, reason):
    """Record a full or partial refund for an administrator to send manually."""
    try:
        payment = Payment.query.filter_by(id=payment_id).with_for_update().first()
        if payment is None:
            raise OrderError("PAYMENT_NOT_FOUND", "Payment not found.", 404)

        order = db.session.get(Order, payment.order_id)
        if order is None:
            raise OrderError("ORDER_NOT_FOUND", "Order not found.", 404)

        if payment.status not in [PaymentRecordStatus.PAID, PaymentRecordStatus.REFUND_REQUIRED, PaymentRecordStatus.PARTIALLY_REFUNDED]:
            raise OrderError("PAYMENT_NOT_REFUNDABLE", "This payment cannot be refunded.", 409)

        amount = payment.amount_paise if amount_paise is None else amount_paise
        already = sum(
            r.amount_paise
            for r in Refund.query.filter_by(payment_id=payment.id).all()
            if r.status in [RefundStatus.PENDING, RefundStatus.PROCESSED]
        )
        if amount > payment.amount_paise - already:
            raise OrderError("REFUND_TOO_LARGE", "Refund exceeds the remaining captured amount.", 400)

        now = utcnow()
        refund = Refund(
            payment_id=payment.id,
            order_id=order.id,
            amount_paise=amount,
            status=RefundStatus.PENDING,
            reason=reason,
            requested_by=admin_id,
            created_at=now,
        )
        db.session.add(refund)
        db.session.flush()
        _sync_payment_status(payment)
        db.session.commit()
        return refund, payment, order

    except Exception:
        db.session.rollback()
        raise


def mark_refund_processed(refund_id, admin_id, external_reference):
    """Confirm a manual refund after its transfer has been sent."""
    reference = external_reference.strip() if isinstance(external_reference, str) else ""
    if not reference or len(reference) > 64:
        raise OrderError("INVALID_REFUND_REFERENCE", "Enter a transfer reference up to 64 characters.", 400)

    try:
        refund = Refund.query.filter_by(id=refund_id).with_for_update().first()
        if refund is None:
            raise OrderError("REFUND_NOT_FOUND", "Refund not found.", 404)
        if refund.status != RefundStatus.PENDING:
            raise OrderError("REFUND_NOT_PENDING", "Only pending refunds can be marked processed.", 409)
        duplicate = Refund.query.filter(
            Refund.external_reference == reference,
            Refund.id != refund.id,
        ).first()
        if duplicate:
            raise OrderError(
                "REFUND_REFERENCE_ALREADY_USED",
                "This transfer reference is already assigned to another refund.",
                409,
            )

        refund.status = RefundStatus.PROCESSED
        refund.external_reference = reference
        refund.processed_by = admin_id
        refund.processed_at = utcnow()
        payment = db.session.get(Payment, refund.payment_id)
        order = db.session.get(Order, refund.order_id)
        if payment is not None:
            _sync_payment_status(payment)
        if order is not None:
            _restore_tokens_if_fully_refunded(order)
        try:
            db.session.commit()
        except IntegrityError:
            db.session.rollback()
            if Refund.query.filter_by(external_reference=reference).first():
                raise OrderError(
                    "REFUND_REFERENCE_ALREADY_USED",
                    "This transfer reference is already assigned to another refund.",
                    409,
                )
            raise
        return refund, payment, order
    except Exception:
        db.session.rollback()
        raise


def reconcile_refund_status(payment_id):
    """Read-only summary useful for an admin's reconciliation screen."""
    payment = Payment.query.filter_by(id=payment_id).first()
    if payment is None:
        raise OrderError("PAYMENT_NOT_FOUND", "Payment not found.", 404)
    refunds = Refund.query.filter_by(payment_id=payment_id).all()
    return {
        "payment_id": payment.id,
        "payment_status": payment.status,
        "captured_paise": payment.amount_paise,
        "refunded_paise": sum(r.amount_paise for r in refunds if r.status == RefundStatus.PROCESSED),
        "pending_refund_paise": sum(r.amount_paise for r in refunds if r.status == RefundStatus.PENDING),
        "remaining_paise": payment.amount_paise - sum(
            r.amount_paise for r in refunds if r.status == RefundStatus.PROCESSED
        ),
    }


REFUNDABLE_RECORD_STATUSES = (
    PaymentRecordStatus.PAID,
    PaymentRecordStatus.REFUND_REQUIRED,
    PaymentRecordStatus.PARTIALLY_REFUNDED,
)


def list_payment_summaries(limit=50):
    """Recent payments with their refund totals and what can still be refunded (admin view).

    Refund totals are summed in one grouped query, so the list does not query once per payment.
    """
    from sqlalchemy import func

    payments = Payment.query.order_by(Payment.created_at.desc(), Payment.id.desc()).limit(limit).all()
    if not payments:
        return []

    payment_ids = [payment.id for payment in payments]
    totals = {}
    for payment_id, status, total in (
        db.session.query(Refund.payment_id, Refund.status, func.sum(Refund.amount_paise))
        .filter(Refund.payment_id.in_(payment_ids))
        .group_by(Refund.payment_id, Refund.status)
        .all()
    ):
        totals.setdefault(payment_id, {})[status] = int(total or 0)

    orders = {order.id: order for order in Order.query.filter(Order.id.in_({p.order_id for p in payments})).all()}

    summaries = []
    for payment in payments:
        order = orders.get(payment.order_id)
        paid_back = totals.get(payment.id, {}).get(RefundStatus.PROCESSED, 0)
        waiting = totals.get(payment.id, {}).get(RefundStatus.PENDING, 0)
        refundable = (
            max(0, payment.amount_paise - paid_back - waiting)
            if payment.status in REFUNDABLE_RECORD_STATUSES else 0
        )
        summaries.append({
            "payment_id": payment.id,
            "order_id": payment.order_id,
            "order_number": order.order_number if order else None,
            "order_status": order.order_status if order else None,
            "payment_status": payment.status,
            "currency": payment.currency,
            "amount_paise": payment.amount_paise,
            "refunded_paise": paid_back,
            "pending_refund_paise": waiting,
            "refundable_paise": refundable,
            "created_at": payment.created_at.isoformat() if payment.created_at else None,
        })
    return summaries


def list_recent_refunds(limit=50):
    rows = (
        db.session.query(Refund, Order.order_number)
        .join(Order, Order.id == Refund.order_id)
        .order_by(Refund.created_at.desc(), Refund.id.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": refund.id,
            "payment_id": refund.payment_id,
            "order_number": order_number,
            "amount_paise": refund.amount_paise,
            "status": refund.status,
            "reason": refund.reason,
            "external_reference": refund.external_reference,
            "requested_by": refund.requested_by,
            "processed_by": refund.processed_by,
            "created_at": refund.created_at.isoformat() if refund.created_at else None,
            "processed_at": refund.processed_at.isoformat() if refund.processed_at else None,
        }
        for refund, order_number in rows
    ]
