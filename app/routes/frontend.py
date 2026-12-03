import html
import json
import os

from flask import Blueprint, Response, current_app, redirect, send_from_directory, url_for
from flask_login import current_user

from app.models.user import UserRole
from app.security.csp import build_frontend_policy, enforce_no_framing
from app.services.game_service import get_enabled_game_types, get_wallet_status
from app.services.session_service import validate_session_for

frontend_bp = Blueprint("frontend", __name__)

# The static HTML/CSS/JS lives in the repository's frontend/ folder, one level above app/.
FRONTEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "frontend"))


def html_escape_json(value):
    return html.escape(json.dumps(value, separators=(",", ":")) if value is not None else "", quote=True)


@frontend_bp.route("/", methods=["GET"])
def index():
    return redirect(url_for("frontend.serve_frontend", filename="index.html"))


@frontend_bp.route("/frontend/", methods=["GET"])
def frontend_index():
    return redirect(url_for("frontend.serve_frontend", filename="index.html"))


@frontend_bp.route("/frontend/student/games.html", methods=["GET"])
def games_page():
    """Serve the games page with server-rendered mode eligibility.

    Free Play does not call any JSON API: guests, closed-hour students, and capped
    students receive a page already marked as local-only. Eligible students get the
    Reward Mode bridge, which then reads the wallet from the authenticated API.
    """
    game_mode = "free"
    mode_reason = "Sign in and play during canteen hours to earn TrayUP tokens."
    wallet_data = None
    enabled_games = get_enabled_game_types()
    if current_user.is_authenticated and current_user.role == UserRole.STUDENT:
        if validate_session_for(current_user) is not None:
            status = get_wallet_status(current_user.id)
            wallet_data = status
            enabled_games = status.get("enabled_games", enabled_games)
            if not status["is_open"]:
                mode_reason = "Canteen is closed. Free Play is available; no tokens are awarded."
            elif status["balance"] >= status["max_cap"]:
                mode_reason = "Your token wallet is full. Spend tokens at checkout to unlock Reward Mode."
            elif status["daily_remaining"] <= 0:
                mode_reason = "You have reached today's 50-token limit. Come back tomorrow for rewards."
            elif not enabled_games:
                mode_reason = "Reward games are temporarily paused by the canteen team."
            else:
                game_mode = "reward"
                mode_reason = "Reward Mode is active. Your game result is verified by TrayUP."

    page_path = os.path.join(FRONTEND_DIR, "student", "games.html")
    with open(page_path, encoding="utf-8") as handle:
        html_doc = handle.read()
    html_doc = html_doc.replace(
        'data-game-mode="__GAME_MODE__" data-game-wallet="__GAME_WALLET__"',
        (
            f'data-game-mode="{game_mode}" '
            f'data-game-wallet="{html_escape_json(wallet_data)}" '
            f'data-enabled-games="{html_escape_json(enabled_games)}"'
        ),
    )
    html_doc = html_doc.replace(
        "__GAME_MODE_REASON__",
        mode_reason.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;"),
    )
    response = Response(html_doc, mimetype="text/html")
    policy = build_frontend_policy(
        current_app.config["MENU_IMAGE_ALLOWED_HOSTS"],
        upgrade_insecure=current_app.config.get("CSP_UPGRADE_INSECURE", False),
    )
    response.headers["Content-Security-Policy"] = policy
    response = enforce_no_framing(response)
    response.headers["Cache-Control"] = "no-store"
    return response


@frontend_bp.route("/frontend/<path:filename>", methods=["GET"])
def serve_frontend(filename):
    # send_from_directory rejects paths that escape FRONTEND_DIR (for example ../app/config.py).
    return send_from_directory(FRONTEND_DIR, filename)
