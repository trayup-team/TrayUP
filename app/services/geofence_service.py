# Business logic service for geofence service.
"""Building-level geofence verification, accuracy policy, signed tokens, and audit logging.

Authoritative building centre:
CMR University — School of Engineering and Technology (SOET Building),
near the lake, Bagalur Main Road, Bengaluru, Karnataka, India.
Horizontal distance only (Haversine) so all 5 floors are covered equally.
"""

from datetime import datetime, timedelta, timezone
import json
import math
import secrets
import time

from flask import current_app
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer

from app.extensions import db
from app.models.canteen import CanteenSettings
from app.models.geofence_audit import GeofenceAuditLog
from app.models.user import User
from app.services.cache_service import invalidate_canteen_cache
from app.services.errors import ServiceValidationError

EARTH_RADIUS_M = 6371000.0
DEFAULT_GEOFENCE_NAME = "CMR University SOET Building"
DEFAULT_GEOFENCE_LAT = 13.119126
DEFAULT_GEOFENCE_LNG = 77.660266
DEFAULT_GEOFENCE_RADIUS_M = 60
MIN_GEOFENCE_RADIUS_M = 40
MAX_GEOFENCE_RADIUS_M = 200

DEFAULT_MAX_ACCURACY_M = 30
MIN_MAX_ACCURACY_M = 10
MAX_MAX_ACCURACY_M = 150

MAX_READING_AGE_SECONDS = 60
MAX_FUTURE_SKEW_SECONDS = 30
LOCATION_TOKEN_TTL_SECONDS = 600  # 10-minute short-lived signed location token
SESSION_KEY = "geofence_verified"
SESSION_TTL_SECONDS = 1800  # 30-minute session cap (also bound to config version)

MSG_OUTSIDE = (
    "TrayUP is currently available only within the authorized SOET Building area. "
    "Please enter the permitted location and try again."
)
MSG_PERMISSION_REQUIRED = (
    "Location permission is required to verify your access to TrayUP. "
    "Please enable location access and try again."
)
MSG_POOR_ACCURACY = (
    "We couldn't accurately verify your location. "
    "Please move to an area with a clearer location signal and retry."
)
MSG_STALE_LOCATION = (
    "Your location reading is too old. Please refresh your GPS reading and try again."
)


def utcnow():
    return datetime.now(timezone.utc)


def _as_utc(dt):
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def haversine_meters(lat1, lng1, lat2, lng2):
    """Return horizontal great-circle distance in meters between two WGS-84 coordinates."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)

    sin_half_phi = math.sin(d_phi / 2.0)
    sin_half_lambda = math.sin(d_lambda / 2.0)
    a = sin_half_phi * sin_half_phi + math.cos(phi1) * math.cos(phi2) * sin_half_lambda * sin_half_lambda
    a = min(1.0, max(0.0, a))
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return EARTH_RADIUS_M * c


def parse_coordinate(raw, label, min_val, max_val):
    """Parse a finite numeric coordinate, rejecting booleans, NaN, Inf, and out-of-range values."""
    if raw is None or isinstance(raw, bool):
        raise ValueError(f"{label} must be a number between {min_val} and {max_val}.")
    try:
        value = float(raw)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{label} must be a number between {min_val} and {max_val}.") from exc
    if not math.isfinite(value) or value < min_val or value > max_val:
        raise ValueError(f"{label} must be between {min_val} and {max_val}.")
    return value


def parse_coordinates(raw_lat, raw_lng):
    """Validate and return a (lat, lng) float tuple."""
    lat = parse_coordinate(raw_lat, "Latitude", -90.0, 90.0)
    lng = parse_coordinate(raw_lng, "Longitude", -180.0, 180.0)
    return lat, lng


def parse_accuracy(raw_accuracy):
    """Validate optional client-reported horizontal accuracy in metres."""
    if raw_accuracy is None:
        return None
    if isinstance(raw_accuracy, bool):
        raise ValueError("Location accuracy must be a non-negative number.")
    try:
        val = float(raw_accuracy)
    except (TypeError, ValueError) as exc:
        raise ValueError("Location accuracy must be a non-negative number.") from exc
    if not math.isfinite(val) or val < 0 or val > 10000:
        raise ValueError("Location accuracy is out of valid range.")
    return val


def check_reading_freshness(reading_timestamp_ms, now=None):
    """Return True if optional client reading timestamp (epoch ms) is fresh."""
    if reading_timestamp_ms is None:
        return True
    if isinstance(reading_timestamp_ms, bool):
        return False
    try:
        ts_ms = float(reading_timestamp_ms)
    except (TypeError, ValueError):
        return False
    if not math.isfinite(ts_ms) or ts_ms <= 0:
        return False
    now_s = time.time() if now is None else float(now)
    age_s = now_s - (ts_ms / 1000.0)
    return -MAX_FUTURE_SKEW_SECONDS <= age_s <= MAX_READING_AGE_SECONDS


def is_override_active(cfg, now_dt=None):
    """Return True if an admin-activated emergency override is currently active."""
    raw = cfg.get("override_until") if isinstance(cfg, dict) else None
    if not raw:
        return False
    if isinstance(raw, str):
        try:
            until = _as_utc(datetime.fromisoformat(raw))
        except ValueError:
            return False
    else:
        until = _as_utc(raw)
    current = utcnow() if now_dt is None else _as_utc(now_dt)
    return bool(until and until > current)


def config_fingerprint(cfg):
    """Return a stable fingerprint of the active geofence perimeter and config version."""
    ver = int(cfg.get("version", 1))
    max_acc = int(cfg.get("max_accuracy_m", DEFAULT_MAX_ACCURACY_M))
    return f"{float(cfg['lat']):.6f},{float(cfg['lng']):.6f},{int(cfg['radius_m'])},{max_acc},v{ver}"


def get_geofence_config():
    """Return the authoritative backend geofence configuration (includes coordinates)."""
    from app.services.canteen_service import get_geofence_settings

    return get_geofence_settings()


def get_public_geofence_status():
    """Return privacy-hardened geofence status for student/public callers (no coordinates)."""
    cfg = get_geofence_config()
    override_on = is_override_active(cfg)
    return {
        "enabled": bool(cfg["enabled"]) and not override_on,
        "configured_enabled": bool(cfg["enabled"]),
        "override_active": override_on,
        "name": cfg["name"],
        "radius_m": int(cfg["radius_m"]),
        "max_accuracy_m": int(cfg.get("max_accuracy_m", DEFAULT_MAX_ACCURACY_M)),
        "version": int(cfg.get("version", 1)),
    }


def verify_coordinates(raw_lat, raw_lng, cfg=None, accuracy_m=None, reading_timestamp_ms=None, now=None):
    """Evaluate (lat, lng, accuracy_m, freshness) against the authoritative building geofence.

    Accuracy-aware policy:
    - Poor GPS accuracy (> max_accuracy_m) NEVER grants access by overlapping the circle.
    - Poor GPS accuracy returns uncertain=True, code='POOR_ACCURACY' so the client retries.
    - Stale readings (> 60s old) return uncertain=True, code='STALE_LOCATION'.
    - Accurate readings inside radius_m return allowed=True.
    - Accurate readings outside radius_m return allowed=False, code='OUTSIDE_GEOFENCE'.
    """
    lat, lng = parse_coordinates(raw_lat, raw_lng)
    acc = parse_accuracy(accuracy_m)
    active_cfg = cfg if cfg is not None else get_geofence_config()
    radius_m = int(active_cfg["radius_m"])
    max_acc_m = int(active_cfg.get("max_accuracy_m", DEFAULT_MAX_ACCURACY_M))
    enabled = bool(active_cfg["enabled"])
    override_on = is_override_active(active_cfg)

    distance_m = haversine_meters(lat, lng, float(active_cfg["lat"]), float(active_cfg["lng"]))

    if not enabled or override_on:
        return {
            "allowed": True,
            "uncertain": False,
            "code": "OVERRIDE_ACTIVE" if override_on else "GEOFENCE_DISABLED",
            "enabled": enabled,
            "override_active": override_on,
            "distance_m": round(distance_m, 1),
            "radius_m": radius_m,
            "accuracy_m": round(acc, 1) if acc is not None else None,
            "max_accuracy_m": max_acc_m,
            "name": active_cfg["name"],
            "version": int(active_cfg.get("version", 1)),
            "lat": round(lat, 6),
            "lng": round(lng, 6),
        }

    if not check_reading_freshness(reading_timestamp_ms, now=now):
        return {
            "allowed": False,
            "uncertain": True,
            "code": "STALE_LOCATION",
            "message": MSG_STALE_LOCATION,
            "enabled": True,
            "override_active": False,
            "distance_m": round(distance_m, 1),
            "radius_m": radius_m,
            "accuracy_m": round(acc, 1) if acc is not None else None,
            "max_accuracy_m": max_acc_m,
            "name": active_cfg["name"],
            "version": int(active_cfg.get("version", 1)),
            "lat": round(lat, 6),
            "lng": round(lng, 6),
        }

    if acc is not None and acc > max_acc_m:
        return {
            "allowed": False,
            "uncertain": True,
            "code": "POOR_ACCURACY",
            "message": MSG_POOR_ACCURACY,
            "enabled": True,
            "override_active": False,
            "distance_m": round(distance_m, 1),
            "radius_m": radius_m,
            "accuracy_m": round(acc, 1),
            "max_accuracy_m": max_acc_m,
            "name": active_cfg["name"],
            "version": int(active_cfg.get("version", 1)),
            "lat": round(lat, 6),
            "lng": round(lng, 6),
        }

    allowed = distance_m <= radius_m
    return {
        "allowed": allowed,
        "uncertain": False,
        "code": "VERIFIED" if allowed else "OUTSIDE_GEOFENCE",
        "message": "Location verified inside the authorized SOET Building area." if allowed else MSG_OUTSIDE,
        "enabled": True,
        "override_active": False,
        "distance_m": round(distance_m, 1),
        "radius_m": radius_m,
        "accuracy_m": round(acc, 1) if acc is not None else None,
        "max_accuracy_m": max_acc_m,
        "name": active_cfg["name"],
        "version": int(active_cfg.get("version", 1)),
        "lat": round(lat, 6),
        "lng": round(lng, 6),
    }


def _token_serializer():
    secret = current_app.config.get("SECRET_KEY") or ""
    return URLSafeTimedSerializer(secret_key=secret, salt="trayup-location-auth-v1")


def issue_location_token(subject_id, cfg, distance_m, now=None):
    """Issue a short-lived signed location verification token bound to subject + config version."""
    iat = int(time.time() if now is None else now)
    payload = {
        "sub": str(subject_id or "anon"),
        "fp": config_fingerprint(cfg),
        "ver": int(cfg.get("version", 1)),
        "iat": iat,
        "exp": iat + LOCATION_TOKEN_TTL_SECONDS,
        "jti": secrets.token_hex(8),
        "d": round(float(distance_m), 1),
    }
    return _token_serializer().dumps(payload)


def verify_location_token(token, subject_id, cfg, now=None):
    """Validate a signed location token against expiry, subject binding, and config version."""
    if not token or not isinstance(token, str):
        return False
    try:
        data = _token_serializer().loads(token, max_age=LOCATION_TOKEN_TTL_SECONDS)
    except (BadSignature, SignatureExpired):
        return False
    if not isinstance(data, dict):
        return False
    expected_sub = str(subject_id or "anon")
    if data.get("sub") != expected_sub:
        return False
    if data.get("fp") != config_fingerprint(cfg):
        return False
    if int(data.get("ver", -1)) != int(cfg.get("version", 1)):
        return False
    current_ts = int(time.time() if now is None else now)
    exp = data.get("exp")
    if not isinstance(exp, (int, float)) or current_ts > int(exp):
        return False
    return True


def store_verified_session(session_obj, cfg, lat, lng, distance_m, now=None):
    """Record a verified geofence pass in the server-side Flask session."""
    ts = int(time.time() if now is None else now)
    session_obj[SESSION_KEY] = {
        "fp": config_fingerprint(cfg),
        "ver": int(cfg.get("version", 1)),
        "ts": ts,
        "lat": round(float(lat), 6),
        "lng": round(float(lng), 6),
        "distance_m": round(float(distance_m), 1),
    }


def clear_verified_session(session_obj):
    """Remove any cached geofence verification from the Flask session."""
    if session_obj is not None:
        session_obj.pop(SESSION_KEY, None)


def has_valid_verified_session(session_obj, cfg, now=None):
    """Return True if the session holds a fresh geofence pass matching the current config."""
    if not session_obj:
        return False
    entry = session_obj.get(SESSION_KEY)
    if not isinstance(entry, dict):
        return False
    if entry.get("fp") != config_fingerprint(cfg):
        return False
    ts = entry.get("ts")
    if isinstance(ts, bool) or not isinstance(ts, (int, float)):
        return False
    current_ts = int(time.time() if now is None else now)
    return 0 <= (current_ts - int(ts)) <= SESSION_TTL_SECONDS


def extract_request_location(payload, headers):
    """Extract (lat, lng, accuracy_m, timestamp_ms) from request JSON or headers, or None."""
    if isinstance(payload, dict) and isinstance(payload.get("location"), dict):
        loc = payload["location"]
        if "lat" in loc or "lng" in loc:
            return (
                loc.get("lat"),
                loc.get("lng"),
                loc.get("accuracy_m", loc.get("accuracy")),
                loc.get("timestamp", loc.get("timestamp_ms")),
            )
    if headers is not None:
        h_lat = headers.get("X-User-Lat")
        h_lng = headers.get("X-User-Lng")
        if h_lat is not None or h_lng is not None:
            return (
                h_lat,
                h_lng,
                headers.get("X-User-Accuracy"),
                headers.get("X-User-Location-Ts"),
            )
    return None


def extract_request_coords(payload, headers):
    """Backwards-compatible helper returning (lat, lng) or None."""
    loc = extract_request_location(payload, headers)
    if loc is None:
        return None
    return loc[0], loc[1]


def enforce_order_geofence(payload, headers, session_obj, cfg=None, subject_id=None):
    """Authoritative server-side geofence enforcement for protected student operations.

    Returns (True, None_or_result) when allowed, or
    (False, (error_code, error_message, http_status)) when blocked.
    """
    active_cfg = cfg if cfg is not None else get_geofence_config()
    if not active_cfg.get("enabled") or is_override_active(active_cfg):
        return True, None

    token = headers.get("X-Location-Token") if headers is not None else None
    has_valid_pass = bool(
        (token and verify_location_token(token, subject_id, active_cfg))
        or has_valid_verified_session(session_obj, active_cfg)
    )

    loc = extract_request_location(payload, headers)
    if loc is not None:
        raw_lat, raw_lng, raw_acc, raw_ts = loc
        is_body_loc = isinstance(payload, dict) and isinstance(payload.get("location"), dict)
        # If cached headers carry an older timestamp (>60s) from when the student passed the gate,
        # honor an active signed X-Location-Token or server session instead of falsely rejecting.
        if not is_body_loc and raw_ts is not None and not check_reading_freshness(raw_ts) and has_valid_pass:
            return True, None
        try:
            result = verify_coordinates(
                raw_lat,
                raw_lng,
                cfg=active_cfg,
                accuracy_m=raw_acc,
                reading_timestamp_ms=raw_ts,
            )
        except ValueError:
            clear_verified_session(session_obj)
            return False, (
                "INVALID_LOCATION",
                "Location coordinates are invalid. Please refresh your location and try again.",
                403,
            )
        if not result["allowed"]:
            clear_verified_session(session_obj)
            code = result.get("code") or "OUTSIDE_GEOFENCE"
            if code == "POOR_ACCURACY":
                return False, ("POOR_ACCURACY", MSG_POOR_ACCURACY, 422)
            if code == "STALE_LOCATION":
                return False, ("STALE_LOCATION", MSG_STALE_LOCATION, 422)
            return False, ("OUTSIDE_GEOFENCE", MSG_OUTSIDE, 403)
        if session_obj is not None:
            store_verified_session(session_obj, active_cfg, result["lat"], result["lng"], result["distance_m"])
        return True, result

    if has_valid_pass:
        return True, None

    return False, ("LOCATION_REQUIRED", MSG_PERMISSION_REQUIRED, 403)


# ---------- Immutable Audit Logging & Admin Configuration ----------

def record_geofence_audit(
    *,
    admin_id=None,
    action,
    status="success",
    previous_radius_m=None,
    new_radius_m=None,
    previous_lat=None,
    previous_lng=None,
    new_lat=None,
    new_lng=None,
    previous_enabled=None,
    new_enabled=None,
    metadata=None,
    commit=True,
):
    """Append an immutable audit entry to geofence_audit_logs."""
    entry = GeofenceAuditLog(
        admin_id=admin_id,
        action=str(action)[:64],
        status=str(status)[:24],
        previous_radius_m=previous_radius_m,
        new_radius_m=new_radius_m,
        previous_lat=previous_lat,
        previous_lng=previous_lng,
        new_lat=new_lat,
        new_lng=new_lng,
        previous_enabled=previous_enabled,
        new_enabled=new_enabled,
        metadata_json=json.dumps(metadata, default=str) if metadata else None,
    )
    db.session.add(entry)
    if commit:
        db.session.commit()
    return entry


def get_admin_geofence_payload():
    """Return full authoritative geofence config + status metadata for Admins only."""
    row = db.session.get(CanteenSettings, 1)
    cfg = get_geofence_config()
    updated_by_name = None
    if row and row.geofence_updated_by_id:
        admin = db.session.get(User, row.geofence_updated_by_id)
        if admin:
            updated_by_name = admin.name
    override_until = _as_utc(row.geofence_override_until) if row and row.geofence_override_until else None
    override_active = bool(override_until and override_until > utcnow())
    return {
        "enabled": bool(cfg["enabled"]),
        "name": cfg["name"],
        "lat": float(cfg["lat"]),
        "lng": float(cfg["lng"]),
        "radius_m": int(cfg["radius_m"]),
        "min_radius_m": MIN_GEOFENCE_RADIUS_M,
        "max_radius_m": MAX_GEOFENCE_RADIUS_M,
        "default_radius_m": DEFAULT_GEOFENCE_RADIUS_M,
        "max_accuracy_m": int(cfg.get("max_accuracy_m", DEFAULT_MAX_ACCURACY_M)),
        "version": int(cfg.get("version", 1)),
        "updated_at": _as_utc(row.geofence_updated_at).isoformat() if row and row.geofence_updated_at else None,
        "updated_by_id": row.geofence_updated_by_id if row else None,
        "updated_by_name": updated_by_name,
        "override_active": override_active,
        "override_until": override_until.isoformat() if override_active else None,
        "override_reason": row.geofence_override_reason if (row and override_active) else None,
    }


def update_admin_geofence(data, admin_id, ip_address=None):
    """Validate, persist, version-bump, and audit an admin geofence configuration change."""
    if not isinstance(data, dict) or not data:
        raise ServiceValidationError({"body": "Provide at least one geofence field to update."}, "Invalid geofence update.")

    allowed_fields = {
        "enabled",
        "name",
        "radius_m",
        "max_accuracy_m",
        "lat",
        "lng",
        "confirm_centre_change",
    }
    unknown = sorted(set(data) - allowed_fields)
    errors = {}
    if unknown:
        errors["unknown_fields"] = f"Unsupported fields: {', '.join(unknown)}."

    row = db.session.get(CanteenSettings, 1)
    if row is None:
        row = CanteenSettings(id=1)
        db.session.add(row)
        db.session.flush()

    prev_radius = int(row.geofence_radius_m)
    prev_lat = float(row.geofence_lat)
    prev_lng = float(row.geofence_lng)
    prev_enabled = bool(row.geofence_enabled)

    new_enabled = prev_enabled
    new_name = row.geofence_name
    new_radius = prev_radius
    new_max_acc = int(getattr(row, "geofence_max_accuracy_m", DEFAULT_MAX_ACCURACY_M) or DEFAULT_MAX_ACCURACY_M)
    new_lat = prev_lat
    new_lng = prev_lng

    if "enabled" in data:
        if not isinstance(data["enabled"], bool):
            errors["enabled"] = "Must be true or false."
        else:
            new_enabled = data["enabled"]

    if "name" in data:
        raw_name = data["name"]
        cleaned = " ".join(raw_name.split()) if isinstance(raw_name, str) else ""
        if not cleaned or len(cleaned) > 120:
            errors["name"] = "Must be between 1 and 120 characters."
        else:
            new_name = cleaned

    if "radius_m" in data:
        raw_r = data["radius_m"]
        if isinstance(raw_r, bool) or not isinstance(raw_r, int) or raw_r < MIN_GEOFENCE_RADIUS_M or raw_r > MAX_GEOFENCE_RADIUS_M:
            errors["radius_m"] = f"Radius must be an integer between {MIN_GEOFENCE_RADIUS_M} and {MAX_GEOFENCE_RADIUS_M} metres."
        else:
            new_radius = raw_r

    if "max_accuracy_m" in data:
        raw_acc = data["max_accuracy_m"]
        if isinstance(raw_acc, bool) or not isinstance(raw_acc, int) or raw_acc < MIN_MAX_ACCURACY_M or raw_acc > MAX_MAX_ACCURACY_M:
            errors["max_accuracy_m"] = f"Accuracy threshold must be an integer between {MIN_MAX_ACCURACY_M} and {MAX_MAX_ACCURACY_M} metres."
        else:
            new_max_acc = raw_acc

    centre_changed = False
    if "lat" in data or "lng" in data:
        try:
            cand_lat = parse_coordinate(data.get("lat", prev_lat), "Latitude", -90.0, 90.0)
            cand_lng = parse_coordinate(data.get("lng", prev_lng), "Longitude", -180.0, 180.0)
            if abs(cand_lat - prev_lat) > 1e-6 or abs(cand_lng - prev_lng) > 1e-6:
                centre_changed = True
                if data.get("confirm_centre_change") is not True:
                    errors["confirm_centre_change"] = (
                        "Explicit confirmation (confirm_centre_change: true) is required to modify the SOET Building coordinates."
                    )
                else:
                    new_lat = round(cand_lat, 6)
                    new_lng = round(cand_lng, 6)
        except ValueError as exc:
            errors["coordinates"] = str(exc)

    if errors:
        record_geofence_audit(
            admin_id=admin_id,
            action="config_update_rejected",
            status="failed",
            previous_radius_m=prev_radius,
            new_radius_m=data.get("radius_m") if isinstance(data.get("radius_m"), int) and not isinstance(data.get("radius_m"), bool) else None,
            previous_enabled=prev_enabled,
            metadata={"errors": errors, "ip": ip_address},
            commit=True,
        )
        raise ServiceValidationError(errors, "Geofence configuration update is invalid.")

    row.geofence_enabled = new_enabled
    row.geofence_name = new_name
    row.geofence_radius_m = new_radius
    row.geofence_max_accuracy_m = new_max_acc
    row.geofence_lat = new_lat
    row.geofence_lng = new_lng
    row.geofence_version = int(row.geofence_version or 1) + 1
    row.geofence_updated_at = utcnow()
    row.geofence_updated_by_id = admin_id

    record_geofence_audit(
        admin_id=admin_id,
        action="config_updated",
        status="success",
        previous_radius_m=prev_radius,
        new_radius_m=new_radius,
        previous_lat=prev_lat if centre_changed else None,
        previous_lng=prev_lng if centre_changed else None,
        new_lat=new_lat if centre_changed else None,
        new_lng=new_lng if centre_changed else None,
        previous_enabled=prev_enabled,
        new_enabled=new_enabled,
        metadata={
            "max_accuracy_m": new_max_acc,
            "version": row.geofence_version,
            "centre_changed": centre_changed,
            "ip": ip_address,
        },
        commit=False,
    )
    db.session.commit()
    invalidate_canteen_cache()
    return get_admin_geofence_payload()


def set_admin_geofence_override(data, admin_id, ip_address=None):
    """Activate or clear a time-limited, audited emergency geofence override."""
    if not isinstance(data, dict):
        raise ServiceValidationError({"body": "Request body must be a JSON object."}, "Invalid override request.")

    row = db.session.get(CanteenSettings, 1)
    if row is None:
        row = CanteenSettings(id=1)
        db.session.add(row)
        db.session.flush()

    if data.get("clear") is True:
        row.geofence_override_until = None
        row.geofence_override_reason = None
        row.geofence_version = int(row.geofence_version or 1) + 1
        row.geofence_updated_at = utcnow()
        row.geofence_updated_by_id = admin_id
        record_geofence_audit(
            admin_id=admin_id,
            action="override_cleared",
            status="success",
            previous_radius_m=int(row.geofence_radius_m),
            new_radius_m=int(row.geofence_radius_m),
            metadata={"ip": ip_address},
            commit=False,
        )
        db.session.commit()
        invalidate_canteen_cache()
        return get_admin_geofence_payload()

    duration_minutes = data.get("duration_minutes")
    reason = data.get("reason")
    errors = {}
    if isinstance(duration_minutes, bool) or not isinstance(duration_minutes, int) or duration_minutes < 5 or duration_minutes > 120:
        errors["duration_minutes"] = "Emergency override duration must be between 5 and 120 minutes."
    cleaned_reason = " ".join(reason.split()) if isinstance(reason, str) else ""
    if len(cleaned_reason) < 5 or len(cleaned_reason) > 200:
        errors["reason"] = "Provide a clear reason (5 to 200 characters) for activating emergency override."
    if errors:
        raise ServiceValidationError(errors, "Invalid emergency override request.")

    until = utcnow() + timedelta(minutes=duration_minutes)
    row.geofence_override_until = until
    row.geofence_override_reason = cleaned_reason
    row.geofence_version = int(row.geofence_version or 1) + 1
    row.geofence_updated_at = utcnow()
    row.geofence_updated_by_id = admin_id
    record_geofence_audit(
        admin_id=admin_id,
        action="override_activated",
        status="success",
        previous_radius_m=int(row.geofence_radius_m),
        new_radius_m=int(row.geofence_radius_m),
        metadata={"duration_minutes": duration_minutes, "override_until": until.isoformat(), "reason": cleaned_reason, "ip": ip_address},
        commit=False,
    )
    db.session.commit()
    invalidate_canteen_cache()
    return get_admin_geofence_payload()


def list_geofence_audit_logs(limit=50):
    """Return most recent immutable geofence audit log rows."""
    safe_limit = max(1, min(int(limit or 50), 200))
    rows = GeofenceAuditLog.query.order_by(GeofenceAuditLog.id.desc()).limit(safe_limit).all()
    admin_ids = {r.admin_id for r in rows if r.admin_id}
    admins = {u.id: u.name for u in User.query.filter(User.id.in_(admin_ids)).all()} if admin_ids else {}
    result = []
    for r in rows:
        meta = None
        if r.metadata_json:
            try:
                meta = json.loads(r.metadata_json)
            except ValueError:
                meta = {"raw": r.metadata_json}
        result.append({
            "id": r.id,
            "admin_id": r.admin_id,
            "admin_name": admins.get(r.admin_id) if r.admin_id else "System",
            "action": r.action,
            "status": r.status,
            "previous_radius_m": r.previous_radius_m,
            "new_radius_m": r.new_radius_m,
            "previous_lat": r.previous_lat,
            "previous_lng": r.previous_lng,
            "new_lat": r.new_lat,
            "new_lng": r.new_lng,
            "previous_enabled": r.previous_enabled,
            "new_enabled": r.new_enabled,
            "metadata": meta,
            "created_at": _as_utc(r.created_at).isoformat() if r.created_at else None,
        })
    return result
