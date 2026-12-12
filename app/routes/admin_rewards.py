# Flask API/page route handlers for admin rewards.
"""Admin-only endpoints for the TrayUP Games & Token Rewards Dashboard."""

from flask import Blueprint, jsonify, request
from flask_login import current_user, login_required

from app.models.user import UserRole
from app.responses import error_response, success_response
from app.security.permissions import roles_required
from app.services.admin_rewards_service import (
    adjust_student_wallet,
    get_rewards_overview,
    get_student_wallet_detail,
    search_student_wallets,
    update_game_availability,
)
from app.services.errors import GameError, ServiceValidationError

admin_rewards_bp = Blueprint("admin_rewards", __name__, url_prefix="/api/admin/rewards")


def _validation_error(details):
    response, status = error_response("VALIDATION_FAILED", "Validation failed.", 400)
    payload = response.get_json()
    payload["details"] = details
    return jsonify(payload), status


@admin_rewards_bp.get("/overview")
@login_required
@roles_required(UserRole.ADMIN)
def rewards_overview():
    return success_response("Rewards overview retrieved", get_rewards_overview())


@admin_rewards_bp.get("/wallets")
@login_required
@roles_required(UserRole.ADMIN)
def rewards_wallets():
    query_text = request.args.get("q", "")
    limit = request.args.get("limit", default=40, type=int)
    return success_response("Student wallets retrieved", {
        "wallets": search_student_wallets(query_text=query_text, limit=limit),
    })


@admin_rewards_bp.get("/wallets/<int:user_id>")
@login_required
@roles_required(UserRole.ADMIN)
def rewards_wallet_detail(user_id):
    try:
        return success_response("Student wallet detail retrieved", get_student_wallet_detail(user_id))
    except GameError as exc:
        return error_response(exc.code, exc.message, exc.status)


@admin_rewards_bp.post("/wallets/<int:user_id>/adjust")
@login_required
@roles_required(UserRole.ADMIN)
def rewards_wallet_adjust(user_id):
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)
    try:
        detail = adjust_student_wallet(user_id, current_user.id, payload)
        return success_response("Student token wallet adjusted", detail)
    except ServiceValidationError as exc:
        return _validation_error(exc.errors)
    except GameError as exc:
        return error_response(exc.code, exc.message, exc.status)


@admin_rewards_bp.patch("/games")
@login_required
@roles_required(UserRole.ADMIN)
def rewards_game_toggle():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)
    try:
        overview = update_game_availability(current_user.id, payload)
        return success_response("Game availability updated", overview)
    except ServiceValidationError as exc:
        return _validation_error(exc.errors)
