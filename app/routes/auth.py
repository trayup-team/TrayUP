import hashlib
<<<<<<< HEAD
from datetime import datetime, timedelta

from flask import Blueprint, current_app, jsonify, request, session
=======
import secrets
from datetime import datetime, timedelta
from urllib.parse import urlencode

from flask import Blueprint, current_app, jsonify, redirect, request, session, url_for
>>>>>>> 2113144 (Upgraded code)
from flask_limiter.util import get_remote_address
from flask_login import current_user, login_required, login_user, logout_user
from flask_wtf.csrf import generate_csrf
from sqlalchemy.exc import IntegrityError
from werkzeug.security import check_password_hash, generate_password_hash

from app.extensions import db, limiter
from app.models.user import User, UserRole
from app.security import totp
from app.security.account_rules import (
    is_valid_email,
    is_valid_name,
    normalize_email,
    normalize_mobile_number,
    password_problem,
)
from app.services import mfa_service
from app.services.mfa_service import MfaError
from app.services.session_service import (
    mark_current_session_mfa_verified,
    revoke_current_session,
    start_session,
)
from app.services.time_utils import as_utc, utcnow
<<<<<<< HEAD
=======
from app.services.errors import OrderError
from app.services.google_auth_service import (
    authenticate_google_claims,
    build_google_authorize_url,
    exchange_google_code,
    google_oauth_configured,
    google_redirect_oauth_configured,
    verify_google_id_token,
)
from app.services.registration_otp_service import (
    resend_registration_otp,
    start_registration_otp,
    verify_registration_otp,
)
from app.services.user_block_service import is_phone_blocked
>>>>>>> 2113144 (Upgraded code)

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")

# Keep credential-check timing similar for unknown identifiers.
_DUMMY_HASH = generate_password_hash("not-a-real-password")

# Holds the user id between a correct password and a correct authenticator code. The
# password step does not log the user in, so nothing privileged is reachable yet.
_PENDING_MFA_KEY = "mfa_pending"


def _login_account_key():
    """Rate-limit login attempts per normalized email or mobile without storing it in the key."""
    payload = request.get_json(silent=True)
    if isinstance(payload, dict):
        mobile = payload.get("mobile")
        if isinstance(mobile, str) and mobile.strip():
            normalized_mobile = normalize_mobile_number(mobile) or mobile.strip()
            digest = hashlib.sha256(normalized_mobile.encode("utf-8")).hexdigest()[:40]
            return f"login-account:{digest}"
        email = payload.get("email")
        if isinstance(email, str) and email.strip():
            normalized = normalize_email(email)
            digest = hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:40]
            return f"login-account:{digest}"
    return f"login-ip:{get_remote_address()}"


def success_response(message, data=None, status=200):
    return jsonify({"success": True, "message": message, "data": data or {}}), status


def error_response(code, message, status):
    return (
        jsonify({"success": False, "message": message, "error": {"code": code}}),
        status,
    )


def invalid_credentials_response():
    return error_response("INVALID_CREDENTIALS", "Invalid credentials.", 401)


def serialize_user(user):
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "mobile_number": user.mobile_number,
        "role": user.role,
<<<<<<< HEAD
=======
        "email_verified": bool(getattr(user, "email_verified", False)),
        "auth_provider": getattr(user, "auth_provider", "email") or "email",
>>>>>>> 2113144 (Upgraded code)
    }


def _current_db_user():
    return db.session.get(User, current_user.id)


def _pending_mfa_user():
    """Return the user who passed the password step and is still within the code window."""
    pending = session.get(_PENDING_MFA_KEY)
    if not isinstance(pending, dict):
        return None
    try:
        user_id = int(pending["uid"])
        since = as_utc(datetime.fromisoformat(pending["since"]))
    except (KeyError, TypeError, ValueError):
        session.pop(_PENDING_MFA_KEY, None)
        return None

    window = timedelta(minutes=current_app.config["MFA_PENDING_MINUTES"])
    if utcnow() - since > window:
        session.pop(_PENDING_MFA_KEY, None)
        return None

    user = db.session.get(User, user_id)
    if user is None or not user.is_active or not user.mfa_enabled:
        session.pop(_PENDING_MFA_KEY, None)
        return None
    return user


def _finish_login(user, mfa_verified):
    """Create the real session for a user who has completed every required step."""
    session.clear()
    login_user(user)
    start_session(user, mfa_verified=mfa_verified)


@auth_bp.route("/login", methods=["POST"])
@limiter.limit("5 per minute", key_func=_login_account_key)
def login():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)

    mobile_number = payload.get("mobile")
    email = payload.get("email")
    password = payload.get("password")

    if not isinstance(password, str) or not password:
        return error_response("MISSING_FIELDS", "A password is required.", 400)

    if mobile_number is not None:
        mobile_number = normalize_mobile_number(mobile_number)
        if not mobile_number:
            return error_response("INVALID_MOBILE", "Enter a valid mobile number.", 400)
        user = User.query.filter_by(mobile_number=mobile_number).first()
        if user is not None and user.role != UserRole.STUDENT:
            user = None
    else:
        if not isinstance(email, str) or not email.strip():
            return error_response("MISSING_FIELDS", "An email or mobile number is required.", 400)
<<<<<<< HEAD
        user = User.query.filter_by(email=email.strip().lower()).first()
        if user is not None and user.role == UserRole.STUDENT:
            user = None
=======
        user = User.query.filter_by(email=normalize_email(email)).first()
>>>>>>> 2113144 (Upgraded code)

    if user is None:
        check_password_hash(_DUMMY_HASH, password)
        return invalid_credentials_response()

<<<<<<< HEAD
    if not user.check_password(password) or not user.is_active:
=======
    if not user.check_password(password):
        return invalid_credentials_response()

    if getattr(user, "is_blocked", False) or (user.mobile_number and is_phone_blocked(user.mobile_number)):
        return error_response(
            "USER_BLOCKED",
            "Your account has been blocked. Only an administrator can unban your account.",
            403,
        )

    if not user.is_active:
>>>>>>> 2113144 (Upgraded code)
        return invalid_credentials_response()

    if user.mfa_enabled:
        # Password is right, but nothing is logged in until the authenticator code is too.
        session.clear()
        session[_PENDING_MFA_KEY] = {"uid": user.id, "since": utcnow().isoformat()}
        return success_response(
            "Enter the code from your authenticator app.",
            {"mfa_required": True, "csrf_token": generate_csrf()},
        )

    # Administrators without a second factor get a session that cannot use admin features
    # until they enroll one. The login response tells the page to show enrollment.
    _finish_login(user, mfa_verified=not user.mfa_required)

    data = serialize_user(user)
    data["csrf_token"] = generate_csrf()
    if user.mfa_required:
        data["mfa_setup_required"] = True
        return success_response("Set up two-factor authentication to continue.", data)
    return success_response("Logged in successfully", data)


@auth_bp.route("/mfa/verify", methods=["POST"])
@limiter.limit("10 per minute")
def mfa_verify():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)

    user = _pending_mfa_user()
    if user is None:
        return error_response("MFA_SESSION_EXPIRED", "Sign in again to continue.", 401)

    code = payload.get("code")
    if not isinstance(code, str):
        return error_response("MISSING_FIELDS", "Enter the 6-digit code.", 400)

    try:
        accepted = mfa_service.verify_login_code(user, code.strip().replace(" ", ""))
    except MfaError as exc:
        return error_response(exc.code, exc.message, exc.status)

    if not accepted:
        return error_response("INVALID_MFA_CODE", "That code is not correct. Try again.", 400)

    _finish_login(user, mfa_verified=True)
    data = serialize_user(user)
    data["csrf_token"] = generate_csrf()
    return success_response("Logged in successfully", data)


@auth_bp.route("/mfa/setup", methods=["POST"])
@login_required
def mfa_setup():
    try:
        secret = mfa_service.begin_enrollment(_current_db_user())
    except MfaError as exc:
        return error_response(exc.code, exc.message, exc.status)
    return success_response(
        "Add this key to your authenticator app, then confirm with a code.",
        {
            "secret": secret,
            "otpauth_uri": totp.provisioning_uri(secret, current_user.email),
        },
    )


@auth_bp.route("/mfa/confirm", methods=["POST"])
@login_required
def mfa_confirm():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)

    code = payload.get("code")
    if not isinstance(code, str):
        return error_response("MISSING_FIELDS", "Enter the 6-digit code.", 400)

    try:
        mfa_service.confirm_enrollment(_current_db_user(), code.strip().replace(" ", ""))
    except MfaError as exc:
        return error_response(exc.code, exc.message, exc.status)

    mark_current_session_mfa_verified()
    return success_response(
        "Two-factor authentication is on.",
        {"mfa_enabled": True, "csrf_token": generate_csrf()},
    )


@auth_bp.route("/logout", methods=["POST"])
@login_required
def logout():
    revoke_current_session()
    logout_user()
    session.clear()
    return success_response("Logged out successfully", {"csrf_token": generate_csrf()})


@auth_bp.route("/me", methods=["GET"])
@login_required
def me():
    return success_response("Current user", serialize_user(current_user))


def mobile_unavailable_response():
    return error_response(
        "MOBILE_UNAVAILABLE",
        "An account with this mobile number already exists.",
        409,
    )


@auth_bp.route("/register", methods=["POST"])
@limiter.limit(lambda: current_app.config.get("REGISTER_RATE_LIMIT", "20 per hour; 100 per day"))
def register():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)

    name = payload.get("name")
    mobile_number = payload.get("mobile")
    password = payload.get("password")
    raw_email = payload.get("email")

    # The browser cannot choose a privileged role.
<<<<<<< HEAD
    if not all(isinstance(value, str) for value in (name, mobile_number, password)):
        return error_response(
            "INVALID_REGISTRATION",
            "Name, mobile number and password are required.",
=======
    if not all(isinstance(value, str) for value in (name, password)):
        return error_response(
            "INVALID_REGISTRATION",
            "Name, email address and password are required.",
>>>>>>> 2113144 (Upgraded code)
            400,
        )

    name = name.strip()
<<<<<<< HEAD
    mobile_number = normalize_mobile_number(mobile_number)
=======
    if not is_valid_name(name):
        return error_response("INVALID_REGISTRATION", "Enter your name (up to 100 characters).", 400)

>>>>>>> 2113144 (Upgraded code)
    email = None
    if raw_email is not None:
        if not isinstance(raw_email, str):
            return error_response("INVALID_REGISTRATION", "Enter a valid email address.", 400)
        if raw_email.strip():
            email = normalize_email(raw_email)
            if not is_valid_email(email):
                return error_response("INVALID_REGISTRATION", "Enter a valid email address.", 400)

<<<<<<< HEAD
    if not is_valid_name(name):
        return error_response("INVALID_REGISTRATION", "Enter your name (up to 100 characters).", 400)
    if not mobile_number:
        return error_response("INVALID_REGISTRATION", "Enter a valid mobile number.", 400)
=======
    normalized_mobile = None
    if mobile_number is not None:
        if not isinstance(mobile_number, str):
            return error_response("INVALID_REGISTRATION", "Enter a valid mobile number.", 400)
        if mobile_number.strip():
            normalized_mobile = normalize_mobile_number(mobile_number)
            if not normalized_mobile:
                return error_response("INVALID_REGISTRATION", "Enter a valid mobile number.", 400)

    if not email and not normalized_mobile:
        return error_response(
            "INVALID_REGISTRATION",
            "Name, email address and password are required.",
            400,
        )
>>>>>>> 2113144 (Upgraded code)

    problem = password_problem(password)
    if problem:
        return error_response("INVALID_REGISTRATION", problem, 400)

<<<<<<< HEAD
    if User.query.filter_by(mobile_number=mobile_number).first() is not None:
=======
    if normalized_mobile and is_phone_blocked(normalized_mobile):
        return error_response(
            "PHONE_BLOCKED",
            "This mobile number has been blocked and cannot be used. Contact an administrator.",
            403,
        )
    if normalized_mobile and User.query.filter_by(mobile_number=normalized_mobile).first() is not None:
>>>>>>> 2113144 (Upgraded code)
        return mobile_unavailable_response()
    if email and User.query.filter_by(email=email).first() is not None:
        return error_response("EMAIL_UNAVAILABLE", "An account with this email address already exists.", 409)

    user = User(
        name=name,
        email=email,
<<<<<<< HEAD
        mobile_number=mobile_number,
        role=UserRole.STUDENT,
        is_active=True,
=======
        mobile_number=normalized_mobile,
        role=UserRole.STUDENT,
        is_active=True,
        auth_provider="email",
>>>>>>> 2113144 (Upgraded code)
    )
    user.set_password(password)
    db.session.add(user)

    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
<<<<<<< HEAD
        if User.query.filter_by(mobile_number=mobile_number).first() is not None:
            return mobile_unavailable_response()
=======
        if normalized_mobile and User.query.filter_by(mobile_number=normalized_mobile).first() is not None:
            return mobile_unavailable_response()
        if email and User.query.filter_by(email=email).first() is not None:
            return error_response("EMAIL_UNAVAILABLE", "An account with this email address already exists.", 409)
>>>>>>> 2113144 (Upgraded code)
        raise

    _finish_login(user, mfa_verified=not user.mfa_required)
    data = serialize_user(user)
    data["csrf_token"] = generate_csrf()
    return success_response("Account created", data, status=201)
<<<<<<< HEAD
=======


@auth_bp.route("/register/start", methods=["POST"])
@limiter.limit(lambda: current_app.config.get("REGISTER_RATE_LIMIT", "10 per hour; 50 per day"))
def register_start():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)
    try:
        result = start_registration_otp(
            name=payload.get("name"),
            raw_email=payload.get("email"),
            password=payload.get("password"),
        )
    except OrderError as exc:
        return error_response(exc.code, exc.message, exc.status)
    return success_response("Verification OTP sent to your email address.", result, status=200)


@auth_bp.route("/register/resend", methods=["POST"])
@limiter.limit("10 per hour")
def register_resend():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)
    raw_email = payload.get("email") or payload.get("identifier")
    try:
        result = resend_registration_otp(raw_email)
    except OrderError as exc:
        return error_response(exc.code, exc.message, exc.status)
    return success_response("A new verification OTP has been sent to your email.", result, status=200)


@auth_bp.route("/register/verify", methods=["POST"])
@limiter.limit("15 per minute")
def register_verify():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)
    raw_email = payload.get("email") or payload.get("identifier")
    raw_otp = payload.get("otp")
    try:
        user = verify_registration_otp(raw_email, raw_otp)
    except OrderError as exc:
        return error_response(exc.code, exc.message, exc.status)

    _finish_login(user, mfa_verified=not user.mfa_required)
    data = serialize_user(user)
    data["email_verified"] = True
    data["csrf_token"] = generate_csrf()
    return success_response("Email verified and account created", data, status=201)


_GOOGLE_STATE_KEY = "google_oauth_state"
_GOOGLE_NEXT_KEY = "google_oauth_next"
_SAFE_NEXT_MAP = {
    "checkout.html": "/student/checkout.html",
    "cart.html": "/student/cart.html",
    "tracking.html": "/student/tracking.html",
    "profile.html": "/student/profile.html",
    "index.html": "/index.html",
}


def _resolve_google_redirect_uri():
    configured = (current_app.config.get("GOOGLE_REDIRECT_URI") or "").strip()
    if configured:
        return configured
    return url_for("auth.google_callback", _external=True)


def _frontend_redirect_target(path: str) -> str:
    origin = (current_app.config.get("GAME_FRONTEND_ORIGIN") or "").strip().rstrip("/")
    if origin and origin.startswith(("http://", "https://")) and not request.host_url.rstrip("/").endswith(origin.split("://", 1)[-1]):
        # When frontend is on a separate origin (e.g. Vercel or Cloudflare Pages), redirect back there.
        # When proxied through the same origin (Vercel /api/* rewrite), relative path keeps cookies first-party.
        if request.headers.get("X-Forwarded-Host") and request.headers.get("X-Forwarded-Host") in origin:
            return path
    return path


@auth_bp.route("/google/config", methods=["GET"])
def google_config():
    return success_response(
        "Google Sign-In configuration",
        {
            "enabled": google_oauth_configured(),
            "redirect_enabled": google_redirect_oauth_configured(),
        },
    )


@auth_bp.route("/google/start", methods=["GET"])
@limiter.limit("30 per hour")
def google_start():
    if not google_redirect_oauth_configured():
        params = urlencode({"auth_error": "Google Sign-In is not configured on the server yet."})
        return redirect(f"/student/login.html?{params}")

    state = secrets.token_urlsafe(32)
    session[_GOOGLE_STATE_KEY] = state
    next_param = (request.args.get("next") or "").strip()
    if next_param in _SAFE_NEXT_MAP:
        session[_GOOGLE_NEXT_KEY] = _SAFE_NEXT_MAP[next_param]
    else:
        session[_GOOGLE_NEXT_KEY] = "/index.html"

    auth_url = build_google_authorize_url(
        state=state,
        redirect_uri=_resolve_google_redirect_uri(),
    )
    return redirect(auth_url)


@auth_bp.route("/google/callback", methods=["GET"])
@limiter.limit("30 per hour")
def google_callback():
    if request.args.get("error"):
        params = urlencode({"auth_error": "Google sign-in was cancelled."})
        return redirect(f"/student/login.html?{params}")

    expected_state = session.pop(_GOOGLE_STATE_KEY, None)
    next_path = session.pop(_GOOGLE_NEXT_KEY, "/index.html")
    received_state = request.args.get("state") or ""
    if not expected_state or not secrets.compare_digest(str(expected_state), str(received_state)):
        params = urlencode({"auth_error": "Invalid or expired Google sign-in session. Please try again."})
        return redirect(f"/student/login.html?{params}")

    code = request.args.get("code") or ""
    try:
        claims = exchange_google_code(code=code, redirect_uri=_resolve_google_redirect_uri())
        user, _created = authenticate_google_claims(claims)
    except OrderError as exc:
        params = urlencode({"auth_error": exc.message})
        return redirect(f"/student/login.html?{params}")

    _finish_login(user, mfa_verified=True)
    return redirect(next_path if next_path in _SAFE_NEXT_MAP.values() else "/index.html")


@auth_bp.route("/google", methods=["POST"])
@limiter.limit("20 per hour")
def google_sign_in():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error_response("INVALID_JSON", "Request body must be a JSON object.", 400)

    raw_token = payload.get("id_token") or payload.get("credential")
    try:
        claims = verify_google_id_token(raw_token)
        user, created = authenticate_google_claims(claims)
    except OrderError as exc:
        return error_response(exc.code, exc.message, exc.status)

    _finish_login(user, mfa_verified=True)
    data = serialize_user(user)
    data["csrf_token"] = generate_csrf()
    return success_response(
        "Signed in with Google",
        data,
        status=201 if created else 200,
    )
>>>>>>> 2113144 (Upgraded code)
