# Flask API/page route handlers for games.
from urllib.parse import urlsplit

from flask import Blueprint, current_app, request
from flask_login import current_user

from app.extensions import limiter
from app.models.user import UserRole
from app.responses import error_response, success_response
from app.security.rate_limit import user_rate_key
from app.services.errors import GameError
from app.services.game_service import (
    acknowledge_max_warning,
    get_wallet_history,
    get_wallet_status,
    start_session,
    submit_session,
)
from app.services.session_service import validate_session_for


games_bp = Blueprint("games", __name__, url_prefix="/api/games")


def _error(exc):
    return error_response(exc.code, exc.message, exc.status)


def _require_student():
    if not current_user.is_authenticated:
        return error_response("AUTH_REQUIRED", "Please log in first.", 401)
    if current_user.role != UserRole.STUDENT:
        return error_response("FORBIDDEN", "Only student accounts can earn game tokens.", 403)
    if validate_session_for(current_user) is None:
        return error_response("AUTH_REQUIRED", "Your session has expired. Please log in again.", 401)
    return None


def _origin_allowed():
    origin = request.headers.get("Origin", "").strip()
    configured = (current_app.config.get("GAME_FRONTEND_ORIGIN") or "").strip()
    if configured:
        expected = urlsplit(configured)
    elif current_app.config.get("TESTING") or current_app.debug:
        expected = urlsplit(request.host_url)
    else:
        return False
    actual = urlsplit(origin)
    if not origin or actual.scheme not in {"http", "https"} or not actual.netloc:
        return False
    return (
        actual.scheme.lower() == expected.scheme.lower()
        and actual.netloc.lower() == expected.netloc.lower()
        and actual.path in {"", "/"}
        and not actual.query
        and not actual.fragment
    )


def _post_guards():
    auth_error = _require_student()
    if auth_error is not None:
        return auth_error
    if not _origin_allowed():
        return error_response("ORIGIN_FORBIDDEN", "This game action must come from the TrayUP website.", 403)
    return None


@games_bp.get("/wallet")
@limiter.limit("60 per hour", key_func=user_rate_key)
def wallet_status():
    auth_error = _require_student()
    if auth_error is not None:
        return auth_error
    try:
        return success_response("Token wallet retrieved", get_wallet_status(current_user.id))
    except GameError as exc:
        return _error(exc)


@games_bp.get("/history")
@limiter.limit("60 per hour", key_func=user_rate_key)
def wallet_history():
    auth_error = _require_student()
    if auth_error is not None:
        return auth_error
    limit = request.args.get("limit", default=30, type=int)
    try:
        return success_response("Token wallet history retrieved", get_wallet_history(current_user.id, limit=limit))
    except GameError as exc:
        return _error(exc)


@games_bp.post("/sessions")
@limiter.limit("30 per hour", key_func=user_rate_key)
def create_game_session():
    guard = _post_guards()
    if guard is not None:
        return guard
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)
    try:
        return success_response("Reward game session created", start_session(current_user.id, payload.get("game_type")), 201)
    except GameError as exc:
        return _error(exc)


@games_bp.post("/sessions/<session_id>/submit")
@limiter.limit("45 per hour", key_func=user_rate_key)
def submit_game_session(session_id):
    guard = _post_guards()
    if guard is not None:
        return guard
    payload = request.get_json(silent=True)
    try:
        result = submit_session(current_user.id, session_id, payload)
        return success_response("Game result verified", result)
    except GameError as exc:
        return _error(exc)


@games_bp.post("/wallet/ack-max-warning")
@limiter.limit("10 per minute", key_func=user_rate_key)
def ack_max_warning():
    guard = _post_guards()
    if guard is not None:
        return guard
    try:
        return success_response("Wallet notification acknowledged", acknowledge_max_warning(current_user.id))
    except GameError as exc:
        return _error(exc)
