# Business logic service for google auth service.
"""Free Google OAuth 2.0 / OpenID Connect authentication for TrayUP students.

Verifies Google ID tokens strictly on the backend (signature, issuer, audience,
expiration, and email_verified). Links seamlessly to existing email-OTP student
accounts without creating duplicates, and never grants staff privileges.
"""

import hmac
import secrets
from urllib.parse import urlencode

from flask import current_app
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
import requests
from sqlalchemy.exc import IntegrityError

from app.extensions import db
from app.models.user import User, UserRole
from app.security.account_rules import normalize_email
from app.services.errors import OrderError
from app.services.user_block_service import is_phone_blocked

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_OAUTH_EXCHANGE_URL = "https://oauth2.googleapis.com/token"
_VALID_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}
def _unusable_oauth_hash() -> str:
    return f"!google-oauth-{secrets.token_hex(16)}"


def google_oauth_configured() -> bool:
    cfg = current_app.config
    return bool((cfg.get("GOOGLE_CLIENT_ID") or "").strip())


def google_redirect_oauth_configured() -> bool:
    cfg = current_app.config
    return bool(
        (cfg.get("GOOGLE_CLIENT_ID") or "").strip()
        and (cfg.get("GOOGLE_CLIENT_SECRET") or "").strip()
    )


def build_google_authorize_url(*, state: str, redirect_uri: str, nonce: str | None = None) -> str:
    client_id = (current_app.config.get("GOOGLE_CLIENT_ID") or "").strip()
    if not client_id:
        raise OrderError("GOOGLE_NOT_CONFIGURED", "Google Sign-In is not configured on the server.", 503)
    params = {
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "prompt": "select_account",
        "access_type": "online",
    }
    if nonce:
        params["nonce"] = nonce
    return f"{GOOGLE_AUTH_URL}?{urlencode(params)}"


def verify_google_id_token(raw_token: str, expected_nonce: str | None = None) -> dict:
    """Cryptographically verify a Google ID token and return validated claims."""
    if not isinstance(raw_token, str) or not raw_token.strip():
        raise OrderError("INVALID_GOOGLE_TOKEN", "Google ID token is required.", 400)

    client_id = (current_app.config.get("GOOGLE_CLIENT_ID") or "").strip()
    if not client_id:
        raise OrderError("GOOGLE_NOT_CONFIGURED", "Google Sign-In is not configured on the server.", 503)

    try:
        claims = google_id_token.verify_oauth2_token(
            raw_token.strip(),
            google_requests.Request(),
            audience=client_id,
        )
    except Exception as exc:
        raise OrderError("INVALID_GOOGLE_TOKEN", "Google sign-in token is invalid or expired.", 401) from exc

    if not isinstance(claims, dict):
        raise OrderError("INVALID_GOOGLE_TOKEN", "Google sign-in token is invalid.", 401)

    issuer = claims.get("iss")
    if issuer not in _VALID_ISSUERS:
        raise OrderError("INVALID_GOOGLE_TOKEN", "Invalid Google token issuer.", 401)

    if claims.get("aud") != client_id:
        raise OrderError("INVALID_GOOGLE_TOKEN", "Google token audience mismatch.", 401)

    if expected_nonce is not None:
        token_nonce = claims.get("nonce")
        if not isinstance(token_nonce, str) or not hmac.compare_digest(token_nonce, expected_nonce):
            raise OrderError("INVALID_GOOGLE_NONCE", "Google sign-in nonce mismatch.", 401)

    if claims.get("email_verified") is not True:
        raise OrderError(
            "GOOGLE_EMAIL_UNVERIFIED",
            "Your Google account email must be verified to sign in.",
            403,
        )

    sub = str(claims.get("sub") or "").strip()
    email = normalize_email(str(claims.get("email") or ""))
    if not sub or not email or "@" not in email:
        raise OrderError("INVALID_GOOGLE_TOKEN", "Google token is missing verified account details.", 401)

    name = str(claims.get("name") or "").strip()
    if not name or len(name) < 2:
        name = email.split("@")[0].replace(".", " ").replace("_", " ").strip()[:100] or "Student"
    else:
        name = name[:100]

    return {
        "sub": sub,
        "email": email,
        "name": name,
        "email_verified": True,
    }


def exchange_google_code(*, code: str, redirect_uri: str, expected_nonce: str | None = None) -> dict:
    """Exchange an OAuth 2.0 authorization code for a verified Google ID token."""
    client_id = (current_app.config.get("GOOGLE_CLIENT_ID") or "").strip()
    client_secret = (current_app.config.get("GOOGLE_CLIENT_SECRET") or "").strip()
    if not client_id or not client_secret:
        raise OrderError("GOOGLE_NOT_CONFIGURED", "Google Sign-In is not configured on the server.", 503)

    if not isinstance(code, str) or not code.strip():
        raise OrderError("INVALID_GOOGLE_CODE", "Missing Google authorization code.", 400)

    try:
        resp = requests.post(
            GOOGLE_OAUTH_EXCHANGE_URL,
            data={
                "code": code.strip(),
                "client_id": client_id,
                "client_secret": client_secret,
                "redirect_uri": redirect_uri,
                "grant_type": "authorization_code",
            },
            timeout=10,
        )
        payload = resp.json() if resp.content else {}
    except (requests.RequestException, ValueError) as exc:
        raise OrderError("GOOGLE_EXCHANGE_FAILED", "Could not reach Google to complete sign-in.", 502) from exc

    if resp.status_code >= 400 or not payload.get("id_token"):
        raise OrderError("GOOGLE_EXCHANGE_FAILED", "Google sign-in could not be verified. Please try again.", 401)

    return verify_google_id_token(payload["id_token"], expected_nonce=expected_nonce)


def authenticate_google_claims(claims: dict) -> tuple[User, bool]:
    """Find, safely link, or create a STUDENT account from verified Google claims.

    Returns (user, created_new_account).
    """
    sub = claims["sub"]
    email = claims["email"]
    name = claims["name"]

    user = User.query.filter_by(google_sub=sub).first()
    if user is None:
        user = User.query.filter_by(email=email).first()

    if user is not None:
        # Never allow Google Sign-In to grant or access staff/admin roles.
        if user.role != UserRole.STUDENT:
            raise OrderError(
                "GOOGLE_ROLE_FORBIDDEN",
                "Staff and admin accounts must sign in with email and password.",
                403,
            )

        if getattr(user, "is_blocked", False) or (user.mobile_number and is_phone_blocked(user.mobile_number)):
            raise OrderError(
                "USER_BLOCKED",
                "Your account has been blocked. Only an administrator can unban your account.",
                403,
            )

        if not user.is_active:
            raise OrderError("ACCOUNT_INACTIVE", "This account is inactive.", 403)

        # Safely link Google sign-in to an existing verified email account without duplicating.
        changed = False
        if not user.google_sub:
            user.google_sub = sub
            changed = True
        elif user.google_sub != sub:
            raise OrderError(
                "GOOGLE_ACCOUNT_MISMATCH",
                "This email is already linked to a different Google account.",
                409,
            )

        if not user.email_verified:
            user.email_verified = True
            changed = True

        if user.auth_provider == "email":
            user.auth_provider = "both"
            changed = True

        if changed:
            db.session.commit()
        return user, False

    user = User(
        name=name,
        email=email,
        mobile_number=None,
        password_hash=_unusable_oauth_hash(),
        role=UserRole.STUDENT,
        is_active=True,
        email_verified=True,
        auth_provider="google",
        google_sub=sub,
    )
    db.session.add(user)
    try:
        db.session.commit()
    except IntegrityError as exc:
        db.session.rollback()
        existing = User.query.filter_by(email=email).first()
        if existing is not None and existing.role == UserRole.STUDENT:
            return authenticate_google_claims(claims)
        raise OrderError("EMAIL_UNAVAILABLE", "An account with this email already exists.", 409) from exc

    return user, True
