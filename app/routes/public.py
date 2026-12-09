from flask import Blueprint, jsonify, request, session
from flask_wtf.csrf import generate_csrf
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.extensions import db, limiter
from app.responses import error_response, success_response
from app.services.canteen_service import get_geofence_settings, get_status
from app.services.geofence_service import (
    clear_verified_session,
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
    response = jsonify(get_geofence_settings())
    response.headers["Cache-Control"] = "no-store"
    return response, 200


@public_bp.post("/canteen/geofence/verify")
@limiter.limit("30 per minute")
def verify_canteen_geofence():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)

    cfg = get_geofence_settings()
    if not cfg["enabled"]:
        return success_response("Campus location check is currently disabled.", {
            "allowed": True,
            "enabled": False,
            "name": cfg["name"],
            "radius_m": cfg["radius_m"],
        })

    try:
        result = verify_coordinates(payload.get("lat"), payload.get("lng"), cfg=cfg)
    except ValueError as exc:
        clear_verified_session(session)
        return error_response("INVALID_LOCATION", str(exc), 400)

    if not result["allowed"]:
        clear_verified_session(session)
        dist = int(round(result["distance_m"]))
        return (
            jsonify({
                "success": False,
                "message": (
                    f"Access is restricted to {result['name']} (within {result['radius_m']}m). "
                    f"You appear to be about {dist}m away."
                ),
                "error": {"code": "OUTSIDE_GEOFENCE"},
                "data": result,
            }),
            403,
        )

    store_verified_session(session, cfg, result["lat"], result["lng"], result["distance_m"])
    return success_response("Location confirmed inside campus.", result)


@public_bp.get("/canteen/pickup-slots")
def canteen_pickup_slots():
    return jsonify(list_pickup_slots()), 200


@public_bp.get("/pickup/status")
def pickup_order_status():
    return success_response("Pickup status retrieved", pickup_status())
