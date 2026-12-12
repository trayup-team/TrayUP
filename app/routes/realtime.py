# Flask API/page route handlers for realtime.
"""Authenticated real-time WebSocket endpoints and missed-event reconciliation APIs."""

import json

from flask import Blueprint, current_app, request
from flask_login import current_user, login_required

from app.extensions import sock
from app.models.user import UserRole
from app.responses import error_response, success_response
from app.security.permissions import roles_required
from app.services.realtime_service import (
    fetch_kitchen_events,
    fetch_student_events,
    register_kitchen_socket,
    register_student_socket,
    unregister_kitchen_socket,
    unregister_student_socket,
)

realtime_bp = Blueprint("realtime", __name__, url_prefix="/api/realtime")
ws_bp = Blueprint("realtime_ws", __name__)


@realtime_bp.get("/kitchen/events")
@login_required
@roles_required(UserRole.KITCHEN, UserRole.ADMIN)
def kitchen_events():
    raw_since = request.args.get("since_id", "0")
    try:
        since_id = int(raw_since)
    except ValueError:
        since_id = 0
    events = fetch_kitchen_events(since_id=since_id)
    last_id = events[-1]["id"] if events else since_id
    return success_response("Kitchen events retrieved", {"events": events, "last_id": last_id})


@realtime_bp.get("/orders/events")
@login_required
@roles_required(UserRole.STUDENT)
def student_order_events():
    raw_since = request.args.get("since_id", "0")
    try:
        since_id = int(raw_since)
    except ValueError:
        since_id = 0
    events = fetch_student_events(current_user.id, since_id=since_id)
    last_id = events[-1]["id"] if events else since_id
    return success_response("Order events retrieved", {"events": events, "last_id": last_id})


@realtime_bp.before_app_request
def _enforce_ws_auth_and_upgrade():
    if request.path == "/ws/kitchen":
        if not current_user.is_authenticated:
            return error_response("AUTH_REQUIRED", "Please log in first.", 401)
        if current_user.role not in (UserRole.KITCHEN, UserRole.ADMIN):
            return error_response("FORBIDDEN", "Kitchen or Administrator access is required.", 403)
        if request.headers.get("Upgrade", "").lower() != "websocket":
            return error_response("UPGRADE_REQUIRED", "WebSocket upgrade required.", 426)
    elif request.path == "/ws/orders":
        if not current_user.is_authenticated:
            return error_response("AUTH_REQUIRED", "Please log in first.", 401)
        if current_user.role != UserRole.STUDENT:
            return error_response("FORBIDDEN", "Student access is required.", 403)
        if request.headers.get("Upgrade", "").lower() != "websocket":
            return error_response("UPGRADE_REQUIRED", "WebSocket upgrade required.", 426)
    return None


@sock.route("/ws/kitchen", bp=ws_bp)
def ws_kitchen(ws):
    if not current_user.is_authenticated:
        ws.close(reason=4401, message="Authentication required")
        return
    if current_user.role not in (UserRole.KITCHEN, UserRole.ADMIN):
        ws.close(reason=4403, message="Kitchen or Admin role required")
        return

    register_kitchen_socket(ws)
    try:
        ws.send(json.dumps({"type": "connected", "role": current_user.role.value}))
        while True:
            msg = ws.receive(timeout=35)
            if msg is None:
                ws.send(json.dumps({"type": "ping"}))
                continue
            if isinstance(msg, str) and msg.strip().lower() in ("ping", '{"type":"ping"}'):
                ws.send(json.dumps({"type": "pong"}))
    except Exception as exc:
        current_app.logger.debug("WebSocket connection closed: %s", exc)
    finally:
        unregister_kitchen_socket(ws)


@sock.route("/ws/orders", bp=ws_bp)
def ws_orders(ws):
    if not current_user.is_authenticated:
        ws.close(reason=4401, message="Authentication required")
        return
    if current_user.role != UserRole.STUDENT:
        ws.close(reason=4403, message="Student role required")
        return

    uid = current_user.id
    register_student_socket(uid, ws)
    try:
        ws.send(json.dumps({"type": "connected", "role": "STUDENT"}))
        while True:
            msg = ws.receive(timeout=35)
            if msg is None:
                ws.send(json.dumps({"type": "ping"}))
                continue
            if isinstance(msg, str) and msg.strip().lower() in ("ping", '{"type":"ping"}'):
                ws.send(json.dumps({"type": "pong"}))
    except Exception as exc:
        current_app.logger.debug("WebSocket connection closed: %s", exc)
    finally:
        unregister_student_socket(uid, ws)
