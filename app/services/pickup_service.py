"""Pre-order windows and per-item limits for each pickup session.

Rules, in canteen local time (CANTEEN_UTC_OFFSET_MINUTES, IST by default):

- The site takes orders from 08:00 to 17:00.
- Pre-orders are accepted only inside two 30-minute windows:
      10:15 to 10:45, for the 10:45 pickup
      12:15 to 12:45, for the 12:45 pickup
  Nothing can be pre-ordered before a window opens or after it closes.
- Each menu item may be taken up to PICKUP_ITEM_LIMIT times (default 10) per pickup session.
  When an item is full for one session, it can still be pre-ordered for the next session.
  Once it is full for every session that day, it cannot be pre-ordered again that day.
- A place is held when the order is placed. It stays held once the order is paid, and is
  given back only when the order expires or is cancelled.

Every change to a place is a conditional UPDATE on the capacity row, so two simultaneous
orders can never both take the last place. The caller's transaction decides whether the
places are kept, exactly as for stock.
"""

from dataclasses import dataclass
from datetime import datetime, time, timedelta, timezone

from flask import current_app
from sqlalchemy.dialects.postgresql import insert as postgres_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from app.extensions import db
from app.models.menu import MenuItem
from app.models.pickup import PickupCapacity, PickupReservation, PickupStatus
from app.services.canteen_service import ordering_hours
from app.services.errors import OrderError
from app.services.time_utils import as_utc, utcnow

# Pickup times in canteen local time. Each window opens WINDOW_LENGTH before its pickup time.
SESSION_TIMES = (time(10, 45), time(12, 45))
WINDOW_LENGTH = timedelta(minutes=30)
ORDER_TYPE_NOW = "now"  # Ordered at any time while the canteen is open for ordering
ORDER_TYPE_PREORDER = "preorder"  # Pre-ordered for a pickup session, inside the windows
ORDER_TYPES = (ORDER_TYPE_NOW, ORDER_TYPE_PREORDER)


@dataclass(frozen=True)
class PickupWindow:
    opens_at: datetime  # UTC. Pre-ordering starts here.
    session_at: datetime  # UTC. The pickup time. Pre-ordering stops here.


def _item_limit():
    return int(current_app.config["PICKUP_ITEM_LIMIT"])


def _local_tz():
    return timezone(timedelta(minutes=int(current_app.config["CANTEEN_UTC_OFFSET_MINUTES"])))


def _clock(value_utc):
    """'10:45 AM' style, in canteen local time."""
    return value_utc.astimezone(_local_tz()).strftime("%I:%M %p").lstrip("0")


def _windows_on(local_date):
    tz = _local_tz()
    windows = []
    for session_time in SESSION_TIMES:
        session_local = datetime.combine(local_date, session_time, tzinfo=tz)
        windows.append(PickupWindow(
            opens_at=(session_local - WINDOW_LENGTH).astimezone(timezone.utc),
            session_at=session_local.astimezone(timezone.utc),
        ))
    return windows


def _todays_windows(now):
    return _windows_on(now.astimezone(_local_tz()).date())


def current_window(now=None):
    """The window that is open right now, or None. The pickup time itself is already closed."""
    now = now or utcnow()
    for window in _todays_windows(now):
        if window.opens_at <= now < window.session_at:
            return window
    return None


def _next_window_today(now):
    """The first window that opens later today, or None once today's windows have all opened."""
    for window in _todays_windows(now):
        if window.opens_at > now:
            return window
    return None


def _first_window_tomorrow(now):
    tomorrow = now.astimezone(_local_tz()).date() + timedelta(days=1)
    return _windows_on(tomorrow)[0]


def _describe(window):
    return f"{_clock(window.opens_at)} to {_clock(window.session_at)}"


def _format_hour(value):
    """'8:00 AM' style for a time of day."""
    return datetime.combine(datetime.min.date(), value).strftime("%I:%M %p").lstrip("0")


def ordering_open(now=None):
    """True while the canteen takes orders: opens <= local time < closes, from the canteen settings."""
    now = now or utcnow()
    opens, closes = ordering_hours()
    local_time = now.astimezone(_local_tz()).time()
    return opens <= local_time < closes


def _ordering_closed_message():
    opens, closes = ordering_hours()
    return f"Ordering is open from {_format_hour(opens)} to {_format_hour(closes)}. Please order during those hours."


def require_ordering_open(now=None):
    """Raise ORDERING_CLOSED outside the canteen's ordering hours. Applies to every order."""
    if not ordering_open(now):
        raise OrderError("ORDERING_CLOSED", _ordering_closed_message(), 409)


def _preorder_closed_message(now):
    if not ordering_open(now):
        return "Pre-orders are closed for now. " + _ordering_closed_message()
    upcoming = _next_window_today(now)
    if upcoming is not None:
        return f"Pre-orders are closed for now. The next pre-order window is {_describe(upcoming)} today."
    tomorrow = _first_window_tomorrow(now)
    return (
        "Pre-orders are closed for now. "
        f"The next pre-order window opens tomorrow at {_clock(tomorrow.opens_at)}."
    )


def require_open_window(now=None):
    """Return the open pre-order window, or raise PREORDER_CLOSED. Only pre-orders need a window."""
    now = now or utcnow()
    window = current_window(now)
    if window is None or not ordering_open(now):
        raise OrderError("PREORDER_CLOSED", _preorder_closed_message(now), 409)
    return window


def normalize_order_type(raw):
    """'now' (default) or 'preorder'. Anything else is rejected."""
    if raw is None:
        return ORDER_TYPE_NOW
    if raw not in ORDER_TYPES:
        raise OrderError("INVALID_ORDER_TYPE", "Order type must be 'now' or 'preorder'.", 400)
    return raw


def _sold_out_message(item_name, session_at, now):
    upcoming = _next_window_today(now)
    if upcoming is not None:
        return (
            f"'{item_name}' is fully booked for the {_clock(session_at)} pickup. "
            f"It can be pre-ordered for the next pickup, from {_describe(upcoming)}."
        )
    return (
        f"'{item_name}' is fully booked for the {_clock(session_at)} pickup. "
        f"There are no more pre-orders for '{item_name}' today."
    )


def _claim(session_at, menu_item_id, quantity, limit):
    """Take `quantity` places if the row has room. Returns True only if the UPDATE changed the row."""
    updated = (
        PickupCapacity.query.filter(
            PickupCapacity.session_at == session_at,
            PickupCapacity.menu_item_id == menu_item_id,
            PickupCapacity.reserved <= limit - quantity,
        ).update(
            {PickupCapacity.reserved: PickupCapacity.reserved + quantity},
            synchronize_session=False,
        )
    )
    return updated == 1


def _ensure_capacity_row(session_at, menu_item_id):
    """Create the (session, item) row with zero places taken, if it does not exist yet.

    ON CONFLICT DO NOTHING means two simultaneous first orders cannot fail on the insert.
    """
    values = {"session_at": session_at, "menu_item_id": menu_item_id, "reserved": 0}
    dialect = db.session.get_bind().dialect.name
    if dialect == "postgresql":
        statement = postgres_insert(PickupCapacity.__table__).values(**values)
    elif dialect == "sqlite":
        statement = sqlite_insert(PickupCapacity.__table__).values(**values)
    else:
        raise RuntimeError(f"Pickup capacity is not supported on the '{dialect}' database.")
    db.session.execute(
        statement.on_conflict_do_nothing(index_elements=["session_at", "menu_item_id"])
    )


def _places_left(session_at, menu_item_id, limit):
    reserved = (
        db.session.query(PickupCapacity.reserved)
        .filter(
            PickupCapacity.session_at == session_at,
            PickupCapacity.menu_item_id == menu_item_id,
        )
        .scalar()
    )
    return max(limit - (reserved or 0), 0)


def _take_places(session_at, menu_item_id, item_name, quantity, limit, now):
    if _claim(session_at, menu_item_id, quantity, limit):
        return
    # The row may simply not exist yet for this session. Create it and try once more.
    _ensure_capacity_row(session_at, menu_item_id)
    if _claim(session_at, menu_item_id, quantity, limit):
        return

    left = _places_left(session_at, menu_item_id, limit)
    if left <= 0:
        raise OrderError("PICKUP_FULL", _sold_out_message(item_name, session_at, now), 409)
    raise OrderError(
        "PICKUP_LIMIT",
        f"Only {left} of '{item_name}' left for the {_clock(session_at)} pickup.",
        409,
    )


def reserve_pickup_places(order, lines, window, now=None):
    """Hold one place per line for `order` in the window's session.

    The caller flushes `order` first (it needs an id) and commits or rolls back the transaction.
    Any line that does not fit raises OrderError, which rolls back the whole order.
    """
    now = now or utcnow()
    limit = _item_limit()
    for line in lines:
        _take_places(window.session_at, line.menu_item_id, line.item_name, line.quantity, limit, now)
        db.session.add(PickupReservation(
            order_id=order.id,
            menu_item_id=line.menu_item_id,
            session_at=window.session_at,
            quantity=line.quantity,
            status=PickupStatus.RESERVED,
        ))
    order.pickup_session_at = window.session_at


def release_pickup_places(order_id):
    """The order expired or was cancelled: give its places back. Safe to call more than once."""
    holds = PickupReservation.query.filter_by(
        order_id=order_id,
        status=PickupStatus.RESERVED,
    ).all()

    for hold in holds:
        updated = (
            PickupCapacity.query.filter(
                PickupCapacity.session_at == as_utc(hold.session_at),
                PickupCapacity.menu_item_id == hold.menu_item_id,
                PickupCapacity.reserved >= hold.quantity,
            ).update(
                {PickupCapacity.reserved: PickupCapacity.reserved - hold.quantity},
                synchronize_session=False,
            )
        )
        if updated != 1:
            raise OrderError(
                "PICKUP_MISMATCH",
                "Pickup places no longer match the orders for this session. Flag it for review.",
                409,
            )
        hold.status = PickupStatus.RELEASED


def _window_dict(window):
    return {
        "opens_at": window.opens_at.isoformat(),
        "pickup_at": window.session_at.isoformat(),
        "opens_label": _clock(window.opens_at),
        "pickup_label": _clock(window.session_at),
    }


def _places_snapshot(session_at):
    """Places still free for each available item in one session. Counts only, no order details."""
    limit = _item_limit()
    taken = dict(
        db.session.query(PickupCapacity.menu_item_id, PickupCapacity.reserved)
        .filter(PickupCapacity.session_at == session_at)
        .all()
    )
    items = MenuItem.query.filter_by(is_available=True).order_by(MenuItem.id).all()
    return [
        {
            "menu_item_id": item.id,
            "name": item.name,
            "remaining": max(limit - (taken.get(item.id) or 0), 0),
        }
        for item in items
    ]


def pickup_status(now=None):
    """Read-only summary for the student site. Never changes anything.

    `places` is for the session students are pre-ordering for now: the open window's pickup, or
    the next one when pre-ordering is closed.
    """
    now = now or utcnow()
    can_order = ordering_open(now)
    window = current_window(now) if can_order else None
    next_window = _next_window_today(now) or _first_window_tomorrow(now)
    focus = window or next_window
    opens, closes = ordering_hours()
    return {
        "ordering_open": can_order,
        "preorder_open": window is not None,
        "current_window": _window_dict(window) if window is not None else None,
        "next_window": _window_dict(next_window),
        "item_limit": _item_limit(),
        "places": {
            "pickup_at": focus.session_at.isoformat(),
            "pickup_label": _clock(focus.session_at),
            "items": _places_snapshot(focus.session_at),
        },
        "ordering_hours": {
            "opens": opens.strftime("%H:%M"),
            "closes": closes.strftime("%H:%M"),
            "opens_label": _format_hour(opens),
            "closes_label": _format_hour(closes),
        },
    }
