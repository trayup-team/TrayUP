# Business logic service for registration otp service.
"""Email + 6-digit OTP verification flow for new student account registration."""

from datetime import timedelta
import hashlib
import hmac
import re
import secrets

from flask import current_app
from sqlalchemy.exc import IntegrityError
from werkzeug.security import generate_password_hash

from app.extensions import db
from app.models.registration_otp import RegistrationOtp
from app.models.user import User, UserRole
from app.security.account_rules import (
    is_valid_email,
    is_valid_name,
    normalize_email,
    password_problem,
)
from app.services.errors import OrderError
from app.services.mail_service import MailError, send_mail
from app.services.time_utils import as_utc, utcnow

OTP_TTL = timedelta(minutes=5)
OTP_MAX_ATTEMPTS = 5
OTP_RESEND_COOLDOWN = timedelta(seconds=60)
_OTP_DIGITS_RE = re.compile(r"^\d{6}$")


def _hash_otp(email: str, code: str) -> str:
    secret = str(current_app.config.get("SECRET_KEY", "")).encode("utf-8")
    payload = f"reg-email-otp:{email}:{code}".encode("utf-8")
    return hmac.new(secret, payload, hashlib.sha256).hexdigest()


def _generate_otp() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def _send_registration_otp_email(email: str, name: str, code: str):
    first_name = (name or "there").split()[0]
    subject = f"{code} is your TrayUP verification code"
    text_body = (
        f"Hi {first_name},\n\n"
        f"Your TrayUP email verification code is: {code}\n\n"
        "This code expires in 5 minutes and can only be used once.\n"
        "If you did not request this code, you can safely ignore this email.\n\n"
        "— TrayUP Canteen"
    )
    html_body = (
        f"<div style='font-family:Inter,Arial,sans-serif;max-width:460px;margin:0 auto;padding:24px;"
        f"background:#102e27;color:#f3ead7;border-radius:14px'>"
        f"<h2 style='margin:0 0 8px;color:#f3ce79'>Verify your email</h2>"
        f"<p style='margin:0 0 18px;color:#b4c1b6'>Hi {first_name}, enter this 6-digit code to finish "
        f"creating your TrayUP account:</p>"
        f"<div style='font-size:32px;font-weight:700;letter-spacing:8px;text-align:center;"
        f"padding:14px 18px;border-radius:10px;background:#0b211c;color:#9fd8a8;border:1px solid #2c5b4a'>"
        f"{code}</div>"
        f"<p style='margin:16px 0 0;font-size:13px;color:#b4c1b6'>Valid for 5 minutes. "
        f"Do not share this code with anyone.</p></div>"
    )
    send_mail(email, subject, text_body, html_body=html_body)


def start_registration_otp(*, name, raw_email, password):
    """Validate signup fields, create a 6-digit email OTP challenge, and email it."""
    if not all(isinstance(v, str) for v in (name, raw_email, password)):
        raise OrderError(
            "INVALID_REGISTRATION",
            "Full name, email address, and password are required.",
            400,
        )

    clean_name = name.strip()
    if not is_valid_name(clean_name):
        raise OrderError("INVALID_REGISTRATION", "Enter your name (up to 100 characters).", 400)

    email = normalize_email(raw_email)
    if not is_valid_email(email):
        raise OrderError("INVALID_REGISTRATION", "Enter a valid personal email address.", 400)

    problem = password_problem(password)
    if problem:
        raise OrderError("INVALID_REGISTRATION", problem, 400)

    if User.query.filter_by(email=email).first() is not None:
        raise OrderError(
            "EMAIL_UNAVAILABLE",
            "An account with this email address already exists. Sign in instead.",
            409,
        )

    now = utcnow()
    recent = (
        RegistrationOtp.query.filter_by(email=email, consumed_at=None)
        .order_by(RegistrationOtp.id.desc())
        .first()
    )
    if recent is not None:
        elapsed = now - as_utc(recent.created_at)
        if elapsed < OTP_RESEND_COOLDOWN:
            wait = max(1, int((OTP_RESEND_COOLDOWN - elapsed).total_seconds()))
            raise OrderError(
                "OTP_COOLDOWN",
                f"Please wait {wait} seconds before requesting another OTP.",
                429,
            )
        recent.consumed_at = now

    code = _generate_otp()
    challenge = RegistrationOtp(
        email=email,
        mobile_number=None,
        name=clean_name,
        password_hash=generate_password_hash(password, method="scrypt"),
        code_hash=_hash_otp(email, code),
        attempts=0,
        created_at=now,
        expires_at=now + OTP_TTL,
    )
    db.session.add(challenge)
    db.session.flush()

    try:
        _send_registration_otp_email(email, clean_name, code)
    except MailError as exc:
        db.session.rollback()
        raise OrderError("EMAIL_DELIVERY_FAILED", str(exc), 502) from exc

    db.session.commit()
    return {
        "email": email,
        "expires_in_seconds": int(OTP_TTL.total_seconds()),
        "resend_in_seconds": int(OTP_RESEND_COOLDOWN.total_seconds()),
    }


def resend_registration_otp(raw_email):
    """Issue a fresh 6-digit email OTP for an existing pending registration."""
    if not isinstance(raw_email, str) or not raw_email.strip():
        raise OrderError("INVALID_EMAIL", "Enter a valid email address.", 400)
    email = normalize_email(raw_email)
    if not is_valid_email(email):
        raise OrderError("INVALID_EMAIL", "Enter a valid email address.", 400)

    if User.query.filter_by(email=email).first() is not None:
        raise OrderError("EMAIL_UNAVAILABLE", "An account with this email address already exists.", 409)

    previous = (
        RegistrationOtp.query.filter_by(email=email, consumed_at=None)
        .order_by(RegistrationOtp.id.desc())
        .first()
    )
    if previous is None:
        raise OrderError(
            "OTP_NOT_FOUND",
            "No pending verification found for this email. Please start signup again.",
            404,
        )

    now = utcnow()
    elapsed = now - as_utc(previous.created_at)
    if elapsed < OTP_RESEND_COOLDOWN:
        wait = max(1, int((OTP_RESEND_COOLDOWN - elapsed).total_seconds()))
        raise OrderError(
            "OTP_COOLDOWN",
            f"Please wait {wait} seconds before requesting a new OTP.",
            429,
        )

    previous.consumed_at = now
    code = _generate_otp()
    fresh = RegistrationOtp(
        email=email,
        mobile_number=None,
        name=previous.name,
        password_hash=previous.password_hash,
        code_hash=_hash_otp(email, code),
        attempts=0,
        created_at=now,
        expires_at=now + OTP_TTL,
    )
    db.session.add(fresh)
    db.session.flush()

    try:
        _send_registration_otp_email(email, previous.name, code)
    except MailError as exc:
        db.session.rollback()
        raise OrderError("EMAIL_DELIVERY_FAILED", str(exc), 502) from exc

    db.session.commit()
    return {
        "email": email,
        "expires_in_seconds": int(OTP_TTL.total_seconds()),
        "resend_in_seconds": int(OTP_RESEND_COOLDOWN.total_seconds()),
    }


def verify_registration_otp(raw_email, raw_otp) -> User:
    """Verify the 6-digit email OTP, invalidate it immediately, and create the STUDENT account."""
    if not isinstance(raw_email, str) or not raw_email.strip():
        raise OrderError("INVALID_EMAIL", "Enter a valid email address.", 400)
    email = normalize_email(raw_email)
    if not is_valid_email(email):
        raise OrderError("INVALID_EMAIL", "Enter a valid email address.", 400)

    otp_code = (raw_otp or "").strip() if isinstance(raw_otp, str) else ""
    if not _OTP_DIGITS_RE.match(otp_code):
        raise OrderError("INVALID_OTP", "Enter the 6-digit verification code sent to your email.", 400)

    challenge = (
        RegistrationOtp.query.filter_by(email=email, consumed_at=None)
        .order_by(RegistrationOtp.id.desc())
        .first()
    )
    if challenge is None:
        raise OrderError("OTP_NOT_FOUND", "OTP not found or already used. Please request a new code.", 400)

    now = utcnow()
    if as_utc(challenge.expires_at) < now:
        challenge.consumed_at = now
        db.session.commit()
        raise OrderError("OTP_EXPIRED", "This OTP has expired. Please request a new code.", 400)

    if challenge.attempts >= OTP_MAX_ATTEMPTS:
        challenge.consumed_at = now
        db.session.commit()
        raise OrderError("OTP_LOCKED", "Too many incorrect OTP attempts. Please request a new code.", 429)

    expected_hash = _hash_otp(email, otp_code)
    if not hmac.compare_digest(challenge.code_hash, expected_hash):
        challenge.attempts += 1
        remaining = max(0, OTP_MAX_ATTEMPTS - challenge.attempts)
        if remaining == 0:
            challenge.consumed_at = now
        db.session.commit()
        raise OrderError(
            "INVALID_OTP",
            f"Incorrect OTP. {remaining} attempt{'s' if remaining != 1 else ''} remaining."
            if remaining > 0
            else "Too many incorrect OTP attempts. Please request a new code.",
            400 if remaining > 0 else 429,
        )

    if User.query.filter_by(email=email).first() is not None:
        challenge.consumed_at = now
        db.session.commit()
        raise OrderError("EMAIL_UNAVAILABLE", "An account with this email address already exists.", 409)

    # Invalidate OTP immediately before creating the user.
    challenge.consumed_at = now
    user = User(
        name=challenge.name,
        email=email,
        mobile_number=None,
        password_hash=challenge.password_hash,
        role=UserRole.STUDENT,
        is_active=True,
        email_verified=True,
        auth_provider="email",
    )
    db.session.add(user)
    try:
        db.session.commit()
    except IntegrityError as exc:
        db.session.rollback()
        raise OrderError("EMAIL_UNAVAILABLE", "An account with this email address already exists.", 409) from exc

    return user
