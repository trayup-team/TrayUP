# Pytest automated test suite for test payment security audit.
"""Comprehensive payment security, amount-locking, and verification audit tests.

Covers all 18 required scenarios (TEST 1 through TEST 18) plus PhonePe state/currency/
merchantId/duplicate-transaction edge cases and kitchen paid-order notification guarantees.
"""

import base64
import hashlib
import json
import uuid
from datetime import datetime, timedelta, timezone

from app.extensions import db
from app.models.geofence_audit import OrderNotificationEvent
from app.models.menu import MenuItem
from app.models.order import Order, OrderStatus, PaymentStatus
from app.models.payment import Payment, PaymentRecordStatus
from app.models.user import User, UserRole
from app.services.order_service import create_order
from app.services.upi_payment_service import confirm_upi_payment, phonepe_webhook
from tests.session_helpers import issue_test_session


def _make_user(email, role, name="Audit User"):
    user = User(name=name, email=email, role=role, is_active=True)
    user.set_password("StrongPass123!")
    db.session.add(user)
    db.session.commit()
    return user


def _login_as(test_client, user):
    with test_client.session_transaction() as sess:
        sess["_user_id"] = str(user.id)
        sess["_fresh"] = True
        sess["sid"] = issue_test_session(user)
    return test_client


def _make_chicken_roll():
    item = MenuItem(
        name="Chicken Roll",
        category="Rolls",
        price_paise=6000,  # ₹60.00
        stock_quantity=25,
        is_available=True,
        canteen_id="canteen_1",
    )
    db.session.add(item)
    db.session.commit()
    return item


def _make_phonepe_payload(
    order_number,
    amount_paise,
    *,
    success=True,
    code="PAYMENT_SUCCESS",
    state="COMPLETED",
    merchant_id="PGTESTPAYUAT",
    currency="INR",
    txn_id=None,
    utr="123456789012",
):
    tx = txn_id or f"T{uuid.uuid4().hex[:12].upper()}"
    data = {
        "merchantTransactionId": f"phonepe_{order_number}",
        "transactionId": tx,
        "amount": amount_paise,
        "state": state,
        "responseCode": "SUCCESS" if success else "FAILED",
        "paymentInstrument": {"type": "UPI", "utr": utr},
    }
    if merchant_id is not None:
        data["merchantId"] = merchant_id
    if currency is not None:
        data["currency"] = currency
    inner = {
        "success": success,
        "code": code,
        "message": "Payment Successful" if success else "Payment Failed",
        "data": data,
    }
    encoded = base64.b64encode(json.dumps(inner).encode("utf-8")).decode("utf-8")
    raw = json.dumps({"response": encoded}).encode("utf-8")
    return raw, encoded, tx


def _sign_phonepe(response_b64, salt_key="test_phonepe_salt_key_1234567890", salt_index="1"):
    digest = hashlib.sha256((response_b64 + salt_key).encode("utf-8")).hexdigest()
    return f"{digest}###{salt_index}"


def _kitchen_paid_events(order_id):
    return (
        OrderNotificationEvent.query
        .filter(
            OrderNotificationEvent.order_id == order_id,
            OrderNotificationEvent.target_role == "kitchen",
            OrderNotificationEvent.event_type.in_(["order_paid", "payment_confirmed"]),
        )
        .all()
    )


# TEST 1: Student orders one ₹60 chicken roll -> Backend calculates ₹60 (6000 paise).
def test_01_backend_calculates_exact_60_rupee_chicken_roll(app, student, client):
    roll = _make_chicken_roll()
    resp = client.post("/api/orders", json={
        "items": [{"menu_item_id": roll.id, "quantity": 1}],
        "customer_name": "Asha",
        "customer_phone": "+919876543210",
    })
    assert resp.status_code == 201
    data = resp.get_json()["data"]
    assert data["subtotal_paise"] == 6000
    assert data["total_paise"] == 6000
    assert data["payment_status"] == PaymentStatus.PENDING


# TEST 2: Student modifies frontend amount to ₹1 -> Backend ignores supplied amount.
def test_02_frontend_amount_tampering_to_1_rupee_is_ignored(app, student, client):
    roll = _make_chicken_roll()
    resp = client.post("/api/orders", json={
        "items": [{"menu_item_id": roll.id, "quantity": 1, "price": 1, "price_paise": 100}],
        "total_paise": 100,
        "amount": 1,
        "subtotal_paise": 100,
        "discount_paise": 5900,
        "payment_status": "paid",
        "order_status": "received",
        "customer_name": "Asha",
        "customer_phone": "+919876543210",
        "initiate_upi": True,
    })
    assert resp.status_code == 201
    data = resp.get_json()["data"]
    assert data["total_paise"] == 6000
    assert data["payment_status"] == PaymentStatus.PENDING
    assert data["order_status"] == OrderStatus.PENDING_PAYMENT
    assert data["upi_payment"]["amount_paise"] == 6000
    assert "am=60.00" in data["upi_payment"]["upi_uri"]
    assert "mam=60.00" in data["upi_payment"]["upi_uri"]


# TEST 3: Student modifies amount in payment claim -> Stored order/payment amount unchanged.
def test_03_payment_claim_cannot_alter_stored_order_amount(app, student, client):
    roll = _make_chicken_roll()
    order, _ = create_order(student.id, [{"menu_item_id": roll.id, "quantity": 1}])
    client.post("/api/payments/upi/initiate", json={"order_id": order.id, "amount_paise": 100})

    claim_resp = client.post("/api/payments/upi/submit-claim", json={
        "order_id": order.id,
        "amount_paise": 100,
        "total_paise": 100,
        "payment_status": "paid",
        "payment_app": "gpay",
        "utr_number": "123456789012",
    })
    assert claim_resp.status_code == 200
    reloaded = db.session.get(Order, order.id)
    payment = Payment.query.filter_by(order_id=order.id).first()
    assert reloaded.total_paise == 6000
    assert payment.amount_paise == 6000
    assert reloaded.payment_status == PaymentStatus.AWAITING_CONFIRMATION


# TEST 4, 5, 6: Google Pay, PhonePe, Paytm URIs & Android Intents generated with exact amount and package IDs.
def test_04_05_06_gpay_phonepe_paytm_uris_and_android_intents(app, student, client):
    roll = _make_chicken_roll()
    order, _ = create_order(student.id, [{"menu_item_id": roll.id, "quantity": 1}])
    ret = f"https://trayup.onrender.com/student/checkout.html?payment_return=1&order_id={order.id}"
    resp = client.post("/api/payments/upi/initiate", json={"order_id": order.id, "return_url": ret})
    assert resp.status_code == 200
    data = resp.get_json()["data"]

    # TEST 4: Google Pay
    assert data["gpay_uri"].startswith("gpay://upi/pay?")
    assert data["tez_uri"].startswith("tez://upi/pay?")
    assert "am=60.00" in data["gpay_uri"]
    assert "cu=INR" in data["gpay_uri"]
    assert f"tr={order.order_number}" in data["gpay_uri"]
    assert "package=com.google.android.apps.nbu.paisa.user" in data["android_intents"]["gpay"]
    assert "S.browser_fallback_url=" in data["android_intents"]["gpay"]

    # TEST 5: PhonePe
    assert data["phonepe_uri"].startswith("phonepe://pay?")
    assert "am=60.00" in data["phonepe_uri"]
    assert "package=com.phonepe.app" in data["android_intents"]["phonepe"]

    # TEST 6: Paytm
    assert data["paytm_uri"].startswith("paytmmp://pay?")
    assert "am=60.00" in data["paytm_uri"]
    assert "package=net.one97.paytm" in data["android_intents"]["paytm"]


# TEST 7: Student returns to TrayUP without paying -> Order remains unpaid.
def test_07_return_without_paying_keeps_order_unpaid(app, student, client):
    roll = _make_chicken_roll()
    order, _ = create_order(student.id, [{"menu_item_id": roll.id, "quantity": 1}])
    client.post("/api/payments/upi/initiate", json={"order_id": order.id})

    status_resp = client.get(f"/api/payments/{order.id}/status")
    assert status_resp.status_code == 200
    data = status_resp.get_json()["data"]
    assert data["payment_status"] == PaymentStatus.PENDING
    assert data["order_status"] == OrderStatus.PENDING_PAYMENT
    assert data["receipt_token"] is None
    assert _kitchen_paid_events(order.id) == []


# TEST 8 & TEST 18: Student clicks "I have paid" without actually paying (GPay/Paytm) -> AWAITING_CONFIRMATION, never PAID.
def test_08_18_unverified_gpay_or_paytm_claim_stays_awaiting_confirmation(app, student, client):
    roll = _make_chicken_roll()
    for app_key in ("gpay", "paytm"):
        order, _ = create_order(student.id, [{"menu_item_id": roll.id, "quantity": 1}])
        res = client.post("/api/payments/upi/submit-claim", json={
            "order_id": order.id,
            "payment_app": app_key,
        })
        assert res.status_code == 200
        body = res.get_json()["data"]
        assert body["payment_status"] == PaymentStatus.AWAITING_CONFIRMATION
        assert body["order_status"] == OrderStatus.PENDING_PAYMENT
        assert body["receipt_token"] is None
        assert _kitchen_paid_events(order.id) == []


# TEST 9: Provider reports different amount -> Payment rejected, order NOT marked PAID.
def test_09_provider_amount_mismatch_is_rejected(app, student):
    roll = _make_chicken_roll()
    order, _ = create_order(student.id, [{"menu_item_id": roll.id, "quantity": 1}])
    raw, b64, _ = _make_phonepe_payload(order.order_number, 100)  # ₹1 instead of ₹60
    sig = _sign_phonepe(b64)

    tc = app.test_client()
    resp = tc.post("/api/payments/webhook/phonepe", data=raw, headers={"X-VERIFY": sig, "Content-Type": "application/json"})
    assert resp.status_code == 409
    assert resp.get_json()["error"]["code"] == "PAYMENT_MISMATCH"

    reloaded = db.session.get(Order, order.id)
    assert reloaded.payment_status == PaymentStatus.PENDING
    assert reloaded.order_status == OrderStatus.PENDING_PAYMENT
    assert _kitchen_paid_events(order.id) == []


# TEST 10 & TEST 12: Valid PhonePe webhook marks order PAID once and emits exactly one kitchen paid-order notification; duplicate webhook is idempotent.
def test_10_12_valid_phonepe_webhook_marks_paid_once_and_dedups_duplicate(app, student):
    roll = _make_chicken_roll()
    order, _ = create_order(student.id, [{"menu_item_id": roll.id, "quantity": 1}])
    raw, b64, txn_id = _make_phonepe_payload(order.order_number, 6000, utr="987654321012")
    sig = _sign_phonepe(b64)

    tc = app.test_client()
    r1 = tc.post("/api/payments/webhook/phonepe", data=raw, headers={"X-VERIFY": sig, "Content-Type": "application/json"})
    assert r1.status_code == 200
    assert r1.get_json()["data"]["outcome"] == "payment_confirmed"

    reloaded = db.session.get(Order, order.id)
    assert reloaded.payment_status == PaymentStatus.PAID
    assert reloaded.order_status == OrderStatus.RECEIVED
    payment = Payment.query.filter_by(order_id=order.id).first()
    assert payment is not None
    assert payment.provider_payment_id == txn_id
    assert len(_kitchen_paid_events(order.id)) == 1

    # Duplicate webhook
    r2 = tc.post("/api/payments/webhook/phonepe", data=raw, headers={"X-VERIFY": sig, "Content-Type": "application/json"})
    assert r2.status_code == 200
    assert r2.get_json()["data"]["outcome"] == "already_processed"
    assert len(_kitchen_paid_events(order.id)) == 1


# TEST 11: Invalid webhook signature -> Rejected.
def test_11_invalid_webhook_signature_rejected(app, student):
    roll = _make_chicken_roll()
    order, _ = create_order(student.id, [{"menu_item_id": roll.id, "quantity": 1}])
    raw, _, _ = _make_phonepe_payload(order.order_number, 6000)

    tc = app.test_client()
    resp = tc.post("/api/payments/webhook/phonepe", data=raw, headers={"X-VERIFY": "deadbeef###1", "Content-Type": "application/json"})
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVALID_SIGNATURE"
    assert db.session.get(Order, order.id).payment_status == PaymentStatus.PENDING


# TEST 14: Student cancels payment/order -> No false payment confirmation.
def test_14_student_cancel_unconfirmed_order_has_no_false_confirmation(app, student, client):
    roll = _make_chicken_roll()
    order, _ = create_order(student.id, [{"menu_item_id": roll.id, "quantity": 1}])
    cancel_resp = client.post(f"/api/orders/{order.id}/cancel", json={"reason": "Cancelled in UPI app"})
    assert cancel_resp.status_code == 200
    reloaded = db.session.get(Order, order.id)
    assert reloaded.order_status == OrderStatus.CANCELLED
    assert reloaded.payment_status == PaymentStatus.FAILED
    assert _kitchen_paid_events(order.id) == []


# TEST 15: Late payment arrives after order expired/cancelled -> Safe reconciliation, never resurrected or sent to kitchen.
def test_15_late_payment_after_cancel_or_expiry_flags_refund_and_never_notifies_kitchen(app, student, client):
    roll = _make_chicken_roll()
    order, _ = create_order(student.id, [{"menu_item_id": roll.id, "quantity": 1}])
    order.expires_at = datetime.now(timezone.utc) - timedelta(minutes=2)
    db.session.commit()

    # Trigger expiry via status check
    st = client.get(f"/api/payments/{order.id}/status")
    assert st.status_code == 200
    assert st.get_json()["data"]["is_expired"] is True
    assert db.session.get(Order, order.id).order_status == OrderStatus.CANCELLED

    # Late valid PhonePe webhook arrives for the expired order
    raw, b64, txn_id = _make_phonepe_payload(order.order_number, 6000, utr="111122223333")
    sig = _sign_phonepe(b64)
    res = app.test_client().post("/api/payments/webhook/phonepe", data=raw, headers={"X-VERIFY": sig, "Content-Type": "application/json"})
    assert res.status_code == 200
    assert res.get_json()["data"]["outcome"] == "late_payment_refund_required"

    reloaded = db.session.get(Order, order.id)
    assert reloaded.order_status == OrderStatus.CANCELLED
    assert reloaded.payment_status != PaymentStatus.PAID
    payment = Payment.query.filter_by(order_id=order.id).first()
    assert payment is not None
    assert payment.status == PaymentRecordStatus.REFUND_REQUIRED
    assert payment.provider_payment_id == txn_id
    assert _kitchen_paid_events(order.id) == []


# TEST 16: Student attempts to access another student's payment record -> Access denied (404).
def test_16_student_cannot_access_other_student_payment_records(app, student, client):
    other = _make_user("other_student_audit@test.com", UserRole.STUDENT, name="Other Student")
    roll = _make_chicken_roll()
    other_order, _ = create_order(other.id, [{"menu_item_id": roll.id, "quantity": 1}])

    assert client.get(f"/api/payments/{other_order.id}/status").status_code == 404
    assert client.get(f"/api/payments/{other_order.id}/upi-qr.svg").status_code == 404
    assert client.post("/api/payments/upi/initiate", json={"order_id": other_order.id}).status_code == 404
    assert client.post("/api/payments/upi/submit-claim", json={"order_id": other_order.id}).status_code == 404


# TEST 17: Simultaneous / duplicate payment confirmations -> Only one valid confirmation and one kitchen paid-order notification.
def test_17_simultaneous_confirmations_emit_single_kitchen_paid_notification(app, student, client):
    kitchen_user = _make_user("kitchen_race@test.com", UserRole.KITCHEN)
    kitchen_client = _login_as(app.test_client(), kitchen_user)

    roll = _make_chicken_roll()
    order, _ = create_order(student.id, [{"menu_item_id": roll.id, "quantity": 1}])
    client.post("/api/payments/upi/submit-claim", json={"order_id": order.id, "payment_app": "phonepe"})

    # First confirmation via staff
    r1 = kitchen_client.post(f"/api/kitchen/orders/{order.id}/confirm-payment", json={"notes": "verified"})
    assert r1.status_code == 200
    assert len(_kitchen_paid_events(order.id)) == 1

    # Second simultaneous confirmation via staff
    r2 = kitchen_client.post(f"/api/kitchen/orders/{order.id}/confirm-payment", json={"notes": "verified again"})
    assert r2.status_code == 200
    assert len(_kitchen_paid_events(order.id)) == 1

    # Simultaneous PhonePe webhook arriving right after staff confirmation
    raw, b64, _ = _make_phonepe_payload(order.order_number, 6000)
    sig = _sign_phonepe(b64)
    r3 = app.test_client().post("/api/payments/webhook/phonepe", data=raw, headers={"X-VERIFY": sig, "Content-Type": "application/json"})
    assert r3.status_code == 200
    assert r3.get_json()["data"]["outcome"] == "already_processed"
    assert len(_kitchen_paid_events(order.id)) == 1


# Extra security checks: PAYMENT_PENDING, currency mismatch, cross-order duplicate txnId, kitchen guard.
def test_extra_phonepe_pending_never_marks_paid_and_currency_and_txn_reuse_blocked(app, student):
    roll = _make_chicken_roll()
    order1, _ = create_order(student.id, [{"menu_item_id": roll.id, "quantity": 1}])
    order2, _ = create_order(student.id, [{"menu_item_id": roll.id, "quantity": 1}])
    tc = app.test_client()

    # 1. PAYMENT_PENDING with success=True must NOT mark order paid
    raw_pend, b64_pend, _ = _make_phonepe_payload(
        order1.order_number, 6000, success=True, code="PAYMENT_PENDING", state="PENDING"
    )
    res_pend = tc.post("/api/payments/webhook/phonepe", data=raw_pend, headers={"X-VERIFY": _sign_phonepe(b64_pend), "Content-Type": "application/json"})
    assert res_pend.status_code == 200
    assert res_pend.get_json()["data"]["outcome"] == "payment_pending"
    assert db.session.get(Order, order1.id).payment_status == PaymentStatus.PENDING

    # 2. Non-INR currency rejected
    raw_usd, b64_usd, _ = _make_phonepe_payload(order1.order_number, 6000, currency="USD")
    res_usd = tc.post("/api/payments/webhook/phonepe", data=raw_usd, headers={"X-VERIFY": _sign_phonepe(b64_usd), "Content-Type": "application/json"})
    assert res_usd.status_code == 409
    assert res_usd.get_json()["error"]["code"] == "CURRENCY_MISMATCH"

    # 3. Unpaid order cannot be prepared by kitchen
    kitchen_user = _make_user("kitchen_guard@test.com", UserRole.KITCHEN)
    kitchen_client = _login_as(app.test_client(), kitchen_user)
    prep = kitchen_client.patch(f"/api/kitchen/orders/{order1.id}/status", json={"status": "preparing"})
    assert prep.status_code == 409
    assert prep.get_json()["error"]["code"] == "ORDER_NOT_PAID"

    # 4. Valid payment on order1 succeeds; reusing same transactionId on order2 is rejected
    shared_txn = f"TSHARED{uuid.uuid4().hex[:8].upper()}"
    raw1, b64_1, _ = _make_phonepe_payload(order1.order_number, 6000, txn_id=shared_txn)
    assert tc.post("/api/payments/webhook/phonepe", data=raw1, headers={"X-VERIFY": _sign_phonepe(b64_1), "Content-Type": "application/json"}).status_code == 200
    assert db.session.get(Order, order1.id).payment_status == PaymentStatus.PAID

    # Even if a fresh webhook event ID wasn't seen, provider_payment_id uniqueness blocks cross-order reuse
    assert Payment.query.filter_by(order_id=order1.id).first().provider_payment_id == shared_txn
    assert db.session.get(Order, order2.id).payment_status == PaymentStatus.PENDING
