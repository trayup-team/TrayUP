# Business logic service for realtime service.
"""Real-time WebSocket event broker and durable DB event log for Kitchen and Student notifications.

Design guarantees:
- Orders are always persisted in the database BEFORE any event is published.
- Every published event is saved in order_notification_events with a unique event_id.
- Connected WebSocket clients receive immediate push notifications over WSS/WS.
- Disconnected clients reconcile missed events from the DB via since_id without duplicates.
- Role isolation: kitchen events only go to KITCHEN/ADMIN sockets; student events only go
  to the owning student's student_id sockets.
"""

from datetime import datetime, timezone
import json
import threading
import uuid

from app.extensions import db
from app.models.geofence_audit import OrderNotificationEvent

_lock = threading.RLock()
_kitchen_sockets = set()
_student_sockets = {}  # student_id -> set(ws)


def register_kitchen_socket(ws):
    with _lock:
        _kitchen_sockets.add(ws)


def unregister_kitchen_socket(ws):
    with _lock:
        _kitchen_sockets.discard(ws)


def register_student_socket(user_id, ws):
    with _lock:
        _student_sockets.setdefault(int(user_id), set()).add(ws)


def unregister_student_socket(user_id, ws):
    with _lock:
        bucket = _student_sockets.get(int(user_id))
        if bucket:
            bucket.discard(ws)
            if not bucket:
                _student_sockets.pop(int(user_id), None)


def _send_to_sockets(sockets, message_str):
    dead = []
    for ws in list(sockets):
        try:
            ws.send(message_str)
        except Exception:
            dead.append(ws)
    return dead


def build_kitchen_order_payload(order, event_type):
    """Build privacy-minimized kitchen notification payload (no unnecessary personal data)."""
    items = [
        {
            "item_name": item.item_name_snapshot,
            "quantity": int(item.quantity),
        }
        for item in (order.items or [])
    ]
    return {
        "order_id": order.id,
        "order_number": order.order_number,
        "student_name": order.customer_name or "Student",
        "canteen_id": order.canteen_id,
        "items": items,
        "instructions": order.instructions or "",
        "total_paise": int(order.total_paise or 0),
        "payment_status": order.payment_status.value if hasattr(order.payment_status, "value") else str(order.payment_status),
        "order_status": order.order_status.value if hasattr(order.order_status, "value") else str(order.order_status),
        "utr_number": order.utr_number,
        "created_at": order.created_at.isoformat() if order.created_at else datetime.now(timezone.utc).isoformat(),
        "event_type": event_type,
    }


def build_student_order_payload(order, event_type):
    """Build student-facing order status update payload."""
    return {
        "order_id": order.id,
        "order_number": order.order_number,
        "canteen_id": order.canteen_id,
        "total_paise": int(order.total_paise or 0),
        "payment_status": order.payment_status.value if hasattr(order.payment_status, "value") else str(order.payment_status),
        "order_status": order.order_status.value if hasattr(order.order_status, "value") else str(order.order_status),
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "event_type": event_type,
    }


def publish_order_event(order, event_type, *, notify_kitchen=True, notify_student=True):
    """Persist durable notification event(s) and broadcast to authenticated connected sockets."""
    if order is None or order.id is None:
        return []

    created_events = []
    student_id = getattr(order, "student_id", None)
    try:
        if notify_kitchen:
            k_payload = build_kitchen_order_payload(order, event_type)
            k_ev = OrderNotificationEvent(
                event_id=uuid.uuid4().hex,
                order_id=order.id,
                event_type=event_type,
                target_role="kitchen",
                target_user_id=None,
                payload_json=json.dumps(k_payload),
            )
            db.session.add(k_ev)
            created_events.append((k_ev, k_payload))

        if notify_student and student_id:
            s_payload = build_student_order_payload(order, event_type)
            s_ev = OrderNotificationEvent(
                event_id=uuid.uuid4().hex,
                order_id=order.id,
                event_type=event_type,
                target_role="student",
                target_user_id=int(student_id),
                payload_json=json.dumps(s_payload),
            )
            db.session.add(s_ev)
            created_events.append((s_ev, s_payload))

        db.session.commit()
    except Exception:
        db.session.rollback()
        return []

    for ev, payload in created_events:
        envelope = json.dumps({
            "id": ev.id,
            "event_id": ev.event_id,
            "type": ev.event_type,
            "data": payload,
            "created_at": ev.created_at.isoformat() if ev.created_at else datetime.now(timezone.utc).isoformat(),
        })
        if ev.target_role == "kitchen":
            with _lock:
                dead = _send_to_sockets(_kitchen_sockets, envelope)
                for ws in dead:
                    _kitchen_sockets.discard(ws)
        elif ev.target_role == "student" and ev.target_user_id:
            with _lock:
                bucket = _student_sockets.get(int(ev.target_user_id), set())
                dead = _send_to_sockets(bucket, envelope)
                for ws in dead:
                    bucket.discard(ws)
    return created_events


def fetch_kitchen_events(since_id=0, limit=50):
    """Fetch missed kitchen notification events for WebSocket/polling reconciliation."""
    safe_since = max(0, int(since_id or 0))
    safe_limit = max(1, min(int(limit or 50), 100))
    rows = (
        OrderNotificationEvent.query
        .filter(
            OrderNotificationEvent.target_role == "kitchen",
            OrderNotificationEvent.id > safe_since,
        )
        .order_by(OrderNotificationEvent.id.asc())
        .limit(safe_limit)
        .all()
    )
    return [_serialize_event(r) for r in rows]


def fetch_student_events(user_id, since_id=0, limit=50):
    """Fetch missed order status events strictly scoped to user_id."""
    safe_since = max(0, int(since_id or 0))
    safe_limit = max(1, min(int(limit or 50), 100))
    rows = (
        OrderNotificationEvent.query
        .filter(
            OrderNotificationEvent.target_role == "student",
            OrderNotificationEvent.target_user_id == int(user_id),
            OrderNotificationEvent.id > safe_since,
        )
        .order_by(OrderNotificationEvent.id.asc())
        .limit(safe_limit)
        .all()
    )
    return [_serialize_event(r) for r in rows]


def _serialize_event(row):
    try:
        data = json.loads(row.payload_json)
    except ValueError:
        data = {}
    return {
        "id": row.id,
        "event_id": row.event_id,
        "type": row.event_type,
        "order_id": row.order_id,
        "data": data,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }
