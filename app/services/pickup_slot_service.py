"""Scheduled pickup slots with per-slot kitchen capacity enforcement.

Stores the student's chosen pickup slot cleanly inside `Order.instructions` using a
`[Slot: HH:MM - HH:MM]` prefix so no database schema migration is required and existing
migrations remain drift-free.
"""
from __future__ import annotations

import re
from datetime import datetime, time, timedelta, timezone

from flask import current_app

from app.extensions import db
from app.models.canteen import CanteenSettings
from app.models.order import Order, OrderStatus
from app.services.errors import OrderError
from app.services.time_utils import utcnow

DEFAULT_SLOT_CAPACITY = 15
SLOT_INTERVAL_MINUTES = 15
MAX_SLOT_LENGTH = 40
_IST = timezone(timedelta(hours=5, minutes=30))


def _canteen_now() -> datetime:
    return utcnow().astimezone(_IST)

_SLOT_PREFIX_RE = re.compile(r"^\[Slot:\s*([^\]]+)\]\s*(.*)$", re.DOTALL)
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


def encode_instructions_with_slot(instructions: str | None, pickup_slot: str | None) -> str | None:
    """Attach `[Slot: ...]` prefix to instructions when a pickup slot is chosen."""
    slot = normalize_pickup_slot(pickup_slot)
    if not slot:
        return instructions
    prefix = f"[Slot: {slot}]"
    if instructions:
        combined = f"{prefix} {instructions.strip()}"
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


def _active_slot_counts_today() -> dict[str, int]:
    """Count non-cancelled orders placed today for each scheduled pickup slot."""
    now_utc = utcnow()
    day_start = now_utc - timedelta(hours=24)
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


def assert_slot_has_capacity(pickup_slot: str | None) -> str | None:
    """Verify the selected pickup slot has remaining kitchen capacity."""
    slot = normalize_pickup_slot(pickup_slot)
    if not slot:
        return None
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
    """Return available pickup slots and their live booking counts for the canteen day."""
    settings = db.session.get(CanteenSettings, 1)
    opens_at = settings.opens_at if settings and settings.opens_at else time(8, 0)
    closes_at = settings.closes_at if settings and settings.closes_at else time(18, 0)

    cap = slot_capacity()
    counts = _active_slot_counts_today()
    now_local = _canteen_now()

    today = now_local.date()
    start_dt = datetime.combine(today, opens_at, tzinfo=now_local.tzinfo)
    end_dt = datetime.combine(today, closes_at, tzinfo=now_local.tzinfo)
    if end_dt <= start_dt:
        end_dt = start_dt + timedelta(hours=10)

    slots = []
    cursor = start_dt
    while cursor + timedelta(minutes=SLOT_INTERVAL_MINUTES) <= end_dt:
        slot_end = cursor + timedelta(minutes=SLOT_INTERVAL_MINUTES)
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
        "slot_capacity": cap,
        "interval_minutes": SLOT_INTERVAL_MINUTES,
        "slots": slots,
    }
