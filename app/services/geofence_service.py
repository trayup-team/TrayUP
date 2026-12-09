"""Campus geofence distance math, coordinate validation, and enforcement helpers."""

import math
import time

EARTH_RADIUS_M = 6371000.0
DEFAULT_GEOFENCE_NAME = "CMR University SOET Building"
DEFAULT_GEOFENCE_LAT = 13.11805
DEFAULT_GEOFENCE_LNG = 77.66155
DEFAULT_GEOFENCE_RADIUS_M = 200
MIN_GEOFENCE_RADIUS_M = 30
MAX_GEOFENCE_RADIUS_M = 5000

SESSION_KEY = "geofence_verified"
SESSION_TTL_SECONDS = 1800


def haversine_meters(lat1, lng1, lat2, lng2):
    """Return great-circle distance in meters between two WGS-84 coordinates."""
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


def config_fingerprint(cfg):
    """Return a stable fingerprint of the active geofence perimeter."""
    return f"{float(cfg['lat']):.6f},{float(cfg['lng']):.6f},{int(cfg['radius_m'])}"


def get_geofence_config():
    """Return the active public geofence configuration from the cached canteen settings."""
    from app.services.canteen_service import get_geofence_settings

    return get_geofence_settings()


def verify_coordinates(raw_lat, raw_lng, cfg=None):
    """Check whether (raw_lat, raw_lng) falls inside the configured campus geofence.

    Note: Client-reported GPS accuracy is intentionally NOT added to the allowed radius
    so a client cannot bypass the geofence by reporting a huge accuracy value.
    """
    lat, lng = parse_coordinates(raw_lat, raw_lng)
    active_cfg = cfg if cfg is not None else get_geofence_config()
    distance_m = haversine_meters(lat, lng, float(active_cfg["lat"]), float(active_cfg["lng"]))
    radius_m = int(active_cfg["radius_m"])
    enabled = bool(active_cfg["enabled"])
    allowed = (not enabled) or (distance_m <= radius_m)
    return {
        "allowed": allowed,
        "enabled": enabled,
        "distance_m": round(distance_m, 1),
        "radius_m": radius_m,
        "name": active_cfg["name"],
        "lat": round(lat, 6),
        "lng": round(lng, 6),
    }


def store_verified_session(session_obj, cfg, lat, lng, distance_m, now=None):
    """Record a verified geofence pass in the Flask session."""
    ts = int(time.time() if now is None else now)
    session_obj[SESSION_KEY] = {
        "fp": config_fingerprint(cfg),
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


def extract_request_coords(payload, headers):
    """Extract (lat, lng) from payload['location'] or X-User-Lat/X-User-Lng headers, or None."""
    if isinstance(payload, dict) and isinstance(payload.get("location"), dict):
        loc = payload["location"]
        if "lat" in loc or "lng" in loc:
            return loc.get("lat"), loc.get("lng")
    if headers is not None:
        h_lat = headers.get("X-User-Lat")
        h_lng = headers.get("X-User-Lng")
        if h_lat is not None or h_lng is not None:
            return h_lat, h_lng
    return None


def enforce_order_geofence(payload, headers, session_obj, cfg=None):
    """Enforce campus geofence for student order creation.

    Returns (True, None_or_result) when allowed, or
    (False, (error_code, error_message, http_status)) when blocked.
    """
    active_cfg = cfg if cfg is not None else get_geofence_config()
    if not active_cfg.get("enabled"):
        return True, None

    coords = extract_request_coords(payload, headers)
    if coords is not None:
        raw_lat, raw_lng = coords
        try:
            result = verify_coordinates(raw_lat, raw_lng, cfg=active_cfg)
        except ValueError:
            clear_verified_session(session_obj)
            return False, (
                "INVALID_LOCATION",
                f"Location coordinates are invalid. Confirm your location inside {active_cfg['name']} to continue.",
                403,
            )
        if not result["allowed"]:
            clear_verified_session(session_obj)
            dist = int(round(result["distance_m"]))
            return False, (
                "OUTSIDE_GEOFENCE",
                f"Orders are only allowed inside {active_cfg['name']} (within {result['radius_m']}m). "
                f"You appear to be about {dist}m away.",
                403,
            )
        if session_obj is not None:
            store_verified_session(session_obj, active_cfg, result["lat"], result["lng"], result["distance_m"])
        return True, result

    if has_valid_verified_session(session_obj, active_cfg):
        return True, None

    return False, (
        "LOCATION_REQUIRED",
        f"Please confirm your location inside {active_cfg['name']} before placing an order.",
        403,
    )
