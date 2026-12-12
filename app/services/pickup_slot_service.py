# Business logic service for pickup slot service.
"""Scheduled pickup slots with per-slot kitchen capacity enforcement.

Stores the student's chosen pickup slot cleanly inside `Order.instructions` using a
`[Slot: HH:MM - HH:MM]` prefix so no database schema migration is required and existing
migrations remain drift-free.
"""
from __future__ import annotations

import hashlib
import re
from datetime import datetime, time, timedelta, timezone

from sqlalchemy import text

from flask import current_app

from app.extensions import db
from app.models.order import Order, OrderStatus
from app.services.canteen_service import OPEN_WEEKDAYS, canteen_now, get_open_hours, is_open_now
from app.services.errors import OrderError
from app.services.time_utils import utcnow

DEFAULT_SLOT_CAPACITY = 15
SLOT_INTERVAL_MINUTES = 15
MAX_SLOT_LENGTH = 40
def _canteen_now() -> datetime:
    return canteen_now()

_SLOT_PREFIX_RE = re.compile(r"^\[Slot:\s*([^\]]+)\]\s*(.*)$", re.DOTALL)
_FAKE_SLOT_PREFIX_RE = re.compile(r"^\s*(?:\[Slot:[^\]]*\]\s*)+", re.IGNORECASE)
_SLOT_FORMAT_RE = re.compile(r"^\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}$")


def slot_capacity() -> int:
    try:
        cap = int(current_app.config.get("PICKUP_SLOT_CAPACITY", DEFAULT_SLOT_CAPACITY))
        return max(1, cap)
    except (TypeError, ValueError):
        return DEFAULT_SLOT_CAPACITY


def normalize_pickup_slot(raw_slot) -> str | None:
    """Validate and normalize an optional pickup slot string. Returns None for ASAP."""
    if raw_slot is None:
        return None
    if not isinstance(raw_slot, str):
        raise OrderError("INVALID_PICKUP_SLOT", "Pickup slot must be text.", 400)
    cleaned = raw_slot.strip()
    if not cleaned or cleaned.lower() in {"asap", "now", "immediate", "standard"}:
        return None
    if len(cleaned) > MAX_SLOT_LENGTH or not _SLOT_FORMAT_RE.fullmatch(cleaned):
        raise OrderError(
            "INVALID_PICKUP_SLOT",
            "Pickup slot must be in 'HH:MM - HH:MM' format (for example, '12:30 - 12:45').",
            400,
        )
    parts = [p.strip() for p in cleaned.split("-")]
    normalized_parts = []
    for part in parts:
        hh, mm = part.split(":")
        h, m = int(hh), int(mm)
        if not (0 <= h <= 23 and 0 <= m <= 59):
            raise OrderError("INVALID_PICKUP_SLOT", "Pickup slot time is not valid.", 400)
        normalized_parts.append(f"{h:02d}:{m:02d}")
    start_str, end_str = normalized_parts
    if end_str <= start_str:
        raise OrderError("INVALID_PICKUP_SLOT", "Pickup slot end time must be after start time.", 400)
    return f"{start_str} - {end_str}"


def strip_fake_slot_tags(instructions: str | None) -> str | None:
    """Remove any user-typed `[Slot: ...]` tags so students cannot spoof a pickup slot."""
    if not instructions or not isinstance(instructions, str):
        return instructions
    cleaned = _FAKE_SLOT_PREFIX_RE.sub("", instructions).strip()
    return cleaned or None


def encode_instructions_with_slot(instructions: str | None, pickup_slot: str | None) -> str | None:
    """Attach `[Slot: ...]` prefix to sanitized instructions when a pickup slot is chosen."""
    safe_instructions = strip_fake_slot_tags(instructions)
    slot = normalize_pickup_slot(pickup_slot)
    if not slot:
        return safe_instructions
    prefix = f"[Slot: {slot}]"
    if safe_instructions:
        combined = f"{prefix} {safe_instructions}"
        return combined[:500]
    return prefix


def extract_slot_and_instructions(raw_instructions: str | None) -> tuple[str | None, str | None]:
    """Split `[Slot: ...]` prefix from instructions for clean API serialization."""
    if not raw_instructions or not isinstance(raw_instructions, str):
        return None, raw_instructions
    match = _SLOT_PREFIX_RE.match(raw_instructions)
    if not match:
        return None, raw_instructions
    slot = match.group(1).strip() or None
    rest = match.group(2).strip() or None
    return slot, rest


def _canteen_day_start_utc() -> datetime:
    """Return the UTC start of the current canteen calendar day (excluding yesterday)."""
    now_local = _canteen_now()
    local_midnight = datetime.combine(now_local.date(), time(0, 0), tzinfo=now_local.tzinfo)
    return local_midnight.astimezone(timezone.utc)


def _lock_slot_for_booking(slot: str, day_iso: str) -> None:
    """Serialize concurrent bookings for the same (day, slot) on PostgreSQL."""
    bind = db.session.get_bind()
    if bind is None or bind.dialect.name != "postgresql":
        return
    digest = hashlib.sha256(f"trayup-slot:{day_iso}:{slot}".encode("utf-8")).digest()
    lock_key = int.from_bytes(digest[:8], "big", signed=True)
    db.session.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": lock_key})


def _active_slot_counts_today() -> dict[str, int]:
    """Count non-cancelled orders placed today (current canteen calendar day) per pickup slot."""
    day_start = _canteen_day_start_utc()
    rows = (
        Order.query.filter(
            Order.created_at >= day_start,
            Order.order_status != OrderStatus.CANCELLED,
            Order.instructions.isnot(None),
            Order.instructions.like("[Slot:%"),
        )
        .with_entities(Order.instructions)
        .all()
    )
    counts: dict[str, int] = {}
    for (raw_inst,) in rows:
        slot, _ = extract_slot_and_instructions(raw_inst)
        if slot:
            counts[slot] = counts.get(slot, 0) + 1
    return counts


def slot_is_bookable(slot: str, now_ist: datetime, opens_at: time, closes_at: time) -> tuple[bool, str | None]:
    """Return (bookable, reason) checking configured canteen hours and that slot has not passed."""
    start_str, end_str = [p.strip() for p in slot.split("-")]
    start_t = datetime.strptime(start_str, "%H:%M").time()
    end_t = datetime.strptime(end_str, "%H:%M").time()
    if start_t < opens_at or end_t > closes_at:
        return (
            False,
            f"Pickup slot must fall within canteen hours ({opens_at.strftime('%H:%M')} - {closes_at.strftime('%H:%M')}).",
        )
    if start_t <= now_ist.time():
        return (
            False,
            f"The {slot} pickup slot has already passed. Please choose an upcoming collection time.",
        )
    return True, None


def assert_slot_has_capacity(pickup_slot: str | None) -> str | None:
    """Verify the selected pickup slot is currently bookable and has remaining kitchen capacity."""
    slot = normalize_pickup_slot(pickup_slot)
    if not slot:
        return None
    open_now, closed_reason = is_open_now()
    if not open_now:
        raise OrderError(
            "CANTEEN_CLOSED",
            closed_reason or "The canteen is not accepting new orders right now.",
            409,
        )
    _accepting, opens_at, closes_at = get_open_hours()
    now_ist = _canteen_now()
    bookable, reason = slot_is_bookable(slot, now_ist, opens_at, closes_at)
    if not bookable:
        raise OrderError("INVALID_PICKUP_SLOT", reason or "Pickup slot is not available.", 400)
    _lock_slot_for_booking(slot, now_ist.date().isoformat())
    cap = slot_capacity()
    counts = _active_slot_counts_today()
    booked = counts.get(slot, 0)
    if booked >= cap:
        raise OrderError(
            "PICKUP_SLOT_FULL",
            f"The {slot} pickup slot is full ({cap}/{cap} orders booked). Please select another collection time.",
            409,
        )
    return slot


def list_pickup_slots() -> dict:
    """Return upcoming bookable pickup slots and their live booking counts for the canteen day."""
    open_now, closed_reason = is_open_now()
    _accepting, opens_at, closes_at = get_open_hours()
    cap = slot_capacity()
    if not open_now:
        return {
            "is_open": False,
            "closed_reason": closed_reason,
            "slot_capacity": cap,
            "interval_minutes": SLOT_INTERVAL_MINUTES,
            "slots": [],
        }

    counts = _active_slot_counts_today()
    now_local = _canteen_now()

    today = now_local.date()
    start_dt = datetime.combine(today, opens_at, tzinfo=now_local.tzinfo)
    end_dt = datetime.combine(today, closes_at, tzinfo=now_local.tzinfo)
    if end_dt <= start_dt:
        return {
            "is_open": False,
            "closed_reason": "Canteen hours are not configured.",
            "slot_capacity": cap,
            "interval_minutes": SLOT_INTERVAL_MINUTES,
            "slots": [],
        }

    slots = []
    cursor = start_dt
    while cursor + timedelta(minutes=SLOT_INTERVAL_MINUTES) <= end_dt:
        slot_end = cursor + timedelta(minutes=SLOT_INTERVAL_MINUTES)
        if cursor <= now_local:
            cursor = slot_end
            continue
        slot_key = f"{cursor.strftime('%H:%M')} - {slot_end.strftime('%H:%M')}"
        booked = counts.get(slot_key, 0)
        remaining = max(0, cap - booked)
        slots.append({
            "slot": slot_key,
            "label": f"{cursor.strftime('%I:%M %p')} – {slot_end.strftime('%I:%M %p')}",
            "capacity": cap,
            "booked": booked,
            "remaining": remaining,
            "is_full": booked >= cap,
        })
        cursor = slot_end

    return {
        "is_open": True,
        "closed_reason": None,
        "slot_capacity": cap,
        "interval_minutes": SLOT_INTERVAL_MINUTES,
        "slots": slots,
    }
