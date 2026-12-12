# Pytest automated test suite for test canteen hours and slots.
"""Tests for admin-only canteen open/close control and pickup slot enforcement."""
from datetime import datetime, timedelta, timezone

from app.extensions import db
from app.models.user import User, UserRole
from app.services import canteen_service, pickup_slot_service
from tests.conftest import issue_test_session


def make_user(email, role):
    user = User(name=email.split('@')[0], email=email, role=role)
    user.set_password('StrongPass123!')
    db.session.add(user)
    db.session.commit()
    return user


def login_as(test_client, user):
    with test_client.session_transaction() as sess:
        sess['_user_id'] = str(user.id)
        sess['_fresh'] = True
        sess['sid'] = issue_test_session(user)
    return test_client


def _utc_for_ist(year, month, day, hour, minute):
    """Convert an IST wall-clock timestamp to UTC datetime."""
    ist = timezone(timedelta(hours=5, minutes=30))
    return datetime(year, month, day, hour, minute, tzinfo=ist).astimezone(timezone.utc)


def _create_order_payload(menu_item_id, pickup_slot=None):
    payload = {
        "customer_name": "Asha Student",
        "phone": "9876543210",
        "items": [{"menu_item_id": menu_item_id, "quantity": 1}],
    }
    if pickup_slot is not None:
        payload["pickup_slot"] = pickup_slot
    return payload


def test_canteen_open_close_controlled_solely_by_admin_switch(
    app, student_client, menu, monkeypatch
):
    item_id = menu["samosa"].id
    admin_user = make_user("admin_openclose@test.com", UserRole.ADMIN)
    admin_client = app.test_client()
    login_as(admin_client, admin_user)

    # Even outside reference hours (e.g. 10:30 PM IST on Sunday), orders succeed while admin has canteen OPEN
    monkeypatch.setattr(canteen_service, "utcnow", lambda: _utc_for_ist(2026, 12, 6, 22, 30))
    res_open = student_client.post("/api/orders", json=_create_order_payload(item_id))
    assert res_open.status_code == 201

    # Admin closes the canteen -> orders are immediately blocked with custom message
    close_resp = admin_client.patch(
        "/api/admin/canteen/status",
        json={"is_accepting_orders": False, "closed_message": "Closed by admin for cleaning"},
    )
    assert close_resp.status_code == 200
    assert close_resp.get_json()["is_accepting_orders"] is False

    res_closed = student_client.post("/api/orders", json=_create_order_payload(item_id))
    assert res_closed.status_code == 409
    body = res_closed.get_json()
    assert body["error"]["code"] == "CANTEEN_CLOSED"
    assert "cleaning" in body["message"].lower()

    # Admin reopens the canteen -> orders succeed immediately
    open_resp = admin_client.patch(
        "/api/admin/canteen/status",
        json={"is_accepting_orders": True},
    )
    assert open_resp.status_code == 200
    assert open_resp.get_json()["is_accepting_orders"] is True

    res_reopened = student_client.post("/api/orders", json=_create_order_payload(item_id))
    assert res_reopened.status_code == 201


def test_only_admin_can_open_or_close_canteen(app, student_client):
    kitchen_user = make_user("kitchen_openclose@test.com", UserRole.KITCHEN)
    kitchen_client = app.test_client()
    login_as(kitchen_client, kitchen_user)

    for non_admin in (student_client, kitchen_client):
        r1 = non_admin.patch("/api/admin/canteen/status", json={"is_accepting_orders": False})
        assert r1.status_code == 403
        r2 = non_admin.patch("/api/admin/canteen/settings", json={"is_accepting_orders": False})
        assert r2.status_code == 403


def test_past_and_out_of_hours_pickup_slots_rejected(
    student_client, menu, monkeypatch
):
    item_id = menu["samosa"].id

    # Tuesday, 1 Dec 2026, 10:20 AM IST
    monkeypatch.setattr(canteen_service, "utcnow", lambda: _utc_for_ist(2026, 12, 1, 10, 20))

    # Past slot (08:00 - 08:15)
    res_past = student_client.post(
        "/api/orders", json=_create_order_payload(item_id, pickup_slot="08:00 - 08:15")
    )
    assert res_past.status_code == 400
    assert res_past.get_json()["error"]["code"] == "INVALID_PICKUP_SLOT"

    # Out-of-hours slot (17:00 - 17:15)
    res_after = student_client.post(
        "/api/orders", json=_create_order_payload(item_id, pickup_slot="17:00 - 17:15")
    )
    assert res_after.status_code == 400
    assert res_after.get_json()["error"]["code"] == "INVALID_PICKUP_SLOT"

    # Valid upcoming slot (12:30 - 12:45)
    res_ok = student_client.post(
        "/api/orders", json=_create_order_payload(item_id, pickup_slot="12:30 - 12:45")
    )
    assert res_ok.status_code == 201, res_ok.get_json()


def test_list_pickup_slots_filters_past_slots_and_hides_when_admin_closes(app, monkeypatch):
    with app.app_context():
        # Open on Tuesday 10:20 AM IST -> only slots starting strictly after 10:20 (first is 10:30 - 10:45)
        monkeypatch.setattr(canteen_service, "utcnow", lambda: _utc_for_ist(2026, 12, 1, 10, 20))
        open_data = pickup_slot_service.list_pickup_slots()
        assert open_data["is_open"] is True
        assert open_data["slots"]
        assert open_data["slots"][0]["slot"] == "10:30 - 10:45"
        assert open_data["slots"][-1]["slot"] == "16:45 - 17:00"
        assert all(s["slot"] > "10:20" for s in open_data["slots"])

        # Admin closes canteen -> empty slots regardless of time of day
        canteen_service.update_status({"is_accepting_orders": False, "closed_message": "Closed"})
        closed_data = pickup_slot_service.list_pickup_slots()
        assert closed_data["is_open"] is False
        assert closed_data["slots"] == []


def test_fake_slot_tag_in_instructions_is_stripped():
    assert pickup_slot_service.encode_instructions_with_slot("[Slot: 12:30 - 12:45] no onions", None) == "no onions"
    assert pickup_slot_service.encode_instructions_with_slot("[slot: 09:00 - 09:15]", None) is None
    assert (
        pickup_slot_service.encode_instructions_with_slot("[Slot: 09:00 - 09:15] less spicy", "12:30 - 12:45")
        == "[Slot: 12:30 - 12:45] less spicy"
    )


def test_yesterday_slot_orders_do_not_reduce_today_capacity(app, student_client, menu, monkeypatch):
    from datetime import timedelta
    from app.models.order import Order, OrderStatus, PaymentStatus

    ist = timezone(timedelta(hours=5, minutes=30))
    today_ist = datetime(2026, 4, 14, 10, 0, tzinfo=ist)
    monkeypatch.setattr(pickup_slot_service, "_canteen_now", lambda: today_ist)
    app.config["PICKUP_SLOT_CAPACITY"] = 1

    with app.app_context():
        item_id = menu['samosa'].id
        yesterday_utc = datetime(2026, 4, 13, 12, 0, tzinfo=timezone.utc)
        old_order = Order(
            order_number="TU-YESTERDAY-SLOT",
            canteen_id="canteen_1",
            student_id=1,
            idempotency_key="yesterday-slot-key",
            expires_at=yesterday_utc + timedelta(minutes=15),
            subtotal_paise=4000,
            total_paise=4000,
            payment_status=PaymentStatus.PAID,
            order_status=OrderStatus.COLLECTED,
            tracking_token_hash="h" * 64,
            request_fingerprint="f" * 64,
            customer_name="Old Student",
            customer_phone="9876543210",
            instructions="[Slot: 12:30 - 12:45] yesterday",
            created_at=yesterday_utc,
        )
        db.session.add(old_order)
        db.session.commit()

        counts = pickup_slot_service._active_slot_counts_today()
        assert counts.get("12:30 - 12:45", 0) == 0

    res = student_client.post(
        "/api/orders",
        json=_create_order_payload(item_id, pickup_slot="12:30 - 12:45"),
    )
    assert res.status_code == 201


def test_independent_admin_toggles_for_ordering_payments_and_games(app, student_client, menu):
    with app.app_context():
        admin = make_user("admin-toggles@test.com", UserRole.ADMIN)
        kitchen = make_user("kitchen-toggles@test.com", UserRole.KITCHEN)
        samosa_id = menu["samosa"].id
        tea_id = menu["tea"].id
        admin_client = login_as(app.test_client(), admin)
        kitchen_client = login_as(app.test_client(), kitchen)

    # Create two orders while everything is ON: one stays unpaid, one is paid
    unpaid_res = student_client.post("/api/orders", json=_create_order_payload(samosa_id))
    assert unpaid_res.status_code == 201
    unpaid_id = unpaid_res.get_json()["data"]["id"]

    paid_res = student_client.post("/api/orders", json=_create_order_payload(tea_id))
    assert paid_res.status_code == 201
    paid_id = paid_res.get_json()["data"]["id"]
    pay_done = student_client.post("/api/payments/sandbox/complete", json={"order_id": paid_id})
    assert pay_done.status_code == 200

    # 1. Turn OFF payments only -> blocks UPI initiate & UTR claim, while ordering & games stay ON
    res = admin_client.patch("/api/admin/canteen/status", json={"payments_enabled": False})
    assert res.status_code == 200
    assert res.get_json()["payments_enabled"] is False
    assert res.get_json()["is_accepting_orders"] is True

    init_blocked = student_client.post("/api/payments/upi/initiate", json={"order_id": unpaid_id})
    assert init_blocked.status_code == 409
    assert init_blocked.get_json()["error"]["code"] == "PAYMENTS_DISABLED"

    claim_blocked = student_client.post(
        "/api/payments/upi/submit-claim",
        json={"order_id": unpaid_id, "utr_number": "123456789012", "payment_app": "gpay"},
    )
    assert claim_blocked.status_code == 409
    assert claim_blocked.get_json()["error"]["code"] == "PAYMENTS_DISABLED"

    # Re-enable payments, turn OFF games only -> blocks games, while ordering stays ON
    assert admin_client.patch(
        "/api/admin/canteen/status", json={"payments_enabled": True, "games_enabled": False}
    ).status_code == 200
    game_blocked = student_client.post(
        "/api/games/sessions",
        json={"game_type": "order_memory"},
        headers={"Origin": "http://localhost"},
    )
    assert game_blocked.status_code == 403
    assert game_blocked.get_json()["error"]["code"] == "GAMES_DISABLED"

    # 2. Turn OFF Master Ordering -> stops ordering, payments, and games
    assert admin_client.patch(
        "/api/admin/canteen/status",
        json={"is_accepting_orders": False, "games_enabled": True, "closed_message": "Closed for break"},
    ).status_code == 200

    assert student_client.post("/api/orders", json=_create_order_payload(samosa_id)).status_code == 409
    pay_closed = student_client.post("/api/payments/upi/initiate", json={"order_id": unpaid_id})
    assert pay_closed.status_code == 409
    assert pay_closed.get_json()["error"]["code"] == "CANTEEN_CLOSED"
    game_closed = student_client.post(
        "/api/games/sessions",
        json={"game_type": "order_memory"},
        headers={"Origin": "http://localhost"},
    )
    assert game_closed.status_code == 403
    assert game_closed.get_json()["error"]["code"] == "CANTEEN_CLOSED"

    # Already-paid order still moves through kitchen to READY so the student receives their food!
    prep_res = kitchen_client.patch(f"/api/kitchen/orders/{paid_id}/status", json={"status": "PREPARING"})
    assert prep_res.status_code == 200
    ready_res = kitchen_client.patch(f"/api/kitchen/orders/{paid_id}/status", json={"status": "READY"})
    assert ready_res.status_code == 200
