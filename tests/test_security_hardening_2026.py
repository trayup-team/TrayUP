# Security regression tests for the 2026 cybersecurity audit & hardening fixes.
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import pytest

from app.extensions import db
from app.models.canteen import CanteenSettings
from app.models.menu import MenuItem
from app.models.order import Order, OrderStatus, PaymentStatus
from app.models.user import User, UserRole
from app.models.user_session import UserSession
from app.security import totp
from app.services.collection_service import build_receipt_token
from app.services.errors import OrderError
from app.services.google_auth_service import verify_google_id_token
from app.services.order_details import CustomerDetails
from app.services.order_service import create_order
from app.services.upi_payment_service import _resolve_upi_vpa, start_upi_payment
from app.services.upi_service import build_upi_intent_uri


def _create_user(email, role=UserRole.STUDENT, password="StrongPassword123!"):
    user = User(name="Audit User", email=email, role=role, is_active=True, email_verified=True)
    user.set_password(password)
    db.session.add(user)
    db.session.commit()
    return user


def _create_item(canteen_id="canteen_1", name="Audit Dosa", price_paise=5000):
    item = MenuItem(
        name=name,
        category="Snacks",
        price_paise=price_paise,
        stock_quantity=20,
        is_available=True,
        canteen_id=canteen_id,
    )
    db.session.add(item)
    db.session.commit()
    return item


def test_no_hardcoded_fallback_upi_vpa_when_unconfigured(app):
    """Unconfigured canteen_1 and canteen_2 must fail closed with 503, never route to a hardcoded VPA."""
    student = _create_user("vpa-failclosed@test.com")
    item1 = _create_item(canteen_id="canteen_1", name="C1 Item")
    item2 = _create_item(canteen_id="canteen_2", name="C2 Item")

    row = db.session.get(CanteenSettings, 1)
    if row is None:
        row = CanteenSettings(id=1)
        db.session.add(row)
    row.upi_vpa = None
    row.second_upi_vpa = None
    db.session.commit()

    app.config["UPI_VPA"] = ""
    app.config["CANTEEN_2_UPI_VPA"] = ""

    assert _resolve_upi_vpa(row, "canteen_1") == ""
    assert _resolve_upi_vpa(row, "canteen_2") == ""

    order1, _ = create_order(student.id, [{"menu_item_id": item1.id, "quantity": 1}])
    with pytest.raises(OrderError) as exc1:
        start_upi_payment(order1.id, student.id)
    assert exc1.value.code == "PAYMENTS_NOT_CONFIGURED"
    assert exc1.value.status == 503

    # Even when canteen_1 IS configured, canteen_2 must NOT silently pool into canteen_1's VPA.
    app.config["UPI_VPA"] = "primary@okicici"
    assert _resolve_upi_vpa(row, "canteen_1") == "primary@okicici"
    assert _resolve_upi_vpa(row, "canteen_2") == ""

    order2, _ = create_order(student.id, [{"menu_item_id": item2.id, "quantity": 1}])
    with pytest.raises(OrderError) as exc2:
        start_upi_payment(order2.id, student.id)
    assert exc2.value.code == "PAYMENTS_NOT_CONFIGURED"
    assert exc2.value.status == 503


def test_google_oauth_includes_and_verifies_oidc_nonce(app):
    """Google OAuth start must include an OIDC nonce and verify_google_id_token must reject mismatched nonces."""
    app.config["GOOGLE_CLIENT_ID"] = "audit-client-id.apps.googleusercontent.com"
    app.config["GOOGLE_CLIENT_SECRET"] = "audit-client-secret"

    client = app.test_client()
    res = client.get("/api/auth/google/start")
    assert res.status_code == 302
    query = parse_qs(urlsplit(res.headers["Location"]).query)
    assert "state" in query and len(query["state"][0]) >= 20
    assert "nonce" in query and len(query["nonce"][0]) >= 20

    valid_claims = {
        "iss": "https://accounts.google.com",
        "aud": "audit-client-id.apps.googleusercontent.com",
        "sub": "google-sub-nonce-1",
        "email": "nonce.student@gmail.com",
        "email_verified": True,
        "name": "Nonce Student",
        "nonce": "expected-nonce-abc",
    }

    with patch("app.services.google_auth_service.google_id_token.verify_oauth2_token", return_value=valid_claims):
        verified = verify_google_id_token("dummy-token", expected_nonce="expected-nonce-abc")
        assert verified["email"] == "nonce.student@gmail.com"

        with pytest.raises(OrderError) as exc:
            verify_google_id_token("dummy-token", expected_nonce="wrong-nonce-xyz")
        assert exc.value.code == "INVALID_GOOGLE_NONCE"
        assert exc.value.status == 401


def test_receipt_token_requires_secret_key_and_binds_canteen(app):
    """Receipt tokens must fail closed if SECRET_KEY is empty and bind canteen_id into the HMAC."""
    student = _create_user("rcpt-bind@test.com")
    item = _create_item(canteen_id="canteen_1", name="Bound Item")
    order, _ = create_order(student.id, [{"menu_item_id": item.id, "quantity": 1}])

    token_c1 = build_receipt_token(order)
    order.canteen_id = "canteen_2"
    token_c2 = build_receipt_token(order)
    assert token_c1 != token_c2

    original_secret = app.config["SECRET_KEY"]
    try:
        app.config["SECRET_KEY"] = ""
        with pytest.raises(RuntimeError):
            build_receipt_token(order)
    finally:
        app.config["SECRET_KEY"] = original_secret


def test_upi_return_url_blocks_untrusted_external_redirect(app):
    """When trusted origins are configured, UPI return_url must reject external phishing origins."""
    app.config["PUBLIC_BASE_URL"] = "https://trayup.pages.dev"
    app.config["GAME_FRONTEND_ORIGIN"] = "https://trayup.pages.dev"

    safe = build_upi_intent_uri(
        vpa="merchant@okicici",
        merchant_name="Charts and Juice",
        amount_paise=5000,
        order_number="TUP-100",
        return_url="https://trayup.pages.dev/student/checkout.html?order_id=1",
    )
    assert safe["return_url"] == "https://trayup.pages.dev/student/checkout.html?order_id=1"

    evil = build_upi_intent_uri(
        vpa="merchant@okicici",
        merchant_name="Charts and Juice",
        amount_paise=5000,
        order_number="TUP-100",
        return_url="https://evil-phishing.example/steal?order_id=1",
    )
    assert evil["return_url"] is None
    assert "evil-phishing.example" not in evil["upi_uri"]
    assert "evil-phishing.example" not in evil["android_intents"]["gpay"]


def test_mfa_confirm_rotates_session_on_privilege_elevation(app):
    """Confirming MFA enrollment must revoke the pre-MFA session token and issue a fresh one."""
    admin = _create_user("mfa-rotate@test.com", role=UserRole.ADMIN)
    client = app.test_client()

    login_res = client.post(
        "/api/auth/login",
        json={"email": "mfa-rotate@test.com", "password": "StrongPassword123!"},
    )
    assert login_res.status_code == 200
    pre_sessions = UserSession.query.filter_by(user_id=admin.id, revoked_at=None).all()
    assert len(pre_sessions) == 1
    pre_hash = pre_sessions[0].token_hash

    setup_res = client.post("/api/auth/mfa/setup")
    assert setup_res.status_code == 200
    secret = setup_res.get_json()["data"]["secret"]

    confirm_res = client.post("/api/auth/mfa/confirm", json={"code": totp.code_at(secret, totp.current_counter())})
    assert confirm_res.status_code == 200

    old_row = db.session.get(UserSession, pre_hash)
    assert old_row.revoked_at is not None

    active_sessions = UserSession.query.filter_by(user_id=admin.id, revoked_at=None).all()
    assert len(active_sessions) == 1
    assert active_sessions[0].token_hash != pre_hash
    assert active_sessions[0].mfa_verified is True


def test_order_creation_auto_saves_missing_student_mobile_number(app):
    """A Google-signed-in student without a saved mobile number gets it stored on their first order."""
    student = _create_user("google-phone@test.com")
    assert student.mobile_number is None
    item = _create_item(canteen_id="canteen_1", name="Phone Test Item")

    create_order(
        student.id,
        [{"menu_item_id": item.id, "quantity": 1}],
        customer=CustomerDetails(name="Google Student", phone="+919876543210"),
    )
    reloaded = db.session.get(User, student.id)
    assert reloaded.mobile_number == "+919876543210"
