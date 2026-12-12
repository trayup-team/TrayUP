# Pytest automated test suite for test pickup windows.
"""Pre-order windows and the per-item limit for each pickup session.

The conftest fixture runs every test at 10:20 AM IST. Tests here move the clock themselves.
"""
from datetime import datetime, timedelta, timezone

import pytest

from app.extensions import db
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


def order_for(student_id, menu_item, quantity):
    order, _ = create_order(student_id, [{"menu_item_id": menu_item.id, "quantity": quantity}])
    return order


def expect_error(code, function, *args):
    with pytest.raises(OrderError) as exc:
        function(*args)
    assert exc.value.code == code
    return exc.value.message


def capacity(menu_item, session_time):
    row = PickupCapacity.query.filter_by(menu_item_id=menu_item.id, session_at=session_time).first()
    return row.reserved if row else 0


# ---------- Windows ----------

@pytest.mark.parametrize("moment, is_open", [
    ((7, 59, 59), False),   # before the site opens
    ((8, 0), False),        # site open, but no window yet
    ((10, 14, 59), False),  # one second before the 10:45 window
    ((10, 15), True),       # 10:45 window opens 30 minutes before pickup
    ((10, 44, 59), True),   # last second of the window
    ((10, 45), False),      # pickup time: window closed
    ((12, 14, 59), False),
    ((12, 15), True),       # 12:45 window
    ((12, 44, 59), True),
    ((12, 45), False),
    ((16, 59), False),      # site still open, but no window
    ((17, 0), False),       # site closed
    ((23, 0), False),
])
def test_pre_orders_are_taken_only_inside_the_two_thirty_minute_windows(clock, app, moment, is_open):
    clock(at(*moment))
    assert (pickup_service.current_window() is not None) is is_open


def test_the_10_45_window_runs_from_10_15_to_10_45(clock, app):
    clock(at(10, 20))
    window = pickup_service.current_window()
    assert window.opens_at == at(10, 15)
    assert window.session_at == at(10, 45)


_PREORDER_DISABLED = pytest.mark.skip(
    reason="Pre-order window enforcement temporarily commented out"
)


@_PREORDER_DISABLED
def test_order_outside_the_windows_is_refused_and_holds_nothing(clock, app, student, menu):
    clock(at(9, 0))
    message = expect_error(
        "PREORDER_CLOSED",
        create_order,
        student.id,
        [{"menu_item_id": menu["samosa"].id, "quantity": 1}],
    )
    assert "next pre-order window is 10:15 AM to 10:45 AM today" in message
    assert Order.query.count() == 0
    assert PickupCapacity.query.count() == 0


@_PREORDER_DISABLED
def test_after_the_last_window_the_message_points_to_tomorrow(clock, app, student, menu):
    clock(at(17, 30))
    message = expect_error(
        "PREORDER_CLOSED",
        create_order,
        student.id,
        [{"menu_item_id": menu["samosa"].id, "quantity": 1}],
    )
    assert "opens tomorrow at 10:15 AM" in message


# ---------- Placing and holding ----------

@_PREORDER_DISABLED
def test_order_in_the_first_window_is_held_for_the_10_45_pickup(app, student, menu):
    order = order_for(student.id, menu["samosa"], 2)
    assert as_utc(order.pickup_session_at) == at(10, 45)
    hold = PickupReservation.query.filter_by(order_id=order.id).one()
    assert (hold.quantity, hold.status, as_utc(hold.session_at)) == (2, PickupStatus.RESERVED, at(10, 45))
    assert capacity(menu["samosa"], at(10, 45)) == 2


@_PREORDER_DISABLED
def test_an_item_takes_at_most_ten_places_per_session(app, menu):
    first, second, third = (make_user(f"buyer{i}@test.com", UserRole.STUDENT, f"Buyer {i}") for i in range(3))
    order_for(first, menu["samosa"], 8)
    order_for(second, menu["samosa"], 2)  # exactly 10 now
    assert capacity(menu["samosa"], at(10, 45)) == 10

    message = expect_error("PICKUP_FULL", create_order, third, [{"menu_item_id": menu["samosa"].id, "quantity": 1}])
    assert message.startswith("'Samosa' is fully booked for the 10:45 AM pickup.")
    assert "from 12:15 PM to 12:45 PM" in message


@_PREORDER_DISABLED
def test_when_fewer_places_are_left_the_student_is_told_how_many(app, menu):
    first, second = (make_user(f"buyer{i}@test.com", UserRole.STUDENT, f"Buyer {i}") for i in range(2))
    order_for(first, menu["samosa"], 8)

    message = expect_error("PICKUP_LIMIT", create_order, second, [{"menu_item_id": menu["samosa"].id, "quantity": 3}])
    assert message == "Only 2 of 'Samosa' left for the 10:45 AM pickup."
    assert capacity(menu["samosa"], at(10, 45)) == 8  # the refused order took nothing


@_PREORDER_DISABLED
def test_a_full_item_moves_to_the_12_45_session_and_then_stops_for_the_day(clock, app, menu):
    first, second, third = (make_user(f"buyer{i}@test.com", UserRole.STUDENT, f"Buyer {i}") for i in range(3))
    samosa = menu["samosa"]

    clock(at(10, 20))
    order_for(first, samosa, 10)

    clock(at(10, 50))  # between windows: nothing can be ordered
    expect_error("PREORDER_CLOSED", create_order, second, [{"menu_item_id": samosa.id, "quantity": 1}])

    clock(at(12, 20))  # the 12:45 window: the item has its own fresh 10 places
    order = order_for(second, samosa, 10)
    assert as_utc(order.pickup_session_at) == at(12, 45)

    clock(at(12, 30))  # 12:45 is now full too: no more pre-orders for the item today
    message = expect_error("PICKUP_FULL", create_order, third, [{"menu_item_id": samosa.id, "quantity": 1}])
    assert message.endswith("There are no more pre-orders for 'Samosa' today.")


@_PREORDER_DISABLED
def test_other_items_are_unaffected_by_one_item_being_full(app, menu, student):
    other = make_user("other@test.com", UserRole.STUDENT, "Other")
    order_for(other, menu["samosa"], 10)
    order = order_for(student.id, menu["tea"], 4)
    assert order.order_status == "pending_payment"
    assert capacity(menu["tea"], at(10, 45)) == 4


@_PREORDER_DISABLED
def test_an_expired_order_gives_its_places_back(app, menu):
    first, second = (make_user(f"buyer{i}@test.com", UserRole.STUDENT, f"Buyer {i}") for i in range(2))
    order = order_for(first, menu["samosa"], 10)
    expire_order(order)
    db.session.commit()
    assert capacity(menu["samosa"], at(10, 45)) == 0

    order_for(second, menu["samosa"], 10)  # the places are free again
    assert capacity(menu["samosa"], at(10, 45)) == 10


@_PREORDER_DISABLED
def test_a_paid_order_keeps_its_places(app, menu):
    first, second = (make_user(f"buyer{i}@test.com", UserRole.STUDENT, f"Buyer {i}") for i in range(2))
    order = order_for(first, menu["samosa"], 10)
    order.payment_status = PaymentStatus.PAID
    commit_reservations(order.id)
    db.session.commit()

    assert capacity(menu["samosa"], at(10, 45)) == 10
    expect_error("PICKUP_FULL", create_order, second, [{"menu_item_id": menu["samosa"].id, "quantity": 1}])


# ---------- API ----------

@_PREORDER_DISABLED
def test_order_endpoint_refuses_an_order_outside_the_windows(clock, client, menu):
    clock(at(9, 0))
    response = post_order(client, [{"menu_item_id": menu["samosa"].id, "quantity": 1}])
    assert response.status_code == 409
    assert response.get_json()["error"]["code"] == "PREORDER_CLOSED"


@_PREORDER_DISABLED
def test_order_endpoint_returns_the_pickup_time(client, menu):
    response = post_order(client, [{"menu_item_id": menu["samosa"].id, "quantity": 1}])
    assert response.status_code == 201
    assert response.get_json()["data"]["pickup_at"].startswith("2026-12-01T05:15:00")


def test_pickup_status_endpoint_reports_the_open_window(clock, anon_client):
    clock(at(10, 20))
    data = anon_client.get("/api/pickup/status").get_json()["data"]
    assert data["preorder_open"] is True
    assert data["current_window"]["pickup_label"] == "10:45 AM"
    assert data["next_window"]["opens_label"] == "12:15 PM"
    assert data["item_limit"] == 10


# ---------- Simultaneous bookings ----------

@_PREORDER_DISABLED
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

    results = run_in_threads(app, [(_place_order, (sid, item_id, 1)) for sid in student_ids])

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


@_PREORDER_DISABLED
def test_pickup_status_shows_places_left_per_item(clock, anon_client, app, menu):
    first = make_user("status1@test.com", UserRole.STUDENT, "Status 1")
    order_for(first, menu["samosa"], 4)
    clock(at(10, 20))
    places = anon_client.get("/api/pickup/status").get_json()["data"]["places"]
    assert places["pickup_label"] == "10:45 AM"
    remaining = {row["name"]: row["remaining"] for row in places["items"]}
    assert remaining["Samosa"] == 6
    assert remaining["Tea"] == 10


def test_pickup_status_shows_the_next_session_when_closed(clock, anon_client, app, menu):
    clock(at(11, 0))  # between windows: the next pickup is 12:45
    places = anon_client.get("/api/pickup/status").get_json()["data"]["places"]
    assert places["pickup_label"] == "12:45 PM"
    assert {row["remaining"] for row in places["items"]} == {10}


@pytest.mark.parametrize("moment", [(9, 0), (17, 30), (23, 0)])
def test_students_can_order_at_any_time_while_preorder_is_commented_out(clock, client, menu, moment):
    clock(at(*moment))
    response = post_order(client, [{"menu_item_id": menu["samosa"].id, "quantity": 1}])
    assert response.status_code == 201
    assert response.get_json()["data"]["pickup_at"] is None
