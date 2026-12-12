# Business logic service for canteen service.
import os
import re
from datetime import datetime, time, timedelta, timezone

from app.extensions import db
from app.models.canteen import CanteenSettings
from app.models.game_token import GameConfig
from app.services.cache_service import canteen_cache, invalidate_canteen_cache
from app.services.errors import ServiceValidationError
from app.services.time_utils import utcnow
from app.services.geofence_service import (
    DEFAULT_GEOFENCE_LAT,
    DEFAULT_GEOFENCE_LNG,
    DEFAULT_GEOFENCE_NAME,
    DEFAULT_GEOFENCE_RADIUS_M,
    DEFAULT_MAX_ACCURACY_M,
    MAX_GEOFENCE_RADIUS_M,
    MIN_GEOFENCE_RADIUS_M,
    parse_coordinate,
)

SINGLETON_ID = 1
CLOSED_MESSAGE_MAX_LENGTH = 200
ALLOWED_FIELDS = frozenset({"is_accepting_orders", "closed_message", "payments_enabled", "games_enabled"})
FEATURE_PAYMENTS_KEY = "__feature_payments__"
FEATURE_GAMES_KEY = "__feature_games__"
NAME_MAX_LENGTH_DETAILS = 120
HOURS_PATTERN = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")
DETAIL_FIELDS = frozenset({
    "canteen_name", "name", "opens_at", "closes_at", "is_accepting_orders", "closed_message",
    "payment_provider", "merchant_display_name", "upi_vpa",
    "second_canteen_enabled", "second_canteen_name", "second_merchant_display_name", "second_upi_vpa",
    "cash_enabled", "cash_max_order_paise",
    "geofence_enabled", "geofence_name", "geofence_lat", "geofence_lng", "geofence_radius_m",
})
VALID_CANTEEN_IDS = frozenset({"canteen_1", "canteen_2"})
DEFAULT_NAME = "Charts and Juice"
DEFAULT_SECOND_NAME = "Nescafe"
DEFAULT_OPENS = time(8, 0)
DEFAULT_CLOSES = time(17, 0)
OPEN_WEEKDAYS = frozenset({0, 1, 2, 3, 4, 5})  # Monday to Saturday; Sunday is 6
_IST = timezone(timedelta(hours=5, minutes=30))


def canteen_now() -> datetime:
    """Current time in India (IST). Shared clock source for hours and slot checks."""
    return utcnow().astimezone(_IST)


def _coerce_time(raw, fallback):
    if raw is None:
        return fallback
    if isinstance(raw, time):
        return raw
    if isinstance(raw, str) and HOURS_PATTERN.fullmatch(raw[:5]):
        hour, minute = (int(part) for part in raw[:5].split(":"))
        return time(hour, minute)
    return fallback


def _canteen_snapshot():
    def _load():
        settings = db.session.get(CanteenSettings, SINGLETON_ID)
        if settings is None:
            return {
                "exists": False,
                "is_accepting_orders": True,
                "closed_message": None,
                "canteen_name": DEFAULT_NAME,
                "opens_at": DEFAULT_OPENS,
                "closes_at": DEFAULT_CLOSES,
                "payment_provider": "sandbox",
                "merchant_display_name": DEFAULT_NAME,
                "upi_vpa": None,
                "second_canteen_enabled": True,
                "second_canteen_name": DEFAULT_SECOND_NAME,
                "second_merchant_display_name": DEFAULT_SECOND_NAME,
                "second_upi_vpa": None,
                "cash_enabled": False,
                "cash_max_order_paise": 15000,
                "geofence_enabled": False,
                "geofence_name": DEFAULT_GEOFENCE_NAME,
                "geofence_lat": DEFAULT_GEOFENCE_LAT,
                "geofence_lng": DEFAULT_GEOFENCE_LNG,
                "geofence_radius_m": DEFAULT_GEOFENCE_RADIUS_M,
                "geofence_max_accuracy_m": DEFAULT_MAX_ACCURACY_M,
                "geofence_version": 1,
                "geofence_updated_at": None,
                "geofence_updated_by_id": None,
                "geofence_override_until": None,
                "geofence_override_reason": None,
            }
        return {
            "exists": True,
            "is_accepting_orders": bool(settings.is_accepting_orders),
            "closed_message": settings.closed_message,
            "canteen_name": settings.canteen_name or DEFAULT_NAME,
            "opens_at": _coerce_time(settings.opens_at, DEFAULT_OPENS),
            "closes_at": _coerce_time(settings.closes_at, DEFAULT_CLOSES),
            "payment_provider": settings.payment_provider or "sandbox",
            "merchant_display_name": settings.merchant_display_name or DEFAULT_NAME,
            "upi_vpa": settings.upi_vpa,
            "second_canteen_enabled": bool(settings.second_canteen_enabled),
            "second_canteen_name": settings.second_canteen_name or DEFAULT_SECOND_NAME,
            "second_merchant_display_name": settings.second_merchant_display_name or DEFAULT_SECOND_NAME,
            "second_upi_vpa": settings.second_upi_vpa,
            "cash_enabled": bool(settings.cash_enabled),
            "cash_max_order_paise": settings.cash_max_order_paise if settings.cash_max_order_paise is not None else 15000,
            "geofence_enabled": bool(settings.geofence_enabled),
            "geofence_name": settings.geofence_name or DEFAULT_GEOFENCE_NAME,
            "geofence_lat": float(settings.geofence_lat) if settings.geofence_lat is not None else DEFAULT_GEOFENCE_LAT,
            "geofence_lng": float(settings.geofence_lng) if settings.geofence_lng is not None else DEFAULT_GEOFENCE_LNG,
            "geofence_radius_m": int(settings.geofence_radius_m) if settings.geofence_radius_m is not None else DEFAULT_GEOFENCE_RADIUS_M,
            "geofence_max_accuracy_m": int(settings.geofence_max_accuracy_m) if getattr(settings, "geofence_max_accuracy_m", None) is not None else DEFAULT_MAX_ACCURACY_M,
            "geofence_version": int(settings.geofence_version) if getattr(settings, "geofence_version", None) is not None else 1,
            "geofence_updated_at": settings.geofence_updated_at.isoformat() if getattr(settings, "geofence_updated_at", None) else None,
            "geofence_updated_by_id": getattr(settings, "geofence_updated_by_id", None),
            "geofence_override_until": settings.geofence_override_until.isoformat() if getattr(settings, "geofence_override_until", None) else None,
            "geofence_override_reason": getattr(settings, "geofence_override_reason", None),
        }

    return canteen_cache.get_or_set("settings_snapshot", _load)


def get_open_hours():
    """Return (is_accepting_orders, opens_at, closes_at) from the TTL cache."""
    snap = _canteen_snapshot()
    return snap["is_accepting_orders"], snap["opens_at"], snap["closes_at"]


def is_open_now(now_ist: datetime | None = None) -> tuple[bool, str | None]:
    """Return (is_open, closed_reason) controlled exclusively by the admin's open/close switch."""
    _ = now_ist
    snap = _canteen_snapshot()
    if not snap["is_accepting_orders"]:
        return False, snap["closed_message"] or "The canteen is not accepting new orders right now."
    return True, None


def canteen_display_name(canteen_id):
    cid = (canteen_id or "canteen_1").strip()
    snap = _canteen_snapshot()
    if cid == "canteen_2":
        return snap["second_canteen_name"] or DEFAULT_SECOND_NAME
    return snap["canteen_name"] or DEFAULT_NAME


def get_public_canteens():
    snap = _canteen_snapshot()
    outlets = [{"id": "canteen_1", "name": snap["canteen_name"], "enabled": True}]
    if snap["second_canteen_enabled"]:
        outlets.append({"id": "canteen_2", "name": snap["second_canteen_name"], "enabled": True})
    return outlets


def get_feature_flags():
    """Return independent admin toggles for payments and games (default True)."""
    def _load_flags():
        rows = GameConfig.query.filter(
            GameConfig.game_type.in_([FEATURE_PAYMENTS_KEY, FEATURE_GAMES_KEY])
        ).all()
        by_key = {row.game_type: bool(row.is_enabled) for row in rows}
        return {
            "payments_enabled": by_key.get(FEATURE_PAYMENTS_KEY, True),
            "games_enabled": by_key.get(FEATURE_GAMES_KEY, True),
        }

    return canteen_cache.get_or_set("feature_flags", _load_flags)


def are_payments_enabled():
    """Return (enabled, reason). Master ordering OFF also stops payments."""
    open_now, closed_reason = is_open_now()
    if not open_now:
        return False, closed_reason or "The canteen is closed. Payments are paused."
    flags = get_feature_flags()
    if not flags["payments_enabled"]:
        return False, "Payments are temporarily turned off by the canteen admin."
    return True, None


def are_games_enabled():
    """Return (enabled, reason). Master ordering OFF also stops games."""
    open_now, closed_reason = is_open_now()
    if not open_now:
        return False, closed_reason or "The canteen is closed. Games are currently paused."
    flags = get_feature_flags()
    if not flags["games_enabled"]:
        return False, "Games are temporarily turned off by the canteen admin."
    return True, None


def get_status():
    snap = _canteen_snapshot()
    flags = get_feature_flags()
    ordering_on = bool(snap["is_accepting_orders"])
    payments_on = bool(flags["payments_enabled"])
    games_on = bool(flags["games_enabled"])
    return {
        "is_accepting_orders": ordering_on,
        "is_open": ordering_on,
        "payments_enabled": payments_on,
        "games_enabled": games_on,
        "effective_payments_enabled": ordering_on and payments_on,
        "effective_games_enabled": ordering_on and games_on,
        "message": None if ordering_on else snap["closed_message"],
    }


def is_accepting_orders():
    return get_status()["is_accepting_orders"]


def get_geofence_settings():
    snap = _canteen_snapshot()
    return {
        "enabled": bool(snap["geofence_enabled"]),
        "name": snap["geofence_name"],
        "lat": float(snap["geofence_lat"]),
        "lng": float(snap["geofence_lng"]),
        "radius_m": int(snap["geofence_radius_m"]),
        "max_accuracy_m": int(snap["geofence_max_accuracy_m"]),
        "version": int(snap["geofence_version"]),
        "updated_at": snap["geofence_updated_at"],
        "updated_by_id": snap["geofence_updated_by_id"],
        "override_until": snap["geofence_override_until"],
        "override_reason": snap["geofence_override_reason"],
    }


def _set_feature_flag(key: str, enabled: bool) -> None:
    row = db.session.get(GameConfig, key)
    if row is None:
        row = GameConfig(game_type=key, is_enabled=bool(enabled))
        db.session.add(row)
    else:
        row.is_enabled = bool(enabled)


def update_status(data):
    errors = {}
    unknown = sorted(set(data) - ALLOWED_FIELDS)
    if unknown:
        errors["unknown_fields"] = f"Unsupported fields: {', '.join(unknown)}."
    has_toggle = any(k in data for k in ("is_accepting_orders", "payments_enabled", "games_enabled"))
    if not has_toggle:
        errors["is_accepting_orders"] = "This field is required and must be true or false."
    if "is_accepting_orders" in data and not isinstance(data.get("is_accepting_orders"), bool):
        errors["is_accepting_orders"] = "This field is required and must be true or false."
    if "payments_enabled" in data and not isinstance(data.get("payments_enabled"), bool):
        errors["payments_enabled"] = "Must be true or false."
    if "games_enabled" in data and not isinstance(data.get("games_enabled"), bool):
        errors["games_enabled"] = "Must be true or false."
    message = data.get("closed_message")
    if message is not None and not isinstance(message, str):
        errors["closed_message"] = "Must be a string."
    elif isinstance(message, str) and len(message.strip()) > CLOSED_MESSAGE_MAX_LENGTH:
        errors["closed_message"] = f"Must be at most {CLOSED_MESSAGE_MAX_LENGTH} characters."
    if errors:
        raise ServiceValidationError(errors, "Canteen status update is invalid.")
    settings = db.session.get(CanteenSettings, SINGLETON_ID)
    if settings is None:
        settings = CanteenSettings(id=SINGLETON_ID)
        db.session.add(settings)
    if "is_accepting_orders" in data:
        settings.is_accepting_orders = data["is_accepting_orders"]
        cleaned = message.strip() if isinstance(message, str) and message.strip() else None
        settings.closed_message = None if settings.is_accepting_orders else cleaned
    elif "closed_message" in data and not settings.is_accepting_orders:
        cleaned = message.strip() if isinstance(message, str) and message.strip() else None
        settings.closed_message = cleaned
    if "payments_enabled" in data:
        _set_feature_flag(FEATURE_PAYMENTS_KEY, data["payments_enabled"])
    if "games_enabled" in data:
        _set_feature_flag(FEATURE_GAMES_KEY, data["games_enabled"])
    db.session.commit()
    invalidate_canteen_cache()
    return get_status()


def _format_time(value):
    if value is None:
        return None
    if isinstance(value, str):
        return value[:5]
    return value.strftime("%H:%M")


def _parse_hours(raw, field, errors):
    if not isinstance(raw, str) or not HOURS_PATTERN.fullmatch(raw):
        errors[field] = "Must be a time in 24-hour HH:MM format."
        return None
    hour, minute = (int(part) for part in raw.split(":"))
    return time(hour, minute)


def get_settings():
    snap = _canteen_snapshot()
    db_vpa = snap["upi_vpa"]
    env_vpa = os.getenv("UPI_VPA", "").strip()
    effective_vpa = env_vpa if (not db_vpa or db_vpa == "canteen@ybl") and env_vpa else db_vpa
    db_vpa_2 = snap["second_upi_vpa"]
    env_vpa_2 = os.getenv("CANTEEN_2_UPI_VPA", "").strip()
    effective_vpa_2 = env_vpa_2 if not db_vpa_2 and env_vpa_2 else db_vpa_2
    return {
        **get_status(),
        "closed_message": snap["closed_message"],
        "canteen_name": snap["canteen_name"],
        "name": snap["canteen_name"],
        "opens_at": _format_time(snap["opens_at"]) or "08:00",
        "closes_at": _format_time(snap["closes_at"]) or "17:00",
        "payment_provider": snap["payment_provider"],
        "merchant_display_name": snap["merchant_display_name"],
        "upi_vpa": effective_vpa,
        "second_canteen_enabled": snap["second_canteen_enabled"],
        "second_canteen_name": snap["second_canteen_name"],
        "second_merchant_display_name": snap["second_merchant_display_name"],
        "second_upi_vpa": effective_vpa_2,
        "cash_enabled": snap["cash_enabled"],
        "cash_max_order_paise": snap["cash_max_order_paise"],
        "geofence_enabled": snap["geofence_enabled"],
        "geofence_name": snap["geofence_name"],
        "geofence_lat": snap["geofence_lat"],
        "geofence_lng": snap["geofence_lng"],
        "geofence_radius_m": snap["geofence_radius_m"],
        "geofence_max_accuracy_m": snap["geofence_max_accuracy_m"],
        "geofence_version": snap["geofence_version"],
        "geofence_override_until": snap["geofence_override_until"],
    }


def update_details(data):
    errors = {}
    if not isinstance(data, dict):
        raise ServiceValidationError({"body": "Request body must be an object."}, "Canteen details are invalid.")
    unknown = sorted(set(data) - DETAIL_FIELDS)
    if unknown:
        errors["unknown_fields"] = f"Unsupported fields: {', '.join(unknown)}."
    if not data:
        errors["body"] = "Provide at least one canteen setting to update."
    current = db.session.get(CanteenSettings, SINGLETON_ID)
    name = current.canteen_name if current else DEFAULT_NAME
    opens = current.opens_at if current else DEFAULT_OPENS
    closes = current.closes_at if current else DEFAULT_CLOSES
    if isinstance(opens, str):
        opens = _parse_hours(opens[:5], "opens_at", {}) or DEFAULT_OPENS
    if isinstance(closes, str):
        closes = _parse_hours(closes[:5], "closes_at", {}) or DEFAULT_CLOSES
    if "name" in data and "canteen_name" in data and data["name"] != data["canteen_name"]:
        errors["canteen_name"] = "Provide either name or canteen_name, not conflicting values."
    if "canteen_name" in data or "name" in data:
        raw = data.get("canteen_name", data.get("name"))
        cleaned = " ".join(raw.split()) if isinstance(raw, str) else ""
        if not cleaned:
            errors["canteen_name"] = "Must be a name of at least one character."
        elif len(cleaned) > NAME_MAX_LENGTH_DETAILS:
            errors["canteen_name"] = f"Must be at most {NAME_MAX_LENGTH_DETAILS} characters."
        else:
            name = cleaned
    if "opens_at" in data:
        parsed = _parse_hours(data["opens_at"], "opens_at", errors)
        if parsed is not None:
            opens = parsed
    if "closes_at" in data:
        parsed = _parse_hours(data["closes_at"], "closes_at", errors)
        if parsed is not None:
            closes = parsed
    if not errors and opens >= closes:
        errors["closes_at"] = "Closing time must be after opening time."
    accepting = current.is_accepting_orders if current else True
    closed_message = current.closed_message if current else None
    if "is_accepting_orders" in data:
        if not isinstance(data["is_accepting_orders"], bool):
            errors["is_accepting_orders"] = "Must be true or false."
        else:
            accepting = data["is_accepting_orders"]
    if "closed_message" in data:
        raw_message = data["closed_message"]
        if raw_message is not None and not isinstance(raw_message, str):
            errors["closed_message"] = "Must be a string."
        elif isinstance(raw_message, str) and len(raw_message.strip()) > CLOSED_MESSAGE_MAX_LENGTH:
            errors["closed_message"] = f"Must be at most {CLOSED_MESSAGE_MAX_LENGTH} characters."
        else:
            closed_message = raw_message.strip() if isinstance(raw_message, str) and raw_message.strip() else None
    if accepting:
        closed_message = None

    payment_provider = current.payment_provider if current else "sandbox"
    if "payment_provider" in data:
        value = data["payment_provider"]
        if value not in {"sandbox", "upi", "phonepe"}:
            errors["payment_provider"] = "Choose sandbox, upi or phonepe."
        else:
            payment_provider = value
    merchant_display_name = current.merchant_display_name if current else DEFAULT_NAME
    if "merchant_display_name" in data:
        value = data["merchant_display_name"]
        cleaned = " ".join(value.split()) if isinstance(value, str) else ""
        if not cleaned:
            errors["merchant_display_name"] = "Must be a non-empty name."
        elif len(cleaned) > 100:
            errors["merchant_display_name"] = "Must be at most 100 characters."
        else:
            merchant_display_name = cleaned
    upi_vpa = current.upi_vpa if current else None
    if "upi_vpa" in data:
        value = data["upi_vpa"]
        if value is not None and (
            not isinstance(value, str) or not value.strip() or "@" not in value or len(value) > 100
        ):
            errors["upi_vpa"] = "Enter a valid UPI address."
        else:
            upi_vpa = value.strip() if isinstance(value, str) else None
    second_canteen_enabled = current.second_canteen_enabled if current is not None else True
    if "second_canteen_enabled" in data:
        if not isinstance(data["second_canteen_enabled"], bool):
            errors["second_canteen_enabled"] = "Must be true or false."
        else:
            second_canteen_enabled = data["second_canteen_enabled"]
    second_canteen_name = current.second_canteen_name if current else DEFAULT_SECOND_NAME
    if "second_canteen_name" in data:
        raw_second = data["second_canteen_name"]
        cleaned_second = " ".join(raw_second.split()) if isinstance(raw_second, str) else ""
        if not cleaned_second:
            errors["second_canteen_name"] = "Must be a name of at least one character."
        elif len(cleaned_second) > NAME_MAX_LENGTH_DETAILS:
            errors["second_canteen_name"] = f"Must be at most {NAME_MAX_LENGTH_DETAILS} characters."
        else:
            second_canteen_name = cleaned_second
    second_merchant_display_name = current.second_merchant_display_name if current else DEFAULT_SECOND_NAME
    if "second_merchant_display_name" in data:
        raw_m2 = data["second_merchant_display_name"]
        cleaned_m2 = " ".join(raw_m2.split()) if isinstance(raw_m2, str) else ""
        if not cleaned_m2:
            errors["second_merchant_display_name"] = "Must be a non-empty name."
        elif len(cleaned_m2) > 100:
            errors["second_merchant_display_name"] = "Must be at most 100 characters."
        else:
            second_merchant_display_name = cleaned_m2
    second_upi_vpa = current.second_upi_vpa if current else None
    if "second_upi_vpa" in data:
        val2 = data["second_upi_vpa"]
        if val2 is not None and (
            not isinstance(val2, str) or not val2.strip() or "@" not in val2 or len(val2) > 100
        ):
            errors["second_upi_vpa"] = "Enter a valid UPI address."
        else:
            second_upi_vpa = val2.strip() if isinstance(val2, str) else None
    cash_enabled = current.cash_enabled if current else False
    if "cash_enabled" in data:
        if not isinstance(data["cash_enabled"], bool):
            errors["cash_enabled"] = "Must be true or false."
        else:
            cash_enabled = data["cash_enabled"]
    cash_max_order_paise = current.cash_max_order_paise if current else 15000
    if "cash_max_order_paise" in data:
        value = data["cash_max_order_paise"]
        if isinstance(value, bool) or not isinstance(value, int) or value < 0:
            errors["cash_max_order_paise"] = "Must be a non-negative whole number of paise."
        else:
            cash_max_order_paise = value
    geofence_enabled = bool(current.geofence_enabled) if current is not None else False
    if "geofence_enabled" in data:
        if not isinstance(data["geofence_enabled"], bool):
            errors["geofence_enabled"] = "Must be true or false."
        else:
            geofence_enabled = data["geofence_enabled"]
    geofence_name = (current.geofence_name or DEFAULT_GEOFENCE_NAME) if current else DEFAULT_GEOFENCE_NAME
    if "geofence_name" in data:
        raw_gname = data["geofence_name"]
        cleaned_gname = " ".join(raw_gname.split()) if isinstance(raw_gname, str) else ""
        if not cleaned_gname:
            errors["geofence_name"] = "Must be a non-empty location name."
        elif len(cleaned_gname) > NAME_MAX_LENGTH_DETAILS:
            errors["geofence_name"] = f"Must be at most {NAME_MAX_LENGTH_DETAILS} characters."
        else:
            geofence_name = cleaned_gname
    geofence_lat = (
        float(current.geofence_lat) if (current and current.geofence_lat is not None) else DEFAULT_GEOFENCE_LAT
    )
    if "geofence_lat" in data:
        try:
            geofence_lat = round(parse_coordinate(data["geofence_lat"], "Latitude", -90.0, 90.0), 6)
        except ValueError as exc:
            errors["geofence_lat"] = str(exc)
    geofence_lng = (
        float(current.geofence_lng) if (current and current.geofence_lng is not None) else DEFAULT_GEOFENCE_LNG
    )
    if "geofence_lng" in data:
        try:
            geofence_lng = round(parse_coordinate(data["geofence_lng"], "Longitude", -180.0, 180.0), 6)
        except ValueError as exc:
            errors["geofence_lng"] = str(exc)
    geofence_radius_m = (
        int(current.geofence_radius_m)
        if (current and current.geofence_radius_m is not None)
        else DEFAULT_GEOFENCE_RADIUS_M
    )
    if "geofence_radius_m" in data:
        raw_radius = data["geofence_radius_m"]
        if isinstance(raw_radius, bool) or not isinstance(raw_radius, int):
            errors["geofence_radius_m"] = (
                f"Must be a whole number of meters between {MIN_GEOFENCE_RADIUS_M} and {MAX_GEOFENCE_RADIUS_M}."
            )
        elif raw_radius < MIN_GEOFENCE_RADIUS_M or raw_radius > MAX_GEOFENCE_RADIUS_M:
            errors["geofence_radius_m"] = (
                f"Must be between {MIN_GEOFENCE_RADIUS_M}m and {MAX_GEOFENCE_RADIUS_M}m."
            )
        else:
            geofence_radius_m = raw_radius

    if errors:
        raise ServiceValidationError(errors, "Canteen details are invalid.")
    if current is None:
        current = CanteenSettings(id=SINGLETON_ID)
        db.session.add(current)
    current.canteen_name, current.opens_at, current.closes_at = name, opens, closes
    current.is_accepting_orders = accepting
    current.closed_message = closed_message
    current.payment_provider = payment_provider
    current.merchant_display_name = merchant_display_name
    current.upi_vpa = upi_vpa
    current.second_canteen_enabled = second_canteen_enabled
    current.second_canteen_name = second_canteen_name
    current.second_merchant_display_name = second_merchant_display_name
    current.second_upi_vpa = second_upi_vpa
    current.cash_enabled = cash_enabled
    current.cash_max_order_paise = cash_max_order_paise
    current.geofence_enabled = geofence_enabled
    current.geofence_name = geofence_name
    current.geofence_lat = geofence_lat
    current.geofence_lng = geofence_lng
    if (
        current.geofence_enabled != geofence_enabled
        or current.geofence_lat != geofence_lat
        or current.geofence_lng != geofence_lng
        or current.geofence_radius_m != geofence_radius_m
    ):
        current.geofence_version = int(getattr(current, "geofence_version", 1) or 1) + 1
    current.geofence_radius_m = geofence_radius_m
    db.session.commit()
    invalidate_canteen_cache()
    return get_settings()
