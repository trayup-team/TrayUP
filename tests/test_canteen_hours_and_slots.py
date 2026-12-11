"""Tests for IST canteen opening hours, Sunday closure, and pickup slot enforcement."""
from datetime import datetime, timedelta, timezone

from app.services import canteen_service, pickup_slot_service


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


def test_orders_blocked_before_opening_and_at_closing(
    student_client, menu, monkeypatch
):
    item_id = menu["samosa"].id

    # Tuesday 07:55 AM IST -> before 08:00 opening
    monkeypatch.setattr(canteen_service, "utcnow", lambda: _utc_for_ist(2026, 12, 1, 7, 55))
    res_early = student_client.post("/api/orders", json=_create_order_payload(item_id))
    assert res_early.status_code == 409
    assert res_early.get_json()["error"]["code"] == "CANTEEN_CLOSED"

    # Tuesday 05:00 PM IST -> right at default 17:00 closing
    monkeypatch.setattr(canteen_service, "utcnow", lambda: _utc_for_ist(2026, 12, 1, 17, 0))
    res_close = student_client.post("/api/orders", json=_create_order_payload(item_id))
    assert res_close.status_code == 409
    assert res_close.get_json()["error"]["code"] == "CANTEEN_CLOSED"

    # Tuesday 05:15 PM IST -> after closing
    monkeypatch.setattr(canteen_service, "utcnow", lambda: _utc_for_ist(2026, 12, 1, 17, 15))
    res_late = student_client.post("/api/orders", json=_create_order_payload(item_id))
    assert res_late.status_code == 409
    assert res_late.get_json()["error"]["code"] == "CANTEEN_CLOSED"


def test_orders_blocked_on_sunday_even_during_daytime(
    student_client, menu, monkeypatch
):
    item_id = menu["samosa"].id

    # Sunday, 6 Dec 2026, 11:00 AM IST
    monkeypatch.setattr(canteen_service, "utcnow", lambda: _utc_for_ist(2026, 12, 6, 11, 0))
    res = student_client.post("/api/orders", json=_create_order_payload(item_id))
    assert res.status_code == 409
    body = res.get_json()
    assert body["error"]["code"] == "CANTEEN_CLOSED"
    assert "sunday" in body["message"].lower()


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


def test_list_pickup_slots_filters_past_slots_and_hides_when_closed(app, monkeypatch):
    with app.app_context():
        # Open on Tuesday 10:20 AM IST -> only slots starting strictly after 10:20 (first is 10:30 - 10:45)
        monkeypatch.setattr(canteen_service, "utcnow", lambda: _utc_for_ist(2026, 12, 1, 10, 20))
        open_data = pickup_slot_service.list_pickup_slots()
        assert open_data["is_open"] is True
        assert open_data["slots"]
        assert open_data["slots"][0]["slot"] == "10:30 - 10:45"
        assert open_data["slots"][-1]["slot"] == "16:45 - 17:00"
        assert all(s["slot"] > "10:20" for s in open_data["slots"])

        # Closed on Sunday 11:00 AM IST -> empty slots
        monkeypatch.setattr(canteen_service, "utcnow", lambda: _utc_for_ist(2026, 12, 6, 11, 0))
        sun_data = pickup_slot_service.list_pickup_slots()
        assert sun_data["is_open"] is False
        assert sun_data["slots"] == []

        # Closed after 5:00 PM IST -> empty slots
        monkeypatch.setattr(canteen_service, "utcnow", lambda: _utc_for_ist(2026, 12, 1, 17, 10))
        eve_data = pickup_slot_service.list_pickup_slots()
        assert eve_data["is_open"] is False
        assert eve_data["slots"] == []


def test_admin_hours_update_applies_immediately(app, student_client, menu, monkeypatch):
    item_id = menu["samosa"].id

    # At 16:30 IST, default 08:00-17:00 is open
    monkeypatch.setattr(canteen_service, "utcnow", lambda: _utc_for_ist(2026, 12, 1, 16, 30))
    ok_before = student_client.post("/api/orders", json=_create_order_payload(item_id))
    assert ok_before.status_code == 201

    # Admin moves closing time to 16:00 -> cache is invalidated immediately
    with app.app_context():
        canteen_service.update_details({"opens_at": "08:00", "closes_at": "16:00"})

    blocked_after = student_client.post("/api/orders", json=_create_order_payload(item_id))
    assert blocked_after.status_code == 409
    assert blocked_after.get_json()["error"]["code"] == "CANTEEN_CLOSED"
