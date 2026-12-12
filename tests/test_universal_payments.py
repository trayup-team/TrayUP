# Pytest automated test suite for test universal payments.
import base64
import hashlib
import json
import uuid

import pytest

from app.extensions import db
from app.models.canteen import CanteenSettings
from app.models.order import Order, OrderStatus, PaymentStatus
from app.models.payment import Payment, PaymentRecordStatus
from app.models.user import User, UserRole
from app.models.webhook_event import WebhookEvent, WebhookStatus
from app.services.order_service import create_order
from app.services.upi_service import (
    build_upi_intent_uri,
    decode_phonepe_callback,
    render_upi_qr_svg,
    verify_phonepe_signature,
)
from tests.session_helpers import issue_test_session


def make_user(email, role, name="Test User"):
    user = User(name=name, email=email, role=role, is_active=True)
    user.set_password("StrongPass123!")
    db.session.add(user)
    db.session.commit()
    return user


def login_as(test_client, user):
    with test_client.session_transaction() as sess:
        sess["_user_id"] = str(user.id)
        sess["_fresh"] = True
        sess["sid"] = issue_test_session(user)
    return test_client


def make_order(user, menu, quantity=1):
    order, _ = create_order(
        user.id,
        [{"menu_item_id": menu["samosa"].id, "quantity": quantity}],
    )
    return order


def make_phonepe_payload(order_number, amount_paise, utr="123456789012", success=True):
    inner = {
        "success": success,
        "code": "PAYMENT_SUCCESS" if success else "PAYMENT_ERROR",
        "message": "Payment Successful" if success else "Payment Failed",
        "data": {
            "merchantId": "PGTESTPAYUAT",
            "merchantTransactionId": f"phonepe_{order_number}",
            "transactionId": f"T{uuid.uuid4().hex[:12].upper()}",
            "amount": amount_paise,
            "state": "COMPLETED" if success else "FAILED",
            "responseCode": "SUCCESS" if success else "FAILED",
            "paymentInstrument": {
                "type": "UPI",
                "utr": utr,
            },
        },
    }
    encoded = base64.b64encode(json.dumps(inner).encode("utf-8")).decode("utf-8")
    outer = {"response": encoded}
    return json.dumps(outer).encode("utf-8"), encoded, inner["data"]["transactionId"]


def sign_phonepe(response_b64, salt_key="test_phonepe_salt_key_1234567890", salt_index="1"):
    h = hashlib.sha256((response_b64 + salt_key).encode("utf-8")).hexdigest()
    return f"{h}###{salt_index}"


# ==============================================================================
# Unit Tests for UPI & PhonePe Core Functions
# ==============================================================================

def test_build_upi_intent_uri_formatting():
    data = build_upi_intent_uri(
        vpa="canteen@ybl",
        merchant_name="TrayUP Canteen",
        amount_paise=1500,
        order_number="TU261125ABCD",
        note="Order TU261125ABCD",
    )
    assert "upi://pay?" in data["upi_uri"]
    assert "canteen%40ybl" in data["upi_uri"] or "canteen@ybl" in data["upi_uri"]
    assert "am=15.00" in data["upi_uri"]
    assert "cu=INR" in data["upi_uri"]
    assert "phonepe://pay?" in data["phonepe_uri"]
    assert "gpay://upi/pay?" in data["gpay_uri"]
    assert "paytmmp://pay?" in data["paytm_uri"]


def test_render_upi_qr_svg():
    upi_uri = "upi://pay?pa=canteen@ybl&pn=Canteen&am=15.00&cu=INR"
    svg = render_upi_qr_svg(upi_uri)
    assert "<svg" in svg
    assert "</svg>" in svg


def test_verify_phonepe_signature_and_decode():
    order_num = "TU1234"
    raw_bytes, b64_resp, txn_id = make_phonepe_payload(order_num, 1500)
    salt_key = "test_phonepe_salt_key_1234567890"
    valid_sig = sign_phonepe(b64_resp, salt_key, "1")

    assert verify_phonepe_signature(b64_resp, valid_sig, salt_key, "1") is True
    assert verify_phonepe_signature(b64_resp, "bad_sig###1", salt_key, "1") is False
    assert verify_phonepe_signature(b64_resp, valid_sig, salt_key, "2") is False

    decoded, _ = decode_phonepe_callback(raw_bytes, valid_sig, salt_key, "1")
    assert decoded["code"] == "PAYMENT_SUCCESS"
    assert decoded["data"]["amount"] == 1500


# ==============================================================================
# Payment Methods & Initiation Route Tests
# ==============================================================================

def test_get_payment_methods(app, student, menu, client):
    order = make_order(student, menu)
    response = client.get(f"/api/payments/methods?order_id={order.id}")
    assert response.status_code == 200
    data = response.get_json()["data"]
    assert "payment_provider" in data
    assert "upi" in data
    assert "cash" not in data
    assert "sandbox" in data


def test_initiate_upi_order(app, student, menu, client):
    order = make_order(student, menu)
    response = client.post("/api/payments/upi/initiate", json={"order_id": order.id})
    assert response.status_code == 200
    data = response.get_json()["data"]
    assert "upi_uri" in data
    assert "phonepe_uri" in data
    assert data["order_id"] == order.id
    assert data["amount_paise"] == order.total_paise

    # Check Payment record was created
    payment = Payment.query.filter_by(order_id=order.id).first()
    assert payment is not None
    assert payment.status == PaymentRecordStatus.CREATED


def test_get_upi_qr_svg(app, student, menu, client):
    order = make_order(student, menu)
    response = client.get(f"/api/payments/{order.id}/upi-qr.svg")
    assert response.status_code == 200
    assert response.mimetype == "image/svg+xml"
    assert b"<svg" in response.data


# ==============================================================================
# Student Payment Claims & Cash Options
# ==============================================================================

def test_submit_upi_claim_stores_12_digit_utr_without_marking_paid_or_issuing_receipt(app, student, menu, client):
    order = make_order(student, menu)
    client.post("/api/payments/upi/initiate", json={"order_id": order.id})

    # Invalid UTR (not 12 digits) is rejected
    bad = client.post("/api/payments/upi/submit-claim", json={
        "order_id": order.id,
        "utr_number": "12345",
        "payment_app": "gpay",
    })
    assert bad.status_code == 400
    assert bad.get_json()["error"]["code"] == "INVALID_UTR"

    # Valid 12-digit UTR is stored for staff verification, but order stays AWAITING_CONFIRMATION with no receipt
    response = client.post("/api/payments/upi/submit-claim", json={
        "order_id": order.id,
        "utr_number": "123456789012",
        "payment_app": "gpay",
    })
    assert response.status_code == 200
    data = response.get_json()["data"]
    assert data["payment_status"] == PaymentStatus.AWAITING_CONFIRMATION
    assert data["receipt_token"] is None
    assert data["utr_number"] == "123456789012"

    reloaded = db.session.get(Order, order.id)
    assert reloaded.payment_status == PaymentStatus.AWAITING_CONFIRMATION
    assert reloaded.utr_number == "123456789012"

    # Reusing the same 12-digit UTR on a different order is rejected
    order2 = make_order(student, menu)
    client.post("/api/payments/upi/initiate", json={"order_id": order2.id})
    dup = client.post("/api/payments/upi/submit-claim", json={
        "order_id": order2.id,
        "utr_number": "123456789012",
        "payment_app": "gpay",
    })
    assert dup.status_code == 409
    assert dup.get_json()["error"]["code"] == "DUPLICATE_UTR"


def test_submit_upi_claim_works_across_multiple_orders_without_utr(app, student, menu, client):
    order1 = make_order(student, menu)
    order2 = make_order(student, menu)

    res1 = client.post("/api/payments/upi/submit-claim", json={"order_id": order1.id})
    assert res1.status_code == 200

    res2 = client.post("/api/payments/upi/submit-claim", json={"order_id": order2.id})
    assert res2.status_code == 200
    assert res2.get_json()["data"]["payment_status"] == PaymentStatus.AWAITING_CONFIRMATION


def test_kitchen_can_confirm_pending_upi_order_directly_without_student_claim(app, student, menu, client):
    kitchen_user = make_user("chef_direct@test.com", UserRole.KITCHEN)
    kitchen_client = login_as(app.test_client(), kitchen_user)

    order = make_order(student, menu)
    # Order appears in pending-confirmation queue immediately while pending
    queue_resp = kitchen_client.get("/api/kitchen/orders/pending-confirmation")
    assert queue_resp.status_code == 200
    assert any(o["id"] == order.id for o in queue_resp.get_json()["data"]["orders"])

    confirm_resp = kitchen_client.post(
        f"/api/kitchen/orders/{order.id}/confirm-payment",
        json={"notes": "Soundbox payment received directly"},
    )
    assert confirm_resp.status_code == 200
    assert confirm_resp.get_json()["data"]["order"]["payment_status"] == PaymentStatus.PAID

    status_resp = client.get(f"/api/payments/{order.id}/status")
    assert status_resp.status_code == 200
    assert status_resp.get_json()["data"]["payment_status"] == PaymentStatus.PAID
    assert status_resp.get_json()["data"]["receipt_token"].startswith(f"RCPT-{order.id}-")


# ==============================================================================
# Sandbox 1-Click Payment Simulation
# ==============================================================================

def test_sandbox_complete_payment(app, student, menu, client):
    order = make_order(student, menu)
    response = client.post("/api/payments/sandbox/complete", json={"order_id": order.id})
    assert response.status_code == 200
    data = response.get_json()["data"]
    assert data["payment_status"] == PaymentStatus.PAID
    assert data["order_status"] == OrderStatus.RECEIVED

    reloaded = db.session.get(Order, order.id)
    assert reloaded.payment_status == PaymentStatus.PAID
    assert reloaded.order_status == OrderStatus.RECEIVED


# ==============================================================================
# Kitchen / Counter Confirmation & Rejection Tests
# ==============================================================================

def test_kitchen_pending_confirmation_and_confirm_payment(app, student, menu, client):
    kitchen_user = make_user("chef@test.com", UserRole.KITCHEN)
    kitchen_client = login_as(app.test_client(), kitchen_user)

    order = make_order(student, menu)
    client.post("/api/payments/upi/submit-claim", json={"order_id": order.id, "utr_number": "112233445566"})

    # Check order appears in pending confirmation queue
    queue_resp = kitchen_client.get("/api/kitchen/orders/pending-confirmation")
    assert queue_resp.status_code == 200
    orders = queue_resp.get_json()["data"]["orders"]
    assert any(o["id"] == order.id for o in orders)

    # Kitchen staff confirms payment
    confirm_resp = kitchen_client.post(
        f"/api/kitchen/orders/{order.id}/confirm-payment",
        json={"notes": "Soundbox announced payment received"},
    )
    assert confirm_resp.status_code == 200
    assert confirm_resp.get_json()["data"]["order"]["payment_status"] == PaymentStatus.PAID
    assert confirm_resp.get_json()["data"]["order"]["order_status"] == OrderStatus.RECEIVED

    reloaded = db.session.get(Order, order.id)
    assert reloaded.payment_status == PaymentStatus.PAID
    assert reloaded.order_status == OrderStatus.RECEIVED


def test_kitchen_reject_payment(app, student, menu, client):
    kitchen_user = make_user("chef_reject@test.com", UserRole.KITCHEN)
    kitchen_client = login_as(app.test_client(), kitchen_user)

    order = make_order(student, menu)
    client.post("/api/payments/upi/submit-claim", json={"order_id": order.id, "utr_number": "999999999999"})

    # Kitchen staff rejects payment
    reject_resp = kitchen_client.post(
        f"/api/kitchen/orders/{order.id}/reject-payment",
        json={"reason": "Payment not heard on soundbox"},
    )
    assert reject_resp.status_code == 200
    data = reject_resp.get_json()["data"]
    assert data["order_status"] == OrderStatus.CANCELLED
    assert data["payment_status"] == PaymentStatus.FAILED


# ==============================================================================
# PhonePe S2S Webhook Callback Tests
# ==============================================================================

def test_phonepe_webhook_success(app, student, menu):
    order = make_order(student, menu)
    raw_bytes, b64_resp, txn_id = make_phonepe_payload(order.order_number, order.total_paise, utr="445566778899")
    sig = sign_phonepe(b64_resp)

    test_client = app.test_client()
    response = test_client.post(
        "/api/payments/webhook/phonepe",
        data=raw_bytes,
        headers={"Content-Type": "application/json", "X-VERIFY": sig},
    )
    assert response.status_code == 200
    data = response.get_json()["data"]
    assert data["outcome"] == "payment_confirmed"

    reloaded = db.session.get(Order, order.id)
    assert reloaded.payment_status == PaymentStatus.PAID
    assert reloaded.order_status == OrderStatus.RECEIVED
    assert reloaded.utr_number == "445566778899"

    # Verify WebhookEvent stored
    event = WebhookEvent.query.filter_by(provider="phonepe", provider_event_id=txn_id).first()
    assert event is not None
    assert event.processing_status == WebhookStatus.PROCESSED

    # Verify duplicate is idempotent
    dup_resp = test_client.post(
        "/api/payments/webhook/phonepe",
        data=raw_bytes,
        headers={"Content-Type": "application/json", "X-VERIFY": sig},
    )
    assert dup_resp.status_code == 200
    assert dup_resp.get_json()["data"]["outcome"] == "already_processed"


def test_phonepe_webhook_rejects_bad_signature(app, student, menu):
    order = make_order(student, menu)
    raw_bytes, _, _ = make_phonepe_payload(order.order_number, order.total_paise)

    test_client = app.test_client()
    response = test_client.post(
        "/api/payments/webhook/phonepe",
        data=raw_bytes,
        headers={"Content-Type": "application/json", "X-VERIFY": "invalid_hash###1"},
    )
    assert response.status_code == 400
    assert response.get_json()["error"]["code"] == "INVALID_SIGNATURE"


# ==============================================================================
# Admin Canteen Settings Routes
# ==============================================================================

def test_admin_canteen_settings_get_and_patch(app):
    admin_user = make_user("admin_settings@test.com", UserRole.ADMIN)
    admin_client = login_as(app.test_client(), admin_user)

    # GET
    res_get = admin_client.get("/api/admin/canteen/settings")
    assert res_get.status_code == 200
    data = res_get.get_json()
    assert "payment_provider" in data
    assert "cash_enabled" in data

    # PATCH
    update_payload = {
        "payment_provider": "phonepe",
        "merchant_display_name": "New Canteen Name",
        "upi_vpa": "newcanteen@okhdfcbank",
        "cash_enabled": True,
        "cash_max_order_paise": 25000,
    }
    res_patch = admin_client.patch("/api/admin/canteen/settings", json=update_payload)
    assert res_patch.status_code == 200
    updated = res_patch.get_json()
    assert updated["payment_provider"] == "phonepe"
    assert updated["merchant_display_name"] == "New Canteen Name"
    assert updated["upi_vpa"] == "newcanteen@okhdfcbank"
    assert updated["cash_enabled"] is True
    assert updated["cash_max_order_paise"] == 25000


def test_multi_canteen_menu_order_isolation_and_per_vendor_upi_routing(app, student, menu, client):
    from app.models.menu import MenuItem
    from app.services.menu_service import delete_menu_item

    admin_user = make_user("admin_multicanteen@test.com", UserRole.ADMIN)
    admin_client = login_as(app.test_client(), admin_user)

    patch_resp = admin_client.patch(
        "/api/admin/canteen/settings",
        json={
            "canteen_name": "North Block Canteen",
            "merchant_display_name": "North Vendor Pay",
            "upi_vpa": "vendor1@okicici",
            "second_canteen_enabled": True,
            "second_canteen_name": "South Block Cafe",
            "second_merchant_display_name": "South Vendor Pay",
            "second_upi_vpa": "vendor2@oksbi",
        },
    )
    assert patch_resp.status_code == 200

    coffee = MenuItem(
        name="Filter Coffee",
        category="Drinks",
        canteen_id="canteen_2",
        price_paise=2500,
        is_available=True,
        stock_quantity=None,
    )
    db.session.add(coffee)
    db.session.commit()

    menu_resp = client.get("/api/menu")
    assert menu_resp.status_code == 200
    menu_body = menu_resp.get_json()
    canteen_ids = {c["id"] for c in menu_body["canteens"]}
    assert canteen_ids == {"canteen_1", "canteen_2"}

    filtered_resp = client.get("/api/menu?canteen_id=canteen_2")
    assert filtered_resp.status_code == 200
    filtered_items = filtered_resp.get_json()["items"]
    assert len(filtered_items) == 1
    assert filtered_items[0]["name"] == "Filter Coffee"
    assert filtered_items[0]["canteen_name"] == "South Block Cafe"

    mixed_resp = client.post(
        "/api/orders",
        json={
            "items": [
                {"menu_item_id": menu["samosa"].id, "quantity": 1},
                {"menu_item_id": coffee.id, "quantity": 1},
            ],
            "customer_name": "Asha",
            "customer_phone": "+919876543210",
        },
    )
    assert mixed_resp.status_code == 409
    assert mixed_resp.get_json()["error"]["code"] == "MIXED_CANTEEN_ITEMS"

    order_c1, _ = create_order(
        student.id,
        [{"menu_item_id": menu["samosa"].id, "quantity": 2}],
    )
    assert order_c1.canteen_id == "canteen_1"
    upi_c1 = client.post("/api/payments/upi/initiate", json={"order_id": order_c1.id}).get_json()["data"]
    assert upi_c1["upi_vpa"] == "vendor1@okicici"
    assert upi_c1["merchant_display_name"] == "North Vendor Pay"
    assert upi_c1["amount_paise"] == order_c1.total_paise

    order_c2, _ = create_order(
        student.id,
        [{"menu_item_id": coffee.id, "quantity": 4}],
    )
    assert order_c2.canteen_id == "canteen_2"
    assert order_c2.total_paise == 10000
    upi_c2 = client.post("/api/payments/upi/initiate", json={"order_id": order_c2.id}).get_json()["data"]
    assert upi_c2["upi_vpa"] == "vendor2@oksbi"
    assert upi_c2["merchant_display_name"] == "South Vendor Pay"
    assert upi_c2["amount_paise"] == 10000

    # Deleting a menu item cleans up pickup reservation rows without FK failure
    order_c2.order_status = OrderStatus.CANCELLED
    db.session.commit()
    delete_menu_item(coffee.id)
    assert db.session.get(MenuItem, coffee.id) is None


def test_expired_order_releases_stock_and_pickup_places_on_upi_claim(app, student, menu, client):
    from datetime import datetime, timedelta, timezone
    from app.models.menu import MenuItem

    samosa = db.session.get(MenuItem, menu["samosa"].id)
    samosa.stock_quantity = 10
    db.session.commit()

    order = make_order(student, menu, quantity=2)
    db.session.refresh(samosa)
    assert samosa.reserved_quantity == 2

    order.expires_at = datetime.now(timezone.utc) - timedelta(minutes=5)
    db.session.commit()

    resp = client.post(
        "/api/payments/upi/submit-claim",
        json={"order_id": order.id, "utr_number": "123456789012"},
    )
    assert resp.status_code == 409
    assert resp.get_json()["error"]["code"] == "ORDER_EXPIRED"

    db.session.refresh(samosa)
    assert samosa.reserved_quantity == 0



# ==============================================================================
# Multi-Canteen Separate PhonePe Merchant & Webhook Tests
# ==============================================================================

def test_phonepe_webhook_canteen_2_uses_own_salt_and_confirms_order(app, student, menu, client):
    from app.models.menu import MenuItem
    c2_item = MenuItem(
        name="Canteen 2 Dosa",
        category="Meals",
        price_paise=6000,
        stock_quantity=20,
        is_available=True,
        canteen_id="canteen_2",
    )
    db.session.add(c2_item)
    db.session.commit()

    order, _ = create_order(student.id, [{"menu_item_id": c2_item.id, "quantity": 1}])
    assert order.canteen_id == "canteen_2"

    raw_bytes, b64_resp, _ = make_phonepe_payload(order.order_number, order.total_paise, utr="555566667777")
    c2_sig = sign_phonepe(b64_resp, salt_key=app.config["CANTEEN_2_PHONEPE_SALT_KEY"], salt_index="1")

    res = client.post(
        "/api/payments/webhook/phonepe/canteen_2",
        data=raw_bytes,
        headers={"X-VERIFY": c2_sig, "Content-Type": "application/json"},
    )
    assert res.status_code == 200
    assert res.get_json()["data"]["outcome"] == "payment_confirmed"
    assert res.get_json()["data"]["canteen_id"] == "canteen_2"

    reloaded = db.session.get(Order, order.id)
    assert reloaded.payment_status == PaymentStatus.PAID
    assert reloaded.order_status == OrderStatus.RECEIVED
    assert reloaded.utr_number == "555566667777"


def test_phonepe_webhook_blocks_cross_canteen_order_and_wrong_key(app, student, menu, client):
    from app.models.menu import MenuItem
    c2_item = MenuItem(
        name="Canteen 2 Coffee",
        category="Beverages",
        price_paise=2500,
        stock_quantity=20,
        is_available=True,
        canteen_id="canteen_2",
    )
    db.session.add(c2_item)
    db.session.commit()

    c2_order, _ = create_order(student.id, [{"menu_item_id": c2_item.id, "quantity": 1}])
    raw_bytes, b64_resp, _ = make_phonepe_payload(c2_order.order_number, c2_order.total_paise, utr="666677778888")

    # Canteen 1's key signed against Canteen 2's webhook endpoint must fail signature verification
    c1_sig = sign_phonepe(b64_resp, salt_key=app.config["PHONEPE_SALT_KEY"], salt_index="1")
    res_bad_key = client.post(
        "/api/payments/webhook/phonepe/canteen_2",
        data=raw_bytes,
        headers={"X-VERIFY": c1_sig, "Content-Type": "application/json"},
    )
    assert res_bad_key.status_code == 400
    assert res_bad_key.get_json()["error"]["code"] == "INVALID_SIGNATURE"

    # Canteen 1's webhook endpoint cannot confirm a Canteen 2 order
    res_cross = client.post(
        "/api/payments/webhook/phonepe/canteen_1",
        data=raw_bytes,
        headers={"X-VERIFY": c1_sig, "Content-Type": "application/json"},
    )
    assert res_cross.status_code == 409
    assert res_cross.get_json()["error"]["code"] == "CANTEEN_MISMATCH"

    # Invalid canteen slug returns 400
    res_invalid = client.post(
        "/api/payments/webhook/phonepe/canteen_99",
        data=raw_bytes,
        headers={"X-VERIFY": c1_sig, "Content-Type": "application/json"},
    )
    assert res_invalid.status_code == 400
    assert res_invalid.get_json()["error"]["code"] == "INVALID_CANTEEN"


def test_phonepe_status_fallback_uses_canteen_2_credentials(app, student, menu, client, monkeypatch):
    from app.models.menu import MenuItem
    c2_item = MenuItem(
        name="Canteen 2 Idli",
        category="Meals",
        price_paise=4000,
        stock_quantity=20,
        is_available=True,
        canteen_id="canteen_2",
    )
    db.session.add(c2_item)
    db.session.commit()

    c2_order, _ = create_order(student.id, [{"menu_item_id": c2_item.id, "quantity": 1}])
    app.config["CANTEEN_2_PHONEPE_MERCHANT_ID"] = "MERCHANT_C2"
    app.config["CANTEEN_2_PHONEPE_SALT_KEY"] = "c2_secret_salt_key"
    app.config["CANTEEN_2_PHONEPE_SALT_INDEX"] = "2"

    captured = {}

    class DummyResponse:
        status_code = 200
        def json(self):
            return {
                "success": True,
                "code": "PAYMENT_SUCCESS",
                "data": {
                    "merchantId": "MERCHANT_C2",
                    "amount": c2_order.total_paise,
                    "paymentInstrument": {"utr": "777788889999"},
                },
            }

    def fake_get(url, headers=None, timeout=None, allow_redirects=None):
        captured["url"] = url
        captured["headers"] = headers
        return DummyResponse()

    import app.services.upi_payment_service as upi_svc
    monkeypatch.setattr(upi_svc.requests, "get", fake_get)

    res = client.get(f"/api/payments/{c2_order.id}/status")
    assert res.status_code == 200
    assert res.get_json()["data"]["payment_status"] == PaymentStatus.PAID
    assert "/pg/v1/status/MERCHANT_C2/" in captured["url"]
    assert captured["headers"]["X-MERCHANT-ID"] == "MERCHANT_C2"
    assert captured["headers"]["X-VERIFY"].endswith("###2")


# ==============================================================================
# Direct UPI App Return URLs, Idempotent Confirmation & Receipt QR Tests
# ==============================================================================

def test_build_upi_intent_uri_includes_return_url_and_android_intents():
    return_url = "https://trayup.example.com/student/checkout.html?payment_return=1&order_id=42"
    data = build_upi_intent_uri(
        vpa="9036042601@fam",
        merchant_name="TrayUP Canteen",
        amount_paise=4500,
        order_number="TU261205ABCD",
        return_url=return_url,
    )
    assert data["return_url"] == return_url
    assert "url=" in data["upi_uri"]
    assert "bhim://pay?" in data["bhim_uri"]
    intents = data["android_intents"]
    assert "package=com.google.android.apps.nbu.paisa.user" in intents["gpay"]
    assert "package=com.phonepe.app" in intents["phonepe"]
    assert "package=net.one97.paytm" in intents["paytm"]
    assert "S.browser_fallback_url=" in intents["gpay"]
    assert "action=android.intent.action.VIEW" in intents["gpay"]
    assert "tez://upi/pay?" in data["tez_uri"]


def test_submit_upi_claim_is_idempotent_and_issues_receipt_qr_only_after_staff_confirms(app, student, menu, client):
    kitchen_user = make_user("chef_verify@test.com", UserRole.KITCHEN)
    kitchen_client = login_as(app.test_client(), kitchen_user)

    order, _ = create_order(
        student.id,
        [{"menu_item_id": menu["samosa"].id, "quantity": 2}],
    )
    order.customer_name = "Rohan Sharma"
    db.session.commit()

    res1 = client.post("/api/payments/upi/submit-claim", json={
        "order_id": order.id,
        "payment_app": "gpay",
    })
    assert res1.status_code == 200
    data1 = res1.get_json()["data"]
    assert data1["payment_status"] == PaymentStatus.AWAITING_CONFIRMATION
    assert data1["receipt_token"] is None

    # Retrying submit-claim or re-initiating UPI after refresh on awaiting_confirmation succeeds cleanly
    res2 = client.post("/api/payments/upi/submit-claim", json={
        "order_id": order.id,
        "payment_app": "gpay",
    })
    assert res2.status_code == 200
    reinit = client.post("/api/payments/upi/initiate", json={"order_id": order.id})
    assert reinit.status_code == 200
    assert reinit.get_json()["data"]["payment_status"] == PaymentStatus.AWAITING_CONFIRMATION

    # Before staff confirms, no pickup receipt QR is issued
    pre_resp = client.get(f"/api/orders/{order.id}").get_json()["data"]
    assert pre_resp["receipt_token"] is None
    assert pre_resp.get("receipt_qr_svg") is None

    # Staff confirms payment -> receipt QR SVG and JSON payload are immediately issued
    confirm_resp = kitchen_client.post(f"/api/kitchen/orders/{order.id}/confirm-payment", json={"notes": "verified"})
    assert confirm_resp.status_code == 200

    order_resp = client.get(f"/api/orders/{order.id}")
    assert order_resp.status_code == 200
    order_data = order_resp.get_json()["data"]
    assert order_data["receipt_token"].startswith(f"RCPT-{order.id}-")
    assert order_data["receipt_qr_svg"] and "<svg" in order_data["receipt_qr_svg"]
    qr_payload = json.loads(order_data["receipt_qr_payload"])
    assert "utr_id" not in qr_payload
    assert qr_payload["amount_paise"] == order.total_paise
    assert qr_payload["name"] == "Rohan Sharma"
    assert qr_payload["order_number"] == order.order_number
    assert len(qr_payload["items"]) == 1


def test_env_quoted_database_url_and_firebase_console_url_normalize_cleanly():
    from app.config import normalize_database_url, normalize_firebase_database_url

    quoted_db = '"postgresql://user:pass@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres?sslmode=require"'
    normalized_db = normalize_database_url(quoted_db, is_production=False)
    assert normalized_db.startswith("postgresql+psycopg://user:pass@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres")
    assert "sslmode=require" in normalized_db

    console_fb = "https://console.firebase.google.com/project/trayup-b5fd4/database/trayup-b5fd4-default-rtdb/data/~2F"
    assert normalize_firebase_database_url(console_fb) == "https://trayup-b5fd4-default-rtdb.firebaseio.com"


def test_confirm_upi_payment_is_idempotent_and_scanner_accepts_json_receipt_qr(app, student, menu, client):
    from app.services.collection_service import confirm_collection, preview_collection

    kitchen_user = make_user("chef_idem@test.com", UserRole.KITCHEN)
    kitchen_client = login_as(app.test_client(), kitchen_user)

    order = make_order(student, menu, quantity=1)
    client.post("/api/payments/upi/submit-claim", json={"order_id": order.id, "utr_number": "554433221100"})

    # Confirm twice: second call must not fail with 409
    r1 = kitchen_client.post(f"/api/kitchen/orders/{order.id}/confirm-payment", json={"notes": "ok"})
    assert r1.status_code == 200
    r2 = kitchen_client.post(f"/api/kitchen/orders/{order.id}/confirm-payment", json={"notes": "ok"})
    assert r2.status_code == 200

    # Mark ready and scan the full JSON receipt QR payload
    order_row = db.session.get(Order, order.id)
    order_row.order_status = OrderStatus.READY
    db.session.commit()

    order_data = client.get(f"/api/orders/{order.id}").get_json()["data"]
    qr_payload = order_data["receipt_qr_payload"]
    preview = preview_collection(qr_payload)
    assert preview.id == order.id
    collected = confirm_collection(qr_payload, kitchen_user.id)
    assert collected.order_status == OrderStatus.COLLECTED
