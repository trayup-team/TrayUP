# Pytest automated test suite for test realtime notifications.
"""Tests for real-time kitchen & student WebSocket broker, durable events, role isolation, and reconciliation."""

import json

from app.extensions import db
from app.models.geofence_audit import OrderNotificationEvent
from app.models.menu import MenuItem
from app.models.order import Order, OrderStatus, PaymentStatus
from app.models.user import User, UserRole
from app.services.realtime_service import (
    publish_order_event,
    register_kitchen_socket,
    register_student_socket,
    unregister_kitchen_socket,
    unregister_student_socket,
)
from tests.session_helpers import issue_test_session


def _login_as(client, user, mfa_verified=False):
    with client.session_transaction() as sess:
        sess["_user_id"] = str(user.id)
        sess["_fresh"] = True
        sess["sid"] = issue_test_session(user)
        if mfa_verified:
            sess["mfa_verified"] = True


class _FakeSocket:
    def __init__(self):
        self.messages = []

    def send(self, msg):
        self.messages.append(json.loads(msg))


def test_realtime_event_persistence_broadcast_and_role_isolation(app):
    s1 = User(name="Student One", email="rt-s1@test.com", role=UserRole.STUDENT, is_active=True)
    s2 = User(name="Student Two", email="rt-s2@test.com", role=UserRole.STUDENT, is_active=True)
    kitchen = User(name="Kitchen Staff", email="rt-kitchen@test.com", role=UserRole.KITCHEN, is_active=True)
    item = MenuItem(name="Filter Coffee", category="Drinks", price_paise=3000, is_available=True)
    s1.set_password("StrongPass123!")
    s2.set_password("StrongPass123!")
    kitchen.set_password("StrongPass123!")
    db.session.add_all([s1, s2, kitchen, item])
    db.session.commit()

    order = Order(
        order_number="TU-RT-101",
        canteen_id="canteen_2",
        student_id=s1.id,
        customer_name=s1.name,
        subtotal_paise=3000,
        total_paise=3000,
        payment_status=PaymentStatus.PAID,
        order_status=OrderStatus.RECEIVED,
    )
    db.session.add(order)
    db.session.commit()

    k_ws = _FakeSocket()
    s1_ws = _FakeSocket()
    s2_ws = _FakeSocket()
    register_kitchen_socket(k_ws)
    register_student_socket(s1.id, s1_ws)
    register_student_socket(s2.id, s2_ws)
    try:
        events = publish_order_event(order, "payment_confirmed", notify_kitchen=True, notify_student=True)
        assert len(events) == 2
        assert OrderNotificationEvent.query.count() == 2

        # Kitchen receives the event; s1 receives its own event; s2 receives NOTHING
        assert len(k_ws.messages) == 1
        assert k_ws.messages[0]["type"] == "payment_confirmed"
        assert k_ws.messages[0]["data"]["order_number"] == "TU-RT-101"

        assert len(s1_ws.messages) == 1
        assert s1_ws.messages[0]["data"]["order_number"] == "TU-RT-101"

        assert len(s2_ws.messages) == 0
    finally:
        unregister_kitchen_socket(k_ws)
        unregister_student_socket(s1.id, s1_ws)
        unregister_student_socket(s2.id, s2_ws)

    # Missed-event reconciliation via HTTP API with strict role isolation
    kc = app.test_client()
    _login_as(kc, kitchen)
    k_res = kc.get("/api/realtime/kitchen/events?since_id=0")
    assert k_res.status_code == 200
    k_events = k_res.get_json()["data"]["events"]
    assert len(k_events) == 1
    assert k_events[0]["data"]["order_number"] == "TU-RT-101"

    # Incremental reconciliation since last_id returns empty list (no duplicates)
    last_id = k_res.get_json()["data"]["last_id"]
    k_res2 = kc.get(f"/api/realtime/kitchen/events?since_id={last_id}")
    assert k_res2.status_code == 200
    assert k_res2.get_json()["data"]["events"] == []

    # Kitchen cannot read student order events
    assert kc.get("/api/realtime/orders/events").status_code == 403

    # Student 1 sees their own event; cannot read kitchen events
    c1 = app.test_client()
    _login_as(c1, s1)
    assert c1.get("/api/realtime/kitchen/events").status_code == 403
    s1_res = c1.get("/api/realtime/orders/events?since_id=0")
    assert s1_res.status_code == 200
    assert len(s1_res.get_json()["data"]["events"]) == 1

    # Student 2 sees zero events (cannot see Student 1's order)
    c2 = app.test_client()
    _login_as(c2, s2)
    s2_res = c2.get("/api/realtime/orders/events?since_id=0")
    assert s2_res.status_code == 200
    assert s2_res.get_json()["data"]["events"] == []
