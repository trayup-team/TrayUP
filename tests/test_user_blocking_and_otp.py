# Pytest automated test suite for test user blocking and otp.
"""Tests for Indian mobile OTP registration, >4 payment rejection auto-ban, phone blacklist, and admin-only unban."""

from app.extensions import db
from app.models.blocked_phone import BlockedPhone
from app.models.menu import MenuItem
from app.models.order import Order, OrderStatus, PaymentStatus
from app.models.user import User, UserRole
from app.services.order_service import create_order
from app.services.upi_payment_service import submit_upi_claim
from tests.conftest import issue_test_session


def _login_as(client, user):
    with client.session_transaction() as sess:
        sess["_user_id"] = str(user.id)
        sess["_fresh"] = True
        sess["sid"] = issue_test_session(user, mfa_verified=True)


def _make_user(name, role, *, email=None, mobile=None):
    user = User(name=name, email=email, mobile_number=mobile, role=role, is_active=True)
    user.set_password("StrongPass123!")
    db.session.add(user)
    db.session.commit()
    return user


def _make_menu_item():
    item = MenuItem(name="Masala Dosa", category="Breakfast", price_paise=6000, is_available=True)
    db.session.add(item)
    db.session.commit()
    return item


# ---------- Free Email + 6-Digit OTP registration & Google Sign-In ----------

import re
from datetime import timedelta
from unittest.mock import patch

from app.models.registration_otp import RegistrationOtp
from app.services.time_utils import utcnow


def _extract_otp_from_outbox(app):
    outbox = app.extensions.get("mail_outbox", [])
    assert outbox, "Expected an email in mail_outbox"
    match = re.search(r"\b(\d{6})\b", outbox[-1]["body"])
    assert match, f"No 6-digit OTP found in email body: {outbox[-1]['body']}"
    return match.group(1)


def test_email_otp_registration_full_flow_cooldown_expiry_and_no_reuse(app):
    app.extensions["mail_outbox"] = []
    client = app.test_client()

    # Personal Gmail registration without any mobile number
    start = client.post(
        "/api/auth/register/start",
        json={"name": "Aarav Sharma", "email": "aarav.sharma@gmail.com", "password": "StrongPass123!"},
    )
    assert start.status_code == 200
    body = start.get_json()
    assert body["data"]["email"] == "aarav.sharma@gmail.com"
    assert body["data"]["resend_in_seconds"] == 60
    assert "otp" not in str(body["data"]).lower()

    sent_code = _extract_otp_from_outbox(app)
    assert len(sent_code) == 6 and sent_code.isdigit()

    # Immediate resend hits 60s cooldown
    resend = client.post("/api/auth/register/resend", json={"email": "aarav.sharma@gmail.com"})
    assert resend.status_code == 429
    assert resend.get_json()["error"]["code"] == "OTP_COOLDOWN"

    # Wrong OTP is rejected
    wrong_code = "000000" if sent_code != "000000" else "111111"
    bad = client.post("/api/auth/register/verify", json={"email": "aarav.sharma@gmail.com", "otp": wrong_code})
    assert bad.status_code == 400
    assert bad.get_json()["error"]["code"] == "INVALID_OTP"

    # Correct OTP verifies, creates student with email_verified=True and no mobile required
    ok = client.post("/api/auth/register/verify", json={"email": "aarav.sharma@gmail.com", "otp": sent_code})
    assert ok.status_code == 201
    created = ok.get_json()["data"]
    assert created["email"] == "aarav.sharma@gmail.com"
    assert created["mobile_number"] is None
    assert created["email_verified"] is True
    assert created["auth_provider"] == "email"
    assert created["role"] == "STUDENT"

    user = User.query.filter_by(email="aarav.sharma@gmail.com").one()
    assert user.email_verified is True
    assert user.mobile_number is None

    # OTP cannot be reused
    replay = client.post("/api/auth/register/verify", json={"email": "aarav.sharma@gmail.com", "otp": sent_code})
    assert replay.status_code == 400

    # Duplicate registration with same email is rejected
    dup = client.post(
        "/api/auth/register/start",
        json={"name": "Duplicate", "email": "aarav.sharma@gmail.com", "password": "StrongPass123!"},
    )
    assert dup.status_code == 409


def test_email_otp_rejects_expired_code(app):
    app.extensions["mail_outbox"] = []
    client = app.test_client()
    res = client.post(
        "/api/auth/register/start",
        json={"name": "Priya Nair", "email": "priya.nair@gmail.com", "password": "StrongPass123!"},
    )
    assert res.status_code == 200
    code = _extract_otp_from_outbox(app)

    challenge = RegistrationOtp.query.filter_by(email="priya.nair@gmail.com").one()
    challenge.expires_at = utcnow() - timedelta(seconds=5)
    db.session.commit()

    verify = client.post("/api/auth/register/verify", json={"email": "priya.nair@gmail.com", "otp": code})
    assert verify.status_code == 400
    assert verify.get_json()["error"]["code"] == "OTP_EXPIRED"


def test_google_signin_creates_links_rejects_invalid_and_protects_staff(app):
    app.config["GOOGLE_CLIENT_ID"] = "test-google-client-id.apps.googleusercontent.com"
    app.config["GOOGLE_CLIENT_SECRET"] = "test-google-secret"
    client = app.test_client()

    # 1. Invalid token is rejected
    with patch("app.services.google_auth_service.google_id_token.verify_oauth2_token", side_effect=ValueError("bad token")):
        bad = client.post("/api/auth/google", json={"credential": "forged-token"})
        assert bad.status_code == 401
        assert bad.get_json()["error"]["code"] == "INVALID_GOOGLE_TOKEN"

    # 2. Unverified Google email is rejected
    unverified_claims = {
        "iss": "https://accounts.google.com",
        "aud": "test-google-client-id.apps.googleusercontent.com",
        "sub": "google-sub-unverified",
        "email": "unverified@gmail.com",
        "email_verified": False,
        "name": "Unverified User",
    }
    with patch("app.services.google_auth_service.google_id_token.verify_oauth2_token", return_value=unverified_claims):
        res = client.post("/api/auth/google", json={"credential": "valid-but-unverified"})
        assert res.status_code == 403
        assert res.get_json()["error"]["code"] == "GOOGLE_EMAIL_UNVERIFIED"

    # 3. Valid Google Sign-In creates a new STUDENT with no mobile required
    valid_claims = {
        "iss": "https://accounts.google.com",
        "aud": "test-google-client-id.apps.googleusercontent.com",
        "sub": "google-sub-1001",
        "email": "rohan.k@gmail.com",
        "email_verified": True,
        "name": "Rohan Kumar",
    }
    with patch("app.services.google_auth_service.google_id_token.verify_oauth2_token", return_value=valid_claims):
        ok = client.post("/api/auth/google", json={"credential": "valid-token"})
        assert ok.status_code == 201
        data = ok.get_json()["data"]
        assert data["email"] == "rohan.k@gmail.com"
        assert data["role"] == "STUDENT"
        assert data["auth_provider"] == "google"
        assert data["email_verified"] is True
        assert data["mobile_number"] is None

    # 4. Existing email-OTP student safely links to Google without creating a duplicate account
    existing = _make_user("Ananya Rao", UserRole.STUDENT, email="ananya.rao@gmail.com")
    link_claims = {
        "iss": "https://accounts.google.com",
        "aud": "test-google-client-id.apps.googleusercontent.com",
        "sub": "google-sub-2002",
        "email": "ananya.rao@gmail.com",
        "email_verified": True,
        "name": "Ananya Rao",
    }
    with patch("app.services.google_auth_service.google_id_token.verify_oauth2_token", return_value=link_claims):
        linked = client.post("/api/auth/google", json={"credential": "valid-link-token"})
        assert linked.status_code == 200
        assert linked.get_json()["data"]["id"] == existing.id
        assert linked.get_json()["data"]["auth_provider"] == "both"
    assert User.query.filter_by(email="ananya.rao@gmail.com").count() == 1

    # 5. Admin / Kitchen accounts cannot sign in via Google
    _make_user("Admin Boss", UserRole.ADMIN, email="admin.boss@gmail.com")
    admin_claims = {
        "iss": "https://accounts.google.com",
        "aud": "test-google-client-id.apps.googleusercontent.com",
        "sub": "google-sub-admin",
        "email": "admin.boss@gmail.com",
        "email_verified": True,
        "name": "Admin Boss",
    }
    with patch("app.services.google_auth_service.google_id_token.verify_oauth2_token", return_value=admin_claims):
        denied = client.post("/api/auth/google", json={"credential": "admin-google-token"})
        assert denied.status_code == 403
        assert denied.get_json()["error"]["code"] == "GOOGLE_ROLE_FORBIDDEN"

    # 6. OAuth redirect callback rejects mismatched state (CSRF protection)
    cb = client.get("/api/auth/google/callback?state=forged&code=abc")
    assert cb.status_code == 302
    assert "auth_error=" in cb.headers["Location"]

    # 7. OAuth redirect callback creates new student, establishes session, and preserves ?google_auth=1
    oauth_client = app.test_client()
    start_res = oauth_client.get("/api/auth/google/start")
    assert start_res.status_code == 302
    from urllib.parse import parse_qs, urlsplit
    state_val = parse_qs(urlsplit(start_res.headers["Location"]).query)["state"][0]
    redirect_claims = {
        "iss": "https://accounts.google.com",
        "aud": "test-google-client-id.apps.googleusercontent.com",
        "sub": "google-sub-redirect-99",
        "email": "meera.google@gmail.com",
        "email_verified": True,
        "name": "Meera Nair",
    }
    with patch("app.routes.auth.exchange_google_code", return_value=redirect_claims):
        cb_ok = oauth_client.get(f"/api/auth/google/callback?state={state_val}&code=valid-code")
        assert cb_ok.status_code == 302
        assert cb_ok.headers["Location"].endswith("/index.html?google_auth=1")

    idx_res = oauth_client.get("/index.html?google_auth=1")
    assert idx_res.status_code == 302
    assert idx_res.headers["Location"].endswith("/frontend/index.html?google_auth=1")

    me_res = oauth_client.get("/api/auth/me")
    assert me_res.status_code == 200
    me_data = me_res.get_json()["data"]
    assert me_data["email"] == "meera.google@gmail.com"
    assert me_data["auth_provider"] == "google"
    assert User.query.filter_by(email="meera.google@gmail.com").count() == 1


# ---------- Auto-block after >4 rejected payments + phone blacklist + admin-only unban ----------

def test_five_rejected_payments_auto_blocks_user_and_blacklists_number(app):
    admin = _make_user("Admin User", UserRole.ADMIN, email="admin-blk@test.com")
    kitchen = _make_user("Kitchen Staff", UserRole.KITCHEN, email="kitchen-blk@test.com")
    student = _make_user("Repeat Reject", UserRole.STUDENT, mobile="+919811122233")
    item = _make_menu_item()

    kitchen_client = app.test_client()
    _login_as(kitchen_client, kitchen)

    for attempt in range(1, 6):
        order, _ = create_order(student.id, [{"menu_item_id": item.id, "quantity": 1}])
        submit_upi_claim(order.id, student.id, raw_utr=f"12345678901{attempt}", payment_app="gpay")
        resp = kitchen_client.post(
            f"/api/kitchen/orders/{order.id}/reject-payment",
            json={"reason": f"Fake UTR #{attempt}"},
        )
        assert resp.status_code == 200
        body = resp.get_json()["data"]
        assert body["payment_rejection_count"] == attempt
        if attempt <= 4:
            assert body["auto_blocked"] is False
            db.session.refresh(student)
            assert student.is_blocked is False
        else:
            assert body["auto_blocked"] is True
            db.session.refresh(student)
            assert student.is_blocked is True
            assert student.is_active is False

    # Phone number is blacklisted
    assert BlockedPhone.query.filter_by(mobile_number="+919811122233").first() is not None

    # Blocked student cannot log in
    anon = app.test_client()
    login_res = anon.post(
        "/api/auth/login",
        json={"mobile": "+919811122233", "password": "StrongPass123!"},
    )
    assert login_res.status_code == 403
    assert login_res.get_json()["error"]["code"] == "USER_BLOCKED"

    # Blocked mobile number cannot register
    reg_res = anon.post(
        "/api/auth/register",
        json={"name": "Another Try", "mobile": "9811122233", "password": "StrongPass123!"},
    )
    assert reg_res.status_code == 403
    assert reg_res.get_json()["error"]["code"] == "PHONE_BLOCKED"

    # Kitchen CANNOT unban
    kitchen_unban = kitchen_client.post(f"/api/admin/users/{student.id}/unban", json={})
    assert kitchen_unban.status_code == 403

    # Only Admin can unban
    admin_client = app.test_client()
    _login_as(admin_client, admin)
    unban_res = admin_client.post(f"/api/admin/users/{student.id}/unban", json={})
    assert unban_res.status_code == 200
    db.session.refresh(student)
    assert student.is_blocked is False
    assert student.is_active is True
    assert student.payment_rejection_count == 0
    assert BlockedPhone.query.filter_by(mobile_number="+919811122233").first() is None

    # Unbanned student can log in again
    login_after = anon.post(
        "/api/auth/login",
        json={"mobile": "+919811122233", "password": "StrongPass123!"},
    )
    assert login_after.status_code == 200


def test_kitchen_can_manually_block_student_and_only_admin_can_unban(app):
    admin = _make_user("Admin Two", UserRole.ADMIN, email="admin2-blk@test.com")
    kitchen = _make_user("Kitchen Two", UserRole.KITCHEN, email="kitchen2-blk@test.com")
    student = _make_user("Manual Block", UserRole.STUDENT, mobile="+919822233344")

    kitchen_client = app.test_client()
    _login_as(kitchen_client, kitchen)

    block_res = kitchen_client.post(
        f"/api/kitchen/users/{student.id}/block",
        json={"reason": "Repeated fake payment screenshots"},
    )
    assert block_res.status_code == 200
    db.session.refresh(student)
    assert student.is_blocked is True
    assert BlockedPhone.query.filter_by(mobile_number="+919822233344").first() is not None

    # Kitchen cannot unban
    assert kitchen_client.post(f"/api/admin/users/{student.id}/unban", json={}).status_code == 403

    # Admin unbans
    admin_client = app.test_client()
    _login_as(admin_client, admin)
    assert admin_client.post(f"/api/admin/users/{student.id}/unban", json={}).status_code == 200
    db.session.refresh(student)
    assert student.is_blocked is False
    assert student.is_active is True
