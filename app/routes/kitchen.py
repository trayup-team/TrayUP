# Flask API/page route handlers for kitchen.
from flask import Blueprint, request
from flask_login import current_user, login_required

from app.extensions import limiter
from app.models.user import UserRole
from app.responses import error_response, success_response
from app.security.permissions import roles_required
from app.services.canteen_service import VALID_CANTEEN_IDS, get_public_canteens
from app.services.collection_service import confirm_collection, preview_collection
from app.services.errors import OrderError
from app.services.kitchen_service import (
    cancel_preparing_order,
    change_order_status,
    get_kitchen_queue,
    parse_queue_limit,
)
from app.services.order_serializer import serialize_order
from app.services.order_service import payment_window_closed
from app.services.realtime_service import publish_order_event
from app.services.time_utils import utcnow
from app.extensions import db
from app.models.order import Order, OrderStatus, PaymentStatus
from app.services.upi_payment_service import confirm_upi_payment, reject_upi_payment
from app.models.user import User
from app.services.user_block_service import (
    block_user,
    list_students,
    serialize_student_moderation,
)

kitchen_bp = Blueprint("kitchen", __name__, url_prefix="/api/kitchen")

KITCHEN_ACCESS = (UserRole.KITCHEN, UserRole.ADMIN)


def _order_error(exc):
    return error_response(exc.code, exc.message, exc.status)


def _read_collection_token():
    """Return (token, None) or (None, error_response)."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return None, error_response("INVALID_JSON", "Request body must be a JSON object.", 400)

    token = payload.get("token")
    if not isinstance(token, str) or not token.strip():
        return None, error_response("MISSING_TOKEN", "A 'token' value is required.", 400)

    return token.strip(), None


@kitchen_bp.route("/orders", methods=["GET"])
@login_required
@roles_required(*KITCHEN_ACCESS)
def kitchen_queue():
    try:
        limit = parse_queue_limit(request.args.get("limit"))
        queue = get_kitchen_queue(
            request.args.get("status"),
            limit,
            canteen_id=request.args.get("canteen_id"),
        )
    except OrderError as exc:
        return _order_error(exc)

    return success_response("Kitchen queue retrieved", {
        "queue": {
            status: [serialize_order(order) for order in orders]
            for status, orders in queue.items()
        },
        "canteens": get_public_canteens(),
        "limit": limit,
    })


@kitchen_bp.route("/orders/<int:order_id>/status", methods=["PATCH"])
@login_required
@roles_required(*KITCHEN_ACCESS)
def update_order_status(order_id):
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)

    status = payload.get("status")
    if not isinstance(status, str) or not status.strip():
        return error_response("INVALID_STATUS", "A 'status' value is required.", 400)

    try:
        order = change_order_status(order_id, status.strip().lower(), current_user.id)
    except OrderError as exc:
        return _order_error(exc)

    publish_order_event(order, "order_status_updated", notify_kitchen=True, notify_student=True)
    return success_response("Order status updated", serialize_order(order))


@kitchen_bp.route("/collection/verify", methods=["POST"])
@login_required
@roles_required(*KITCHEN_ACCESS)
@limiter.limit("30 per minute")
def verify_collection_code():
    """Show the order behind a scanned code. Does not change anything."""
    token, error = _read_collection_token()
    if error is not None:
        return error

    try:
        order = preview_collection(token)
    except OrderError as exc:
        return _order_error(exc)

    data = serialize_order(order)
    data["verified_at"] = utcnow().isoformat()
    return success_response("Collection code is valid", data)


@kitchen_bp.route("/collection/confirm", methods=["POST"])
@login_required
@roles_required(*KITCHEN_ACCESS)
@limiter.limit("30 per minute")
def confirm_collection_code():
    """Staff confirm the handover. The order becomes collected and the code can't be used again."""
    token, error = _read_collection_token()
    if error is not None:
        return error

    try:
        order = confirm_collection(token, current_user.id)
    except OrderError as exc:
        return _order_error(exc)

    publish_order_event(order, "order_collected", notify_kitchen=True, notify_student=True)
    data = serialize_order(order)
    data["verified_at"] = utcnow().isoformat()
    return success_response("Order collected", data)


@kitchen_bp.get("/orders/pending-confirmation")
@login_required
@roles_required(*KITCHEN_ACCESS)
def pending_payment_confirmations():
    canteen_id = (request.args.get("canteen_id") or "").strip()
    query = Order.query.filter(
        Order.order_status == OrderStatus.PENDING_PAYMENT,
        Order.payment_status.in_([PaymentStatus.AWAITING_CONFIRMATION, PaymentStatus.PENDING]),
    )
    if canteen_id in VALID_CANTEEN_IDS:
        query = query.filter(Order.canteen_id == canteen_id)
    rows = query.order_by(Order.created_at.asc(), Order.id.asc()).all()
    awaiting = [o for o in rows if o.payment_status == PaymentStatus.AWAITING_CONFIRMATION]
    pending_active = [
        o for o in rows
        if o.payment_status == PaymentStatus.PENDING and not payment_window_closed(o)
    ]
    orders = awaiting + pending_active
    serialized = []
    for order in orders:
        stu = db.session.get(User, order.student_id)
        serialized.append({
            **serialize_order(order),
            "student_id": order.student_id,
            "student_email": stu.email if stu else None,
            "student_mobile": stu.mobile_number if stu else None,
            "student_is_blocked": bool(getattr(stu, "is_blocked", False)) if stu else False,
            "student_payment_rejection_count": int(getattr(stu, "payment_rejection_count", 0) or 0) if stu else 0,
        })
    return success_response("Pending payment confirmations", {
        "orders": serialized,
    })


@kitchen_bp.post("/orders/<int:order_id>/confirm-payment")
@login_required
@roles_required(*KITCHEN_ACCESS)
def confirm_payment(order_id):
    payload = request.get_json(silent=True)
    if payload is not None and not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)
    try:
        order = confirm_upi_payment(
            order_id,
            current_user.id,
            payload.get("notes", "") if payload else "",
        )
    except OrderError as exc:
        return _order_error(exc)
    if getattr(order, "_newly_paid", True):
        publish_order_event(order, "payment_confirmed", notify_kitchen=True, notify_student=True)
    return success_response("Payment confirmed", {"order": serialize_order(order)})


@kitchen_bp.post("/orders/<int:order_id>/reject-payment")
@login_required
@roles_required(*KITCHEN_ACCESS)
def reject_payment(order_id):
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)
    try:
        order = reject_upi_payment(
            order_id,
            current_user.id,
            payload.get("reason", ""),
        )
    except OrderError as exc:
        return _order_error(exc)
    publish_order_event(order, "payment_rejected", notify_kitchen=False, notify_student=True)
    data = serialize_order(order)
    meta = getattr(order, "_rejection_meta", None) or {}
    data["payment_rejection_count"] = meta.get("payment_rejection_count", 0)
    data["auto_blocked"] = bool(meta.get("auto_blocked", False))
    msg = (
        "Payment rejected. Student was automatically blocked after exceeding 4 rejected payments."
        if data["auto_blocked"]
        else "Payment rejected"
    )
    return success_response(msg, data)


@kitchen_bp.post("/orders/<int:order_id>/cancel")
@login_required
@roles_required(*KITCHEN_ACCESS)
def cancel_preparing_order_route(order_id):
    payload = request.get_json(silent=True)
    if payload is None:
        payload = {}
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)

    reason = payload.get("reason", "Cancelled by kitchen")
    if not isinstance(reason, str) or not reason.strip() or len(reason.strip()) > 200:
        return error_response(
            "INVALID_REASON",
            "'reason' must be text of 1 to 200 characters.",
            400,
        )

    try:
        order, refund_required = cancel_preparing_order(order_id, current_user.id, reason.strip())
    except OrderError as exc:
        return _order_error(exc)

    publish_order_event(order, "order_cancelled", notify_kitchen=True, notify_student=True)
    data = serialize_order(order)
    data["refund_required"] = refund_required
    return success_response("Order cancelled", data)


@kitchen_bp.get("/students")
@login_required
@roles_required(*KITCHEN_ACCESS)
def list_students_for_kitchen():
    search = request.args.get("search", "")
    blocked_only = str(request.args.get("blocked", "")).strip().lower() in {"1", "true", "yes"}
    students = list_students(search=search, blocked_only=blocked_only)
    return success_response("Students retrieved", {"students": students})


@kitchen_bp.post("/users/<int:user_id>/block")
@login_required
@roles_required(*KITCHEN_ACCESS)
def kitchen_block_user(user_id):
    payload = request.get_json(silent=True)
    if payload is None:
        payload = {}
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)
    reason = payload.get("reason", "Blocked by kitchen staff")
    if not isinstance(reason, str):
        return error_response("INVALID_REASON", "Reason must be text.", 400)
    try:
        user = block_user(user_id, actor_id=current_user.id, reason=reason)
    except OrderError as exc:
        return _order_error(exc)
    return success_response("User blocked", {"user": serialize_student_moderation(user)})
