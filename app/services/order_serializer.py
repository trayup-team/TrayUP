import json

from app.models.order import OrderStatus, PaymentStatus
from app.models.order_status_history import OrderStatusHistory
from app.services.canteen_service import canteen_display_name
from app.services.collection_service import build_receipt_token
from app.services.pickup_slot_service import extract_slot_and_instructions
from app.services.upi_service import render_token_qr_svg

try:
    from app.services.collection_service import build_receipt_qr_payload
except ImportError:
    def build_receipt_qr_payload(order, receipt_token=None):
        """Fallback receipt QR JSON payload when collection_service has not been updated yet."""
        if order is None or getattr(order, "id", None) is None:
            return None
        token = receipt_token or build_receipt_token(order)
        amount_paise = int(getattr(order, "total_paise", 0) or 0)
        items = [
            {
                "name": getattr(item, "item_name_snapshot", "") or "Item",
                "qty": int(getattr(item, "quantity", 1) or 1),
                "amount_inr": f"{int(getattr(item, 'line_total_paise', 0) or 0) / 100:.2f}",
            }
            for item in (getattr(order, "items", None) or [])
        ]
        return json.dumps(
            {
                "token": token,
                "order_number": getattr(order, "order_number", "") or "",
                "name": getattr(order, "customer_name", None) or "Student",
                "amount_inr": f"{amount_paise / 100:.2f}",
                "amount_paise": amount_paise,
                "payment_status": getattr(order, "payment_status", "") or "",
                "items": items,
            },
            separators=(",", ":"),
            ensure_ascii=False,
        )


def _safe_canteen_name(canteen_id):
    try:
        return canteen_display_name(canteen_id)
    except Exception:
        return "TrayUP Canteen 2" if canteen_id == "canteen_2" else "TrayUP Canteen"


def serialize_order_item(item):
    return {
        "menu_item_id": item.menu_item_id,
        "item_name": item.item_name_snapshot,
        "unit_price_paise": item.unit_price_snapshot_paise,
        "quantity": item.quantity,
        "line_total_paise": item.line_total_paise,
    }


def _status_timestamps(order):
    timestamps = {
        "paid_at": None,
        "preparing_at": None,
        "ready_at": None,
        "collected_at": None,
        "delivered_at": None,
    }
    order_id = getattr(order, "id", None)
    if not order_id:
        return timestamps
    try:
        rows = (
            OrderStatusHistory.query.filter_by(order_id=order_id)
            .order_by(OrderStatusHistory.changed_at.asc(), OrderStatusHistory.id.asc())
            .all()
        )
        for row in rows:
            if not row.changed_at:
                continue
            iso = row.changed_at.isoformat()
            if row.new_status == "received":
                timestamps["paid_at"] = iso
            elif row.new_status == "preparing":
                timestamps["preparing_at"] = iso
            elif row.new_status == "ready":
                timestamps["ready_at"] = iso
            elif row.new_status == "collected":
                timestamps["collected_at"] = iso
                timestamps["delivered_at"] = iso
    except Exception:
        return timestamps
    return timestamps


def serialize_order(order, raw_token=None, include_qr_svg=False):
    pickup_slot, clean_instructions = extract_slot_and_instructions(order.instructions)
    timestamps = _status_timestamps(order)
    can_issue_receipt = (
        order.payment_status == PaymentStatus.PAID
        and getattr(order, "order_status", None) != OrderStatus.CANCELLED
    )
    receipt_token = build_receipt_token(order) if can_issue_receipt else None
    receipt_qr_payload = build_receipt_qr_payload(order, receipt_token) if receipt_token else None

    canteen_id = getattr(order, "canteen_id", "canteen_1") or "canteen_1"
    data = {
        "id": order.id,
        "order_number": order.order_number,
        "canteen_id": canteen_id,
        "canteen_name": _safe_canteen_name(canteen_id),
        "order_status": order.order_status,
        "payment_status": order.payment_status,
        "payment_method": getattr(order, "payment_method", None),
        "subtotal_paise": order.subtotal_paise,
        "discount_paise": order.discount_paise,
        "tax_paise": order.tax_paise,
        "tokens_redeemed": int(getattr(order, "tokens_redeemed", 0) or 0),
        "token_discount_amount": int(getattr(order, "token_discount_amount", 0) or 0),
        "total_paise": order.total_paise,
        "items": [serialize_order_item(item) for item in (order.items or [])],
        "customer_name": order.customer_name,
        "customer_phone": order.customer_phone,
        "instructions": clean_instructions,
        "pickup_slot": pickup_slot,
        "pickup_at": order.pickup_session_at.isoformat() if order.pickup_session_at else None,
        "receipt_token": receipt_token,
        "receipt_qr_payload": receipt_qr_payload,
        "created_at": order.created_at.isoformat() if order.created_at else None,
        "updated_at": order.updated_at.isoformat() if order.updated_at else None,
        **timestamps,
    }

    if include_qr_svg and receipt_qr_payload:
        try:
            data["receipt_qr_svg"] = render_token_qr_svg(receipt_qr_payload)
        except Exception:
            data["receipt_qr_svg"] = None

    # The raw token is returned only when the order is first created.
    if raw_token is not None:
        data["tracking_token"] = raw_token

    return data


def serialize_order_for_admin(order, student):
    data = serialize_order(order)
    data["student"] = (
<<<<<<< HEAD
        {"id": student.id, "name": student.name, "email": student.email}
=======
        {
            "id": student.id,
            "name": student.name,
            "email": student.email,
            "mobile_number": student.mobile_number,
            "is_blocked": bool(getattr(student, "is_blocked", False)),
            "blocked_reason": getattr(student, "blocked_reason", None),
            "payment_rejection_count": int(getattr(student, "payment_rejection_count", 0) or 0),
        }
>>>>>>> 2113144 (Upgraded code)
        if student is not None
        else None
    )
    return data


def serialize_tracking(order):
    # Status only. Items, totals, and tokens are not included.
    return {
        "order_number": order.order_number,
        "order_status": order.order_status,
        "payment_status": order.payment_status,
        "created_at": order.created_at.isoformat() if order.created_at else None,
        "updated_at": order.updated_at.isoformat() if order.updated_at else None,
    }


def serialize_status_history(rows):
    return [
        {
            "previous_status": row.previous_status,
            "new_status": row.new_status,
            "changed_by": row.changed_by,
            "changed_at": row.changed_at.isoformat() if row.changed_at else None,
            "notes": row.notes,
        }
        for row in rows
    ]
