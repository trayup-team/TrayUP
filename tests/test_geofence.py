"""Tests for campus geofencing (CMR University SOET location lock)."""

from app.extensions import db
from app.models.canteen import CanteenSettings
<<<<<<< HEAD
from app.models.menu import MenuItem
=======
from app.models.menu_item import MenuItem
>>>>>>> 2113144 (Upgraded code)
from app.models.user import User, UserRole
from app.services.cache_service import clear_all_caches
from app.services.geofence_service import (
    DEFAULT_GEOFENCE_LAT,
    DEFAULT_GEOFENCE_LNG,
    DEFAULT_GEOFENCE_RADIUS_M,
    config_fingerprint,
    enforce_order_geofence,
    haversine_meters,
    has_valid_verified_session,
    parse_coordinates,
    store_verified_session,
    verify_coordinates,
)
from tests.session_helpers import issue_test_session


def _login_as(client, user, mfa_verified=False):
    with client.session_transaction() as sess:
        sess["_user_id"] = str(user.id)
        sess["_fresh"] = True
        sess["sid"] = issue_test_session(user)
        if mfa_verified:
            sess["mfa_verified"] = True


def test_haversine_and_verify_coordinates():
    cfg = {
        "enabled": True,
        "name": "CMR University SOET Building",
        "lat": DEFAULT_GEOFENCE_LAT,
        "lng": DEFAULT_GEOFENCE_LNG,
        "radius_m": 200,
    }
    assert haversine_meters(cfg["lat"], cfg["lng"], cfg["lat"], cfg["lng"]) == 0.0

    inside = verify_coordinates(cfg["lat"] + 0.0004, cfg["lng"], cfg=cfg)
    assert inside["allowed"] is True
    assert inside["distance_m"] < 60

    outside = verify_coordinates(cfg["lat"] + 0.005, cfg["lng"], cfg=cfg)
    assert outside["allowed"] is False
    assert outside["distance_m"] > 500


def test_parse_coordinates_rejects_bad_values():
    for bad_lat, bad_lng in [
        (None, 77.66),
        (True, 77.66),
        (13.11, False),
        (float("nan"), 77.66),
        (float("inf"), 77.66),
        (91.0, 77.66),
        (13.11, -181.0),
        ("abc", "77.66"),
    ]:
        try:
            parse_coordinates(bad_lat, bad_lng)
            assert False, f"Expected ValueError for {(bad_lat, bad_lng)}"
        except ValueError:
            pass


def test_session_verification_invalidates_when_config_changes():
    cfg_a = {"enabled": True, "name": "SOET", "lat": 13.11805, "lng": 77.66155, "radius_m": 200}
    cfg_b = {"enabled": True, "name": "SOET", "lat": 13.11805, "lng": 77.66155, "radius_m": 100}
    sess = {}
    store_verified_session(sess, cfg_a, 13.11805, 77.66155, 0.0, now=1000)
    assert has_valid_verified_session(sess, cfg_a, now=1200) is True
    assert has_valid_verified_session(sess, cfg_b, now=1200) is False
    assert has_valid_verified_session(sess, cfg_a, now=5000) is False
    assert config_fingerprint(cfg_a) != config_fingerprint(cfg_b)


def test_enforce_order_geofence_unit():
    cfg_off = {"enabled": False, "name": "SOET", "lat": 13.11805, "lng": 77.66155, "radius_m": 200}
    ok, err = enforce_order_geofence({}, {}, {}, cfg=cfg_off)
    assert ok is True and err is None

    cfg_on = {"enabled": True, "name": "SOET", "lat": 13.11805, "lng": 77.66155, "radius_m": 200}
    ok, err = enforce_order_geofence({}, {}, {}, cfg=cfg_on)
    assert ok is False and err[0] == "LOCATION_REQUIRED"

    ok, err = enforce_order_geofence({}, {"X-User-Lat": "13.20000", "X-User-Lng": "77.70000"}, {}, cfg=cfg_on)
    assert ok is False and err[0] == "OUTSIDE_GEOFENCE"

    sess = {}
    ok, res = enforce_order_geofence({}, {"X-User-Lat": "13.11805", "X-User-Lng": "77.66155"}, sess, cfg=cfg_on)
    assert ok is True and res["allowed"] is True
    # Subsequent call succeeds using the verified session pass.
    ok2, _ = enforce_order_geofence({}, {}, sess, cfg=cfg_on)
    assert ok2 is True


def test_geofence_default_off_and_admin_toggle(app):
    admin = User(name="Geo Admin", email="geo-admin@test.com", role=UserRole.ADMIN, is_active=True)
    admin.set_password("StrongPass123!")
    db.session.add(admin)
    db.session.commit()

    client = app.test_client()
    res = client.get("/api/canteen/geofence")
    assert res.status_code == 200
    data = res.get_json()
    assert data["enabled"] is False
    assert data["radius_m"] == DEFAULT_GEOFENCE_RADIUS_M

    _login_as(client, admin, mfa_verified=True)
    patch_res = client.patch(
        "/api/admin/canteen/settings",
        json={
            "geofence_enabled": True,
            "geofence_name": "CMR University SOET Building",
            "geofence_lat": 13.11805,
            "geofence_lng": 77.66155,
            "geofence_radius_m": 180,
        },
    )
    assert patch_res.status_code == 200
    clear_all_caches()

    res2 = client.get("/api/canteen/geofence")
    assert res2.status_code == 200
    data2 = res2.get_json()
    assert data2["enabled"] is True
    assert data2["radius_m"] == 180


def test_geofence_verify_and_order_enforcement(app):
    settings = CanteenSettings(
        id=1,
        geofence_enabled=True,
        geofence_name="CMR University SOET Building",
        geofence_lat=13.11805,
        geofence_lng=77.66155,
        geofence_radius_m=200,
    )
    student = User(name="Geo Student", email="geo-student@test.com", role=UserRole.STUDENT, is_active=True)
    student.set_password("StrongPass123!")
    item = MenuItem(name="Masala Dosa", category="Breakfast", price_paise=6000, is_available=True)
    db.session.add_all([settings, student, item])
    db.session.commit()
    clear_all_caches()

    client = app.test_client()
    _login_as(client, student)

    # Order without location confirmation is blocked.
    blocked = client.post("/api/orders", json={"items": [{"menu_item_id": item.id, "quantity": 1}]})
    assert blocked.status_code == 403
    assert blocked.get_json()["error"]["code"] == "LOCATION_REQUIRED"

    # Outside coordinates are rejected.
    outside = client.post("/api/canteen/geofence/verify", json={"lat": 12.9716, "lng": 77.5946})
    assert outside.status_code == 403
    assert outside.get_json()["error"]["code"] == "OUTSIDE_GEOFENCE"

    # Inside coordinates succeed and allow ordering.
    inside = client.post("/api/canteen/geofence/verify", json={"lat": 13.11805, "lng": 77.66155})
    assert inside.status_code == 200
    assert inside.get_json()["data"]["allowed"] is True
