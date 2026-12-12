# Flask API/page route handlers for frontend.
import html
import json
import os

from flask import Blueprint, Response, current_app, redirect, request, send_from_directory, url_for
from flask_login import current_user
from sqlalchemy.exc import SQLAlchemyError

from app.extensions import db
from app.models.game_token import ALL_GAME_TYPES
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


@frontend_bp.route("/index.html", methods=["GET"])
def index_html():
    # Google sign-in and other flows send students to /index.html; serve the home page there.
    target = url_for("frontend.serve_frontend", filename="index.html")
    query = request.query_string.decode("utf-8", errors="ignore")
    if query:
        return redirect(f"{target}?{query}")
    return redirect(target)


@frontend_bp.route("/home", methods=["GET"])
@frontend_bp.route("/menu", methods=["GET"])
def clean_home():
    return redirect(url_for("frontend.serve_frontend", filename="index.html"))


@frontend_bp.route("/frontend/", methods=["GET"])
def frontend_index():
    return redirect(url_for("frontend.serve_frontend", filename="index.html"))


@frontend_bp.route("/games", methods=["GET"])
@frontend_bp.route("/games/", methods=["GET"])
def clean_games():
    return redirect(url_for("frontend.games_page"))


@frontend_bp.route("/games/order-memory", methods=["GET"])
def game_order_memory():
    return send_from_directory(FRONTEND_DIR, "student/games/order-memory.html")


@frontend_bp.route("/games/chrome-dino", methods=["GET"])
def game_chrome_dino():
    return send_from_directory(FRONTEND_DIR, "student/games/chrome-dino.html")


@frontend_bp.route("/games/flappy-bird", methods=["GET"])
def game_flappy_bird():
    return send_from_directory(FRONTEND_DIR, "student/games/flappy-bird.html")


@frontend_bp.route("/games/snake", methods=["GET"])
def game_snake():
    return send_from_directory(FRONTEND_DIR, "student/games/snake.html")


@frontend_bp.route("/games/hopy", methods=["GET"])
@frontend_bp.route("/games/hopy/", methods=["GET"])
def game_hopy():
    return send_from_directory(FRONTEND_DIR, "student/games/hopy.html")



@frontend_bp.route("/student/<path:filename>", methods=["GET"])
def serve_student_asset(filename):
    return send_from_directory(os.path.join(FRONTEND_DIR, "student"), filename)


@frontend_bp.route("/css/<path:filename>", methods=["GET"])
def serve_css_asset(filename):
    return send_from_directory(os.path.join(FRONTEND_DIR, "css"), filename)


@frontend_bp.route("/shared/<path:filename>", methods=["GET"])
def serve_shared_asset(filename):
    return send_from_directory(os.path.join(FRONTEND_DIR, "shared"), filename)


@frontend_bp.route("/assets/<path:filename>", methods=["GET"])
def serve_media_asset(filename):
    return send_from_directory(os.path.join(FRONTEND_DIR, "assets"), filename)


@frontend_bp.route("/vendor/<path:filename>", methods=["GET"])
def serve_vendor_asset(filename):
    return send_from_directory(os.path.join(FRONTEND_DIR, "vendor"), filename)


@frontend_bp.route("/orders", methods=["GET"])
def clean_orders():
    return redirect(url_for("frontend.serve_frontend", filename="student/tracking.html"))


@frontend_bp.route("/cart", methods=["GET"])
def clean_cart():
    return redirect(url_for("frontend.serve_frontend", filename="student/cart.html"))


@frontend_bp.route("/checkout", methods=["GET"])
def clean_checkout():
    return redirect(url_for("frontend.serve_frontend", filename="student/checkout.html"))


@frontend_bp.route("/login", methods=["GET"])
def clean_login():
    return redirect(url_for("frontend.serve_frontend", filename="student/login.html"))


@frontend_bp.route("/profile", methods=["GET"])
def clean_profile():
    return redirect(url_for("frontend.serve_frontend", filename="student/profile.html"))


@frontend_bp.route("/admin", methods=["GET"])
def clean_admin():
    return redirect(url_for("frontend.serve_frontend", filename="admin/dashboard.html"))


@frontend_bp.route("/admin/rewards", methods=["GET"])
def clean_admin_rewards():
    return redirect(url_for("frontend.serve_frontend", filename="admin/rewards.html"))


@frontend_bp.route("/admin/geofence", methods=["GET"])
def clean_admin_geofence():
    return redirect(url_for("frontend.serve_frontend", filename="admin/geofence.html"))


@frontend_bp.route("/kitchen", methods=["GET"])
def clean_kitchen():
    return redirect(url_for("frontend.serve_frontend", filename="kitchen/dashboard.html"))


@frontend_bp.route("/scanner", methods=["GET"])
def clean_scanner():
    return redirect(url_for("frontend.serve_frontend", filename="kitchen/scanner.html"))


@frontend_bp.route("/frontend/student/games.html", methods=["GET"])
def games_page():
    """Serve the games page with server-rendered mode eligibility and zero-500 DB fallback."""
    game_mode = "free"
    mode_reason = "Sign in and play during canteen hours to earn TrayUP tokens."
    wallet_data = None
    enabled_games = list(ALL_GAME_TYPES)
    try:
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
    except SQLAlchemyError:
        db.session.rollback()
        game_mode = "free"
        wallet_data = None
        enabled_games = list(ALL_GAME_TYPES)
        mode_reason = "Free Play Mode is active. Play locally anytime."

    page_path = os.path.join(FRONTEND_DIR, "student", "games.html")
    with open(page_path, encoding="utf-8") as handle:
        html_doc = handle.read()
    escaped_reason = (
        mode_reason.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")
    )
    html_doc = html_doc.replace(
        'data-game-mode="__GAME_MODE__" data-game-wallet="__GAME_WALLET__"',
        (
            f'data-game-mode="{game_mode}" '
            f'data-game-wallet="{html_escape_json(wallet_data)}" '
            f'data-enabled-games="{html_escape_json(enabled_games)}"'
        ),
    )
    html_doc = html_doc.replace("__GAME_MODE_REASON__", escaped_reason)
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
