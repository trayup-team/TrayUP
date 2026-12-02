"""Order types, pre-order windows, ordering hours, and the per-item limit for each pickup.

Two kinds of order:
- "now": any time while the canteen is open for ordering (its opening and closing hours from the
  canteen settings). No pickup window, no per-item limit. Stock still applies.
- "preorder": only inside a pickup window (10:15 to 10:45 AM for the 10:45 pickup, 12:15 to
  12:45 PM for the 12:45 pickup, in IST). Each item may be pre-ordered up to PICKUP_ITEM_LIMIT
  times per pickup session.

The conftest fixture runs every test at 10:20 AM IST. Tests here move the clock themselves.
"""
from datetime import datetime, time, timedelta, timezone

import pytest

from app.extensions import db
from app.models.canteen import CanteenSettings
from app.models.menu import MenuItem
from app.models.order import Order, PaymentStatus
from app.models.pickup import PickupCapacity, PickupReservation, PickupStatus
from app.models.user import UserRole
from app.services import pickup_service
from app.services.errors import OrderError
from app.services.inventory_service import commit_reservations
from app.services.order_service import create_order, expire_order
from app.services.time_utils import as_utc
from tests.test_concurrency import WORKERS, _place_order, make_user, run_in_threads, stress_app  # noqa: F401
from tests.test_orders import post_order

IST = timezone(timedelta(hours=5, minutes=30))


def at(hour, minute=0, second=0):
    """A moment on 1 Dec 2026 in IST, returned in UTC."""
    return datetime(2026, 12, 1, hour, minute, second, tzinfo=IST).astimezone(timezone.utc)


@pytest.fixture
def clock(monkeypatch):
    def set_time(moment):
        monkeypatch.setattr(pickup_service, "utcnow", lambda: moment)

    return set_time


@pytest.fixture
def canteen_hours_8_to_5(app):
    """The canteen takes orders from 8:00 AM to 5:00 PM, as the admin would set them."""
    settings = db.session.get(CanteenSettings, 1)
    if settings is None:
        settings = CanteenSettings(id=1)
        db.session.add(settings)
    settings.opens_at = time(8, 0)
    settings.closes_at = time(17, 0)
    db.session.commit()


def preorder_for(student_id, menu_item, quantity):
    order, _ = create_order(
        student_id,
        [{"menu_item_id": menu_item.id, "quantity": quantity}],
        order_type="preorder",
    )
    return order


def now_order_for(student_id, menu_item, quantity):
    order, _ = create_order(
        student_id,
        [{"menu_item_id": menu_item.id, "quantity": quantity}],
        order_type="now",
    )
    return order


def expect_error(code, function, *args, **kwargs):
    with pytest.raises(OrderError) as exc:
        function(*args, **kwargs)
    assert exc.value.code == code
    return exc.value.message


def capacity(menu_item, session_time):
    row = PickupCapacity.query.filter_by(menu_item_id=menu_item.id, session_at=session_time).first()
    return row.reserved if row else 0


def buyers(prefix, count):
    return [make_user(f"{prefix}{i}@test.com", UserRole.STUDENT, f"{prefix} {i}") for i in range(count)]


# ---------- Pre-order windows ----------

@pytest.mark.parametrize("moment, is_open", [
    ((7, 59, 59), False),   # before the canteen opens
    ((8, 0), False),        # canteen open, but no pre-order window yet
    ((10, 14, 59), False),  # one second before the 10:45 window
    ((10, 15), True),       # 10:45 window opens 30 minutes before pickup
    ((10, 44, 59), True),   # last second of the window
    ((10, 45), False),      # pickup time: window closed
    ((12, 14, 59), False),
    ((12, 15), True),       # 12:45 window
    ((12, 44, 59), True),
    ((12, 45), False),
    ((16, 59), False),
    ((17, 0), False),
    ((23, 0), False),
])
def test_pre_order_windows_are_the_thirty_minutes_before_each_pickup(clock, app, canteen_hours_8_to_5, moment, is_open):
    clock(at(*moment))
    assert (pickup_service.current_window() is not None and pickup_service.ordering_open()) is is_open


def test_the_10_45_window_runs_from_10_15_to_10_45(clock, app):
    clock(at(10, 20))
    window = pickup_service.current_window()
    assert window.opens_at == at(10, 15)
    assert window.session_at == at(10, 45)


# ---------- Order now: any time while the canteen is open ----------

@pytest.mark.parametrize("moment", [(8, 0), (9, 30), (11, 0), (13, 50), (16, 59, 59)])
def test_order_now_is_allowed_at_any_time_while_the_canteen_is_open(clock, app, canteen_hours_8_to_5, student, menu, moment):
    clock(at(*moment))
    order = now_order_for(student.id, menu["tea"], 2)
    assert order.order_status == "pending_payment"
    assert order.pickup_session_at is None
    assert PickupReservation.query.filter_by(order_id=order.id).count() == 0


@pytest.mark.parametrize("moment", [(7, 59), (17, 0), (18, 30), (23, 0)])
def test_order_now_is_refused_outside_the_canteen_hours(clock, app, canteen_hours_8_to_5, student, menu, moment):
    clock(at(*moment))
    message = expect_error("ORDERING_CLOSED", create_order, student.id,
                           [{"menu_item_id": menu["tea"].id, "quantity": 1}], order_type="now")
    assert message == "Ordering is open from 8:00 AM to 5:00 PM. Please order during those hours."
    assert Order.query.count() == 0


def test_order_now_does_not_use_up_pickup_places(app, canteen_hours_8_to_5, menu):
    buyer = buyers("now", 1)[0]
    for _ in range(12):
        now_order_for(buyer, menu["samosa"], 1)
    assert capacity(menu["samosa"], at(10, 45)) == 0
    assert capacity(menu["samosa"], at(12, 45)) == 0


def test_order_now_is_not_limited_per_item(app, canteen_hours_8_to_5, menu):
    first, second = buyers("nolimit", 2)
    preorder_for(first, menu["samosa"], 10)  # the pickup places for samosa are now full
    now_order_for(second, menu["samosa"], 3)  # ordering now still works
    assert capacity(menu["samosa"], at(10, 45)) == 10


# ---------- Pre-order: only inside a window, with per-item limits ----------

def test_preorder_outside_the_windows_says_pre_orders_are_closed_for_now(clock, app, canteen_hours_8_to_5, student, menu):
    clock(at(9, 0))
    message = expect_error("PREORDER_CLOSED", create_order, student.id,
                           [{"menu_item_id": menu["samosa"].id, "quantity": 1}], order_type="preorder")
    assert message.startswith("Pre-orders are closed for now.")
    assert "10:15 AM to 10:45 AM today" in message
    assert Order.query.count() == 0
    assert PickupCapacity.query.count() == 0


def test_preorder_after_the_last_window_points_to_tomorrow(clock, app, canteen_hours_8_to_5, student, menu):
    clock(at(16, 0))
    message = expect_error("PREORDER_CLOSED", create_order, student.id,
                           [{"menu_item_id": menu["samosa"].id, "quantity": 1}], order_type="preorder")
    assert message == "Pre-orders are closed for now. The next pre-order window opens tomorrow at 10:15 AM."


def test_preorder_is_held_for_the_10_45_pickup(app, canteen_hours_8_to_5, menu, student):
    order = preorder_for(student.id, menu["samosa"], 2)
    assert as_utc(order.pickup_session_at) == at(10, 45)
    hold = PickupReservation.query.filter_by(order_id=order.id).one()
    assert (hold.quantity, hold.status, as_utc(hold.session_at)) == (2, PickupStatus.RESERVED, at(10, 45))
    assert capacity(menu["samosa"], at(10, 45)) == 2


def test_an_item_takes_at_most_ten_pre_orders_per_session(app, canteen_hours_8_to_5, menu):
    first, second, third = buyers("cap", 3)
    preorder_for(first, menu["samosa"], 8)
    preorder_for(second, menu["samosa"], 2)  # exactly 10 now
    assert capacity(menu["samosa"], at(10, 45)) == 10

    message = expect_error("PICKUP_FULL", create_order, third,
                           [{"menu_item_id": menu["samosa"].id, "quantity": 1}], order_type="preorder")
    assert message.startswith("'Samosa' is fully booked for the 10:45 AM pickup.")
    assert "from 12:15 PM to 12:45 PM" in message


def test_when_fewer_places_are_left_the_student_is_told_how_many(app, canteen_hours_8_to_5, menu):
    first, second = buyers("left", 2)
    preorder_for(first, menu["samosa"], 8)

    message = expect_error("PICKUP_LIMIT", create_order, second,
                           [{"menu_item_id": menu["samosa"].id, "quantity": 3}], order_type="preorder")
    assert message == "Only 2 of 'Samosa' left for the 10:45 AM pickup."
    assert capacity(menu["samosa"], at(10, 45)) == 8  # the refused order took nothing


def test_a_full_item_moves_to_the_12_45_session_and_then_stops_for_the_day(clock, app, canteen_hours_8_to_5, menu):
    first, second, third = buyers("day", 3)
    samosa = menu["samosa"]

    clock(at(10, 20))
    preorder_for(first, samosa, 10)

    clock(at(10, 50))  # between windows: pre-orders closed, but ordering now is still open
    expect_error("PREORDER_CLOSED", create_order, second,
                 [{"menu_item_id": samosa.id, "quantity": 1}], order_type="preorder")

    clock(at(12, 20))  # the 12:45 window: the item has its own fresh 10 places
    order = preorder_for(second, samosa, 10)
    assert as_utc(order.pickup_session_at) == at(12, 45)

    clock(at(12, 30))  # 12:45 is now full too: no more pre-orders for the item today
    message = expect_error("PICKUP_FULL", create_order, third,
                           [{"menu_item_id": samosa.id, "quantity": 1}], order_type="preorder")
    assert message.endswith("There are no more pre-orders for 'Samosa' today.")


def test_one_item_being_full_does_not_block_other_items_for_pre_order(app, canteen_hours_8_to_5, menu):
    first, second = buyers("other", 2)
    preorder_for(first, menu["samosa"], 10)
    order = preorder_for(second, menu["tea"], 4)
    assert order.order_status == "pending_payment"
    assert capacity(menu["tea"], at(10, 45)) == 4


def test_an_expired_preorder_gives_its_places_back(app, canteen_hours_8_to_5, menu):
    first, second = buyers("exp", 2)
    order = preorder_for(first, menu["samosa"], 10)
    expire_order(order)
    db.session.commit()
    assert capacity(menu["samosa"], at(10, 45)) == 0

    preorder_for(second, menu["samosa"], 10)  # the places are free again
    assert capacity(menu["samosa"], at(10, 45)) == 10


def test_a_paid_preorder_keeps_its_places(app, canteen_hours_8_to_5, menu):
    first, second = buyers("paid", 2)
    order = preorder_for(first, menu["samosa"], 10)
    order.payment_status = PaymentStatus.PAID
    commit_reservations(order.id)
    db.session.commit()

    assert capacity(menu["samosa"], at(10, 45)) == 10
    expect_error("PICKUP_FULL", create_order, second,
                 [{"menu_item_id": menu["samosa"].id, "quantity": 1}], order_type="preorder")


def test_an_unknown_order_type_is_rejected(app, canteen_hours_8_to_5, student, menu):
    message = expect_error("INVALID_ORDER_TYPE", create_order, student.id,
                           [{"menu_item_id": menu["tea"].id, "quantity": 1}], order_type="tomorrow")
    assert message == "Order type must be 'now' or 'preorder'."


# ---------- API ----------

def test_order_without_an_order_type_is_an_order_now(client, clock, canteen_hours_8_to_5, menu):
    clock(at(11, 30))  # outside every pre-order window, inside the canteen's hours
    response = post_order(client, [{"menu_item_id": menu["tea"].id, "quantity": 1}])
    assert response.status_code == 201
    data = response.get_json()["data"]
    assert data["order_type"] == "now"
    assert data["pickup_at"] is None


def test_api_preorder_inside_the_window_returns_the_pickup_time(client, clock, canteen_hours_8_to_5, menu):
    clock(at(10, 20))
    response = post_order(client, [{"menu_item_id": menu["samosa"].id, "quantity": 1}], order_type="preorder")
    assert response.status_code == 201
    data = response.get_json()["data"]
    assert data["order_type"] == "preorder"
    assert data["pickup_at"].startswith("2026-12-01T05:15:00")


def test_api_preorder_outside_the_window_is_refused_with_the_closed_message(client, clock, canteen_hours_8_to_5, menu):
    clock(at(9, 0))
    response = post_order(client, [{"menu_item_id": menu["samosa"].id, "quantity": 1}], order_type="preorder")
    assert response.status_code == 409
    body = response.get_json()
    assert body["error"]["code"] == "PREORDER_CLOSED"
    assert body["message"].startswith("Pre-orders are closed for now.")


def test_api_order_now_after_closing_time_is_refused(client, clock, canteen_hours_8_to_5, menu):
    clock(at(17, 30))
    response = post_order(client, [{"menu_item_id": menu["tea"].id, "quantity": 1}], order_type="now")
    assert response.status_code == 409
    assert response.get_json()["error"]["code"] == "ORDERING_CLOSED"


def test_api_rejects_an_invalid_order_type(client, canteen_hours_8_to_5, menu):
    response = post_order(client, [{"menu_item_id": menu["tea"].id, "quantity": 1}], order_type="later")
    assert response.status_code == 400
    assert response.get_json()["error"]["code"] == "INVALID_ORDER_TYPE"


def test_a_reused_idempotency_key_cannot_change_the_order_type(client, clock, canteen_hours_8_to_5, menu):
    clock(at(10, 20))
    items = [{"menu_item_id": menu["tea"].id, "quantity": 1}]
    first = post_order(client, items, key="same-key-1", order_type="now")
    assert first.status_code == 201
    second = post_order(client, items, key="same-key-1", order_type="preorder")
    assert second.status_code == 409
    assert second.get_json()["error"]["code"] == "IDEMPOTENCY_KEY_REUSED"


def test_pickup_status_endpoint_reports_ordering_and_the_open_window(clock, anon_client, canteen_hours_8_to_5, app, menu):
    clock(at(10, 20))
    data = anon_client.get("/api/pickup/status").get_json()["data"]
    assert data["ordering_open"] is True
    assert data["preorder_open"] is True
    assert data["current_window"]["pickup_label"] == "10:45 AM"
    assert data["next_window"]["opens_label"] == "12:15 PM"
    assert data["item_limit"] == 10
    assert data["ordering_hours"]["opens_label"] == "8:00 AM"
    assert data["ordering_hours"]["closes_label"] == "5:00 PM"


def test_pickup_status_says_preorders_are_closed_but_ordering_is_open_between_windows(clock, anon_client, canteen_hours_8_to_5, app, menu):
    clock(at(11, 0))
    data = anon_client.get("/api/pickup/status").get_json()["data"]
    assert data["ordering_open"] is True
    assert data["preorder_open"] is False
    assert data["places"]["pickup_label"] == "12:45 PM"


def test_pickup_status_shows_places_left_per_item(clock, anon_client, app, canteen_hours_8_to_5, menu):
    first = make_user("status1@test.com", UserRole.STUDENT, "Status 1")
    preorder_for(first, menu["samosa"], 4)
    clock(at(10, 20))
    places = anon_client.get("/api/pickup/status").get_json()["data"]["places"]
    assert places["pickup_label"] == "10:45 AM"
    remaining = {row["name"]: row["remaining"] for row in places["items"]}
    assert remaining["Samosa"] == 6
    assert remaining["Tea"] == 10


def test_pickup_status_shows_the_next_session_when_closed(clock, anon_client, app, canteen_hours_8_to_5, menu):
    clock(at(11, 0))  # between windows: the next pickup is 12:45
    places = anon_client.get("/api/pickup/status").get_json()["data"]["places"]
    assert places["pickup_label"] == "12:45 PM"
    assert {row["remaining"] for row in places["items"]} == {10}


# ---------- Simultaneous pre-orders ----------

def test_simultaneous_pre_orders_for_the_last_places_never_overbook(stress_app):
    app = stress_app
    with app.app_context():
        item = MenuItem(
            name="Chicken Roll", category="Meals", price_paise=4000,
            is_available=True, stock_quantity=None,
        )
        db.session.add(item)
        db.session.commit()
        item_id = item.id
        student_ids = [
            make_user(f"preorder{i}@test.com", UserRole.STUDENT, f"Preorder {i}") for i in range(WORKERS)
        ]

    results = run_in_threads(app, [(_place_order, (sid, item_id, 1, "preorder")) for sid in student_ids])

    kinds = [kind for kind, _ in results]
    assert "crash" not in kinds, results
    won = [value for kind, value in results if kind == "ok"]
    lost = [code for kind, code in results if kind == "order_error"]
    assert len(won) == 10
    assert lost == ["PICKUP_FULL"] * (WORKERS - 10)

    with app.app_context():
        row = PickupCapacity.query.filter_by(menu_item_id=item_id).one()
        assert row.reserved == 10
        held = PickupReservation.query.filter_by(menu_item_id=item_id, status=PickupStatus.RESERVED).all()
        assert sum(hold.quantity for hold in held) == 10
        assert Order.query.count() == 10  # losing orders were rolled back, not left half-made
