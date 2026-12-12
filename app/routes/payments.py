# Flask API/page route handlers for payments.
from flask import Blueprint, current_app, make_response, request, session
from flask_login import current_user, login_required

from app.extensions import csrf, db, limiter
from app.models.user import UserRole
from app.security.permissions import roles_required
from app.responses import error_response, success_response
from app.services.collection_service import build_receipt_token
from app.services.errors import OrderError
from app.services.canteen_service import are_payments_enabled, is_accepting_orders
from app.services.geofence_service import enforce_order_geofence
from app.services.order_service import expire_order, payment_window_closed
from app.services.realtime_service import publish_order_event
from app.services.upi_payment_service import (
    available_payment_methods,
    check_phonepe_order_status,
    payment_methods,
    phonepe_webhook,
    start_upi_payment,
    submit_upi_claim,
    upi_qr_for_order,
)
from app.services.inventory_service import commit_reservations
from app.models.order import Order, OrderStatus, PaymentStatus
from app.models.order_status_history import OrderStatusHistory
from app.services.time_utils import utcnow

payments_bp = Blueprint("payments", __name__, url_prefix="/api/payments")


def _order_error(exc):
    return error_response(exc.code, exc.message, exc.status)


def _check_payments_allowed():
    ok, reason = are_payments_enabled()
    if ok:
        return None
    code = "PAYMENTS_DISABLED" if is_accepting_orders() else "CANTEEN_CLOSED"
    return error_response(code, reason or "Payments are currently disabled.", 409)


@payments_bp.get("/methods")
@login_required
@roles_required(UserRole.STUDENT)
def payment_methods_route():
    raw_order_id = request.args.get("order_id", "")
    if not raw_order_id:
        return success_response("Payment methods retrieved", available_payment_methods())
    try:
        order_id = int(raw_order_id)
        if order_id < 1:
            raise ValueError
        data = payment_methods(order_id, current_user.id)
    except ValueError:
        return error_response("INVALID_ORDER_ID", "order_id must be a positive whole number.", 400)
    except OrderError as exc:
        db.session.rollback()
        return _order_error(exc)
    return success_response("Payment methods retrieved", data)


@payments_bp.post("/upi/initiate")
@login_required
@roles_required(UserRole.STUDENT)
@limiter.limit("10 per minute")
def initiate_upi_route():
    blocked = _check_payments_allowed()
    if blocked is not None:
        return blocked
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)
    order_id = payload.get("order_id")
    if isinstance(order_id, bool) or not isinstance(order_id, int) or order_id < 1:
        return error_response("INVALID_ORDER_ID", "order_id must be a positive whole number.", 400)
    try:
        data = start_upi_payment(
            order_id,
            current_user.id,
            return_url=payload.get("return_url"),
        )
    except OrderError as exc:
        db.session.rollback()
        return _order_error(exc)
    return success_response("UPI payment initiated", data)


@payments_bp.get("/<int:order_id>/upi-qr.svg")
@login_required
@roles_required(UserRole.STUDENT)
def upi_qr_route(order_id):
    blocked = _check_payments_allowed()
    if blocked is not None:
        return blocked
    try:
        svg = upi_qr_for_order(order_id, current_user.id)
    except OrderError as exc:
        db.session.rollback()
        return _order_error(exc)
    response = make_response(svg)
    response.mimetype = "image/svg+xml"
    response.headers["Cache-Control"] = "no-store"
    return response


@payments_bp.post("/upi/submit-claim")
@login_required
@roles_required(UserRole.STUDENT)
@limiter.limit("10 per minute")
def submit_upi_claim_route():
    blocked = _check_payments_allowed()
    if blocked is not None:
        return blocked
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)
    order_id = payload.get("order_id")
    if isinstance(order_id, bool) or not isinstance(order_id, int) or order_id < 1:
        return error_response("INVALID_ORDER_ID", "order_id must be a positive whole number.", 400)
    geofence_ok, geofence_err = enforce_order_geofence(
        payload,
        request.headers,
        session,
        subject_id=current_user.id,
    )
    if not geofence_ok:
        code, message, status = geofence_err
        return error_response(code, message, status)
    try:
        order = submit_upi_claim(
            order_id,
            current_user.id,
            raw_utr=payload.get("utr_number"),
            payment_app=payload.get("payment_app"),
        )
    except OrderError as exc:
        db.session.rollback()
        return _order_error(exc)
    if getattr(order, "_newly_claimed", True):
        publish_order_event(order, "payment_claim_submitted", notify_kitchen=True, notify_student=True)
    has_receipt = (
        order.order_status != OrderStatus.CANCELLED
        and order.payment_status == PaymentStatus.PAID
    )
    return success_response("Payment notification submitted", {
        "payment_status": order.payment_status,
        "order_status": order.order_status,
        "order_id": order.id,
        "order_number": order.order_number,
        "utr_number": order.utr_number,
        "receipt_token": build_receipt_token(order) if has_receipt else None,
    })


@payments_bp.post("/sandbox/complete")
@login_required
@roles_required(UserRole.STUDENT)
def complete_sandbox_payment_route():
    if not current_app.testing:
        return error_response("PAYMENT_METHOD_DISABLED", "Sandbox payments are not available.", 404)
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)
    order_id = payload.get("order_id")
    if isinstance(order_id, bool) or not isinstance(order_id, int) or order_id < 1:
        return error_response("INVALID_ORDER_ID", "order_id must be a positive whole number.", 400)
    order = Order.query.filter_by(id=order_id, student_id=current_user.id).with_for_update().first()
    if order is None:
        return error_response("ORDER_NOT_FOUND", "Order not found.", 404)
    if order.order_status != OrderStatus.PENDING_PAYMENT or order.payment_status != PaymentStatus.PENDING:
        return error_response("ORDER_NOT_PAYABLE", "This order is not waiting for payment.", 409)
    previous = order.order_status
    now = utcnow()
    commit_reservations(order.id)
    order.payment_status = PaymentStatus.PAID
    order.order_status = OrderStatus.RECEIVED
    db.session.add(OrderStatusHistory(
        order_id=order.id,
        previous_status=previous,
        new_status=OrderStatus.RECEIVED,
        changed_by=None,
        changed_at=now,
        notes="Sandbox payment completed",
    ))
    db.session.commit()
    publish_order_event(order, "order_paid", notify_kitchen=True, notify_student=True)
    return success_response("Sandbox payment completed", {
        "payment_status": order.payment_status,
        "order_status": order.order_status,
    })


@payments_bp.get("/<int:order_id>/status")
@login_required
@roles_required(UserRole.STUDENT)
def payment_status_route(order_id):
    order = Order.query.filter_by(id=order_id, student_id=current_user.id).first()
    if order is None:
        return error_response("ORDER_NOT_FOUND", "Order not found.", 404)
    if (
        order.order_status == OrderStatus.PENDING_PAYMENT
        and order.payment_status == PaymentStatus.PENDING
        and payment_window_closed(order)
    ):
        expire_order(order)
        db.session.commit()
    elif (
        order.order_status == OrderStatus.PENDING_PAYMENT
        and order.payment_status in (PaymentStatus.PENDING, PaymentStatus.AWAITING_CONFIRMATION)
    ):
        order = check_phonepe_order_status(order)
    has_receipt = (
        order.order_status != OrderStatus.CANCELLED
        and order.payment_status == PaymentStatus.PAID
    )
    is_expired = (
        order.order_status == OrderStatus.CANCELLED
        and order.payment_status == PaymentStatus.FAILED
        and payment_window_closed(order)
    )
    return success_response("Payment status retrieved", {
        "order_id": order.id,
        "order_number": order.order_number,
        "payment_status": order.payment_status,
        "order_status": order.order_status,
        "amount_paise": order.total_paise,
        "is_expired": is_expired,
        "expires_at": order.expires_at.isoformat() if order.expires_at else None,
        "receipt_token": build_receipt_token(order) if has_receipt else None,
    })


@payments_bp.post("/webhook/phonepe")
@payments_bp.post("/webhook/phonepe/<canteen_id>")
@csrf.exempt
@limiter.limit("120 per minute")
def phonepe_webhook_route(canteen_id="canteen_1"):
    try:
        outcome = phonepe_webhook(
            request.get_data(cache=False),
            request.headers.get("X-VERIFY", ""),
            canteen_id=canteen_id,
        )
    except OrderError as exc:
        db.session.rollback()
        return _order_error(exc)
    return success_response("PhonePe webhook received", {"outcome": outcome, "canteen_id": canteen_id})
