# Flask API/page route handlers for orders.
from flask import Blueprint, current_app, request, session
from flask_login import current_user, login_required

from app.extensions import db, limiter
from app.models.order import Order, OrderStatus, PaymentStatus
from app.models.user import UserRole
from app.security.permissions import roles_required
from app.responses import error_response, success_response
from app.services.collection_service import as_utc, get_student_collection_qr
from app.services.errors import OrderError
from app.services.geofence_service import enforce_order_geofence
from app.services.realtime_service import publish_order_event
from app.services.user_block_service import is_phone_blocked
from app.services.order_details import parse_customer_details
from app.services.order_query_service import (
    get_order_for_student,
    list_orders_for_student,
    pagination_info,
    parse_pagination,
)
from app.services.order_serializer import serialize_order, serialize_tracking
from app.services.order_service import cancel_unconfirmed_order_by_student, create_order
from app.services.upi_payment_service import start_upi_payment
from app.services.upi_service import render_token_qr_svg

orders_bp = Blueprint("orders", __name__, url_prefix="/api/orders")


def _order_error(exc):
    return error_response(exc.code, exc.message, exc.status)


@orders_bp.route("", methods=["POST"])
@login_required
@roles_required(UserRole.STUDENT)
@limiter.limit("10 per minute")
def create_order_route():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)

    if getattr(current_user, "is_blocked", False) or is_phone_blocked(getattr(current_user, "mobile_number", None)):
        return error_response(
            "USER_BLOCKED",
            "Your account has been blocked. Only an administrator can unban your account.",
            403,
        )
    if is_phone_blocked(payload.get("customer_phone")):
        return error_response(
            "PHONE_BLOCKED",
            "This mobile number has been blocked and cannot be used to place orders.",
            403,
        )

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
        customer = parse_customer_details(payload)
        order, raw_token = create_order(
            student_id=current_user.id,
            raw_items=payload.get("items"),
            idempotency_key=request.headers.get("Idempotency-Key"),
            customer=customer,
            redeem_tokens=payload.get("redeem_tokens", 0),
        )
    except OrderError as exc:
        return _order_error(exc)

    data = serialize_order(order, raw_token)
    if (
        payload.get("initiate_upi")
        and order.order_status == OrderStatus.PENDING_PAYMENT
        and order.payment_status in (PaymentStatus.PENDING, PaymentStatus.AWAITING_CONFIRMATION)
    ):
        try:
            data["upi_payment"] = start_upi_payment(
                order.id,
                current_user.id,
                return_url=payload.get("return_url"),
            )
        except OrderError as exc:
            db.session.rollback()
            if exc.code == "ORDER_NOT_PAYABLE":
                fresh = db.session.get(Order, order.id) or order
                data = serialize_order(fresh, raw_token)
            else:
                return _order_error(exc)
        except Exception:
            db.session.rollback()
            current_app.logger.exception("Inline UPI initiation failed for order %s", order.id)

    if raw_token is not None:
        # Order is persisted in DB first; now publish real-time notification.
        # Only alert kitchen immediately when payment is already verified (e.g. token-covered order).
        is_paid = order.payment_status == PaymentStatus.PAID
        publish_order_event(
            order,
            "order_paid" if is_paid else "order_created",
            notify_kitchen=is_paid,
            notify_student=True,
        )
        return success_response("Order created successfully", data, 201)

    # Retry with the same Idempotency-Key: return the original order.
    return success_response("Existing order returned", data, 200)


@orders_bp.route("", methods=["GET"])
@login_required
@roles_required(UserRole.STUDENT)
def list_my_orders():
    try:
        page, per_page = parse_pagination(request.args)
    except OrderError as exc:
        return _order_error(exc)

    pagination = list_orders_for_student(current_user.id, page, per_page)

    return success_response("Orders retrieved", {
        "orders": [serialize_order(order, include_qr_svg=True) for order in pagination.items],
        "pagination": pagination_info(pagination),
    })


@orders_bp.route("/<int:order_id>", methods=["GET"])
@login_required
@roles_required(UserRole.STUDENT)
def get_my_order(order_id):
    order = get_order_for_student(current_user.id, order_id)
    if order is None:
        return error_response("ORDER_NOT_FOUND", "Order not found.", 404)

    return success_response("Order retrieved", serialize_order(order, include_qr_svg=True))


@orders_bp.route("/<int:order_id>/tracking", methods=["GET"])
@login_required
@roles_required(UserRole.STUDENT)
def get_my_order_tracking(order_id):
    order = get_order_for_student(current_user.id, order_id)
    if order is None:
        return error_response("ORDER_NOT_FOUND", "Order not found.", 404)

    return success_response("Order status retrieved", serialize_tracking(order))


@orders_bp.route("/<int:order_id>/collection-qr", methods=["GET"])
@login_required
@roles_required(UserRole.STUDENT)
def get_collection_qr(order_id):
    try:
        raw_token, token, order = get_student_collection_qr(order_id, current_user.id)
    except OrderError as exc:
        return _order_error(exc)

    response, status = success_response("Collection code retrieved", {
        "token": raw_token,
        "qr_svg": render_token_qr_svg(raw_token),
        "expires_at": as_utc(token.expires_at).isoformat(),
        "order_number": order.order_number,
    })
    response.headers["Cache-Control"] = "no-store"
    return response, status


@orders_bp.route("/<int:order_id>/cancel", methods=["POST"])
@login_required
@roles_required(UserRole.STUDENT)
def cancel_my_unconfirmed_order(order_id):
    payload = request.get_json(silent=True)
    if payload is None:
        payload = {}
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)
    reason = payload.get("reason", "Cancelled by student before payment confirmation")
    if not isinstance(reason, str) or not reason.strip():
        reason = "Cancelled by student before payment confirmation"
    try:
        order = cancel_unconfirmed_order_by_student(order_id, current_user.id, reason.strip()[:200])
    except OrderError as exc:
        return _order_error(exc)
    publish_order_event(order, "order_cancelled", notify_kitchen=True, notify_student=True)
    return success_response("Order cancelled", serialize_order(order, include_qr_svg=True))
