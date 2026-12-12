# Flask API/page route handlers for public.
from flask import Blueprint, jsonify, request, session
from flask_login import current_user
from flask_wtf.csrf import generate_csrf
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.extensions import db, limiter
from app.responses import error_response, success_response
from app.services.canteen_service import get_geofence_settings, get_status
from app.services.geofence_service import (
    MSG_OUTSIDE,
    MSG_POOR_ACCURACY,
    MSG_STALE_LOCATION,
    clear_verified_session,
    get_public_geofence_status,
    issue_location_token,
    record_geofence_audit,
    store_verified_session,
    verify_coordinates,
)
from app.services.pickup_service import pickup_status
from app.services.pickup_slot_service import list_pickup_slots
from app.services.menu_service import (
    POPULARITY_PERIODS,
    get_public_menu_catalog,
    get_public_menu_item_payload,
    popular_menu_items,
)

public_bp = Blueprint("public", __name__, url_prefix="/api")


@public_bp.get("/health")
def health():
    try:
        db.session.execute(text("SELECT 1"))
    except SQLAlchemyError:
        db.session.rollback()
        return jsonify(status="error", database="unavailable"), 503
    return jsonify(status="ok", database="ok"), 200


@public_bp.get("/csrf-token")
def csrf_token():
    response = jsonify(csrf_token=generate_csrf())
    response.headers["Cache-Control"] = "no-store"
    return response, 200


@public_bp.get("/menu")
def menu():
    canteen_id = request.args.get("canteen_id")
    return jsonify(get_public_menu_catalog(canteen_id=canteen_id)), 200


@public_bp.get("/menu/popular")
def popular_menu():
    period = request.args.get("period", "day")
    if period not in POPULARITY_PERIODS:
        return error_response("INVALID_PERIOD", "period must be day, week or month.", 400)
    return jsonify(period=period, items=popular_menu_items(period)), 200


@public_bp.get("/menu/<int:item_id>")
def menu_item(item_id):
    item = get_public_menu_item_payload(item_id)
    if item is None:
        return error_response("MENU_ITEM_NOT_FOUND", "Menu item not found.", 404)
    return jsonify(item=item), 200


@public_bp.get("/canteen/status")
def canteen_status():
    return jsonify(get_status()), 200


@public_bp.get("/canteen/geofence")
def canteen_geofence():
    """Return privacy-hardened geofence status (no coordinates exposed to students)."""
    response = jsonify(get_public_geofence_status())
    response.headers["Cache-Control"] = "no-store"
    return response, 200


@public_bp.post("/canteen/geofence/verify")
@limiter.limit("30 per minute")
def verify_canteen_geofence():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)

    cfg = get_geofence_settings()
    public_status = get_public_geofence_status()
    if not public_status["enabled"]:
        return success_response("Location verification is currently not required.", {
            "allowed": True,
            "uncertain": False,
            "enabled": False,
            "override_active": public_status["override_active"],
            "name": cfg["name"],
            "radius_m": cfg["radius_m"],
            "version": cfg["version"],
        })

    try:
        result = verify_coordinates(
            payload.get("lat"),
            payload.get("lng"),
            cfg=cfg,
            accuracy_m=payload.get("accuracy_m", payload.get("accuracy")),
            reading_timestamp_ms=payload.get("timestamp", payload.get("timestamp_ms")),
        )
    except ValueError as exc:
        clear_verified_session(session)
        return error_response("INVALID_LOCATION", str(exc), 400)

    if result.get("uncertain"):
        clear_verified_session(session)
        code = result.get("code") or "POOR_ACCURACY"
        msg = MSG_STALE_LOCATION if code == "STALE_LOCATION" else MSG_POOR_ACCURACY
        return (
            jsonify({
                "success": False,
                "message": msg,
                "error": {"code": code},
                "data": result,
            }),
            422,
        )

    if not result["allowed"]:
        clear_verified_session(session)
        if result["distance_m"] > 5000:
            try:
                record_geofence_audit(
                    admin_id=None,
                    action="suspicious_distant_attempt",
                    status="blocked",
                    metadata={
                        "distance_m": result["distance_m"],
                        "accuracy_m": result.get("accuracy_m"),
                        "user_id": current_user.id if current_user.is_authenticated else None,
                        "ip": request.remote_addr,
                    },
                    commit=True,
                )
            except Exception:
                db.session.rollback()
        return (
            jsonify({
                "success": False,
                "message": MSG_OUTSIDE,
                "error": {"code": "OUTSIDE_GEOFENCE"},
                "data": result,
            }),
            403,
        )

    subject_id = current_user.id if current_user.is_authenticated else session.get("sid")
    token = issue_location_token(subject_id, cfg, result["distance_m"])
    store_verified_session(session, cfg, result["lat"], result["lng"], result["distance_m"])
    response_data = {**result, "location_token": token}
    return success_response("Location verified inside the authorized SOET Building area.", response_data)


@public_bp.get("/canteen/pickup-slots")
def canteen_pickup_slots():
    return jsonify(list_pickup_slots()), 200


@public_bp.get("/pickup/status")
def pickup_order_status():
    return success_response("Pickup status retrieved", pickup_status())
