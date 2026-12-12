# Flask API/page route handlers for admin geofence.
"""Admin-only geofence configuration, emergency override, and immutable audit log endpoints."""

from flask import Blueprint, jsonify, request
from flask_login import current_user, login_required

from app.models.user import UserRole
from app.responses import error_response, success_response
from app.security.permissions import roles_required
from app.services.errors import ServiceValidationError
from app.services.geofence_service import (
    get_admin_geofence_payload,
    list_geofence_audit_logs,
    set_admin_geofence_override,
    update_admin_geofence,
)

admin_geofence_bp = Blueprint("admin_geofence", __name__, url_prefix="/api/admin/geofence")


@admin_geofence_bp.get("")
@login_required
@roles_required(UserRole.ADMIN)
def geofence_show():
    payload = get_admin_geofence_payload()
    return success_response("Geofence settings retrieved", payload)


@admin_geofence_bp.patch("")
@login_required
@roles_required(UserRole.ADMIN)
def geofence_update():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)
    try:
        payload = update_admin_geofence(data, admin_id=current_user.id, ip_address=request.remote_addr)
    except ServiceValidationError as exc:
        resp, status = error_response("VALIDATION_FAILED", str(exc), 400)
        body = resp.get_json()
        body["details"] = exc.errors
        return jsonify(body), status
    return success_response("Geofence settings updated", payload)


@admin_geofence_bp.post("/override")
@login_required
@roles_required(UserRole.ADMIN)
def geofence_override():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)
    try:
        payload = set_admin_geofence_override(data, admin_id=current_user.id, ip_address=request.remote_addr)
    except ServiceValidationError as exc:
        resp, status = error_response("VALIDATION_FAILED", str(exc), 400)
        body = resp.get_json()
        body["details"] = exc.errors
        return jsonify(body), status
    return success_response("Geofence emergency override updated", payload)


@admin_geofence_bp.get("/audit")
@login_required
@roles_required(UserRole.ADMIN)
def geofence_audit():
    raw_limit = request.args.get("limit", "50")
    try:
        limit = int(raw_limit)
    except ValueError:
        limit = 50
    logs = list_geofence_audit_logs(limit=limit)
    return success_response("Geofence audit log retrieved", {"logs": logs})
