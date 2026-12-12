# Pytest automated test suite for test geofence.
"""Tests for campus geofencing (CMR University SOET location lock)."""

from app.extensions import db
from app.models.canteen import CanteenSettings
from app.models.menu import MenuItem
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


def test_public_geofence_hides_building_coordinates(app):
    client = app.test_client()
    res = client.get("/api/canteen/geofence")
    assert res.status_code == 200
    data = res.get_json()
    assert "lat" not in data
    assert "lng" not in data
    assert data["radius_m"] == 60
    assert data["max_accuracy_m"] == 30


def test_accuracy_aware_and_stale_location_rejection(app):
    import time

    settings = CanteenSettings(
        id=1,
        geofence_enabled=True,
        geofence_name="CMR University SOET Building",
        geofence_lat=13.11805,
        geofence_lng=77.66155,
        geofence_radius_m=60,
        geofence_max_accuracy_m=30,
    )
    db.session.add(settings)
    db.session.commit()
    clear_all_caches()

    client = app.test_client()

    # Poor GPS accuracy (e.g. 95m) must return 422 POOR_ACCURACY even if centre is inside radius
    poor = client.post(
        "/api/canteen/geofence/verify",
        json={"lat": 13.11805, "lng": 77.66155, "accuracy_m": 95, "timestamp": int(time.time() * 1000)},
    )
    assert poor.status_code == 422
    assert poor.get_json()["error"]["code"] == "POOR_ACCURACY"

    # Stale reading (> 60s old) must return 422 STALE_LOCATION
    stale_ms = int((time.time() - 180) * 1000)
    stale = client.post(
        "/api/canteen/geofence/verify",
        json={"lat": 13.11805, "lng": 77.66155, "accuracy_m": 12, "timestamp": stale_ms},
    )
    assert stale.status_code == 422
    assert stale.get_json()["error"]["code"] == "STALE_LOCATION"

    # Accurate fresh reading inside 60m radius succeeds and issues signed token
    good = client.post(
        "/api/canteen/geofence/verify",
        json={"lat": 13.11805, "lng": 77.66155, "accuracy_m": 12, "timestamp": int(time.time() * 1000)},
    )
    assert good.status_code == 200
    payload = good.get_json()["data"]
    assert payload["allowed"] is True
    assert isinstance(payload["location_token"], str) and len(payload["location_token"]) > 20


def test_admin_geofence_controls_validation_audit_and_override(app):
    admin = User(name="Geo Admin 2", email="geo-admin2@test.com", role=UserRole.ADMIN, is_active=True)
    admin.set_password("StrongPass123!")
    student = User(name="Geo Student 2", email="geo-student2@test.com", role=UserRole.STUDENT, is_active=True)
    student.set_password("StrongPass123!")
    kitchen = User(name="Geo Kitchen", email="geo-kitchen@test.com", role=UserRole.KITCHEN, is_active=True)
    kitchen.set_password("StrongPass123!")
    db.session.add_all([admin, student, kitchen])
    db.session.commit()

    # Non-admin roles are forbidden
    for non_admin in (student, kitchen):
        c = app.test_client()
        _login_as(c, non_admin)
        assert c.get("/api/admin/geofence").status_code == 403
        assert c.patch("/api/admin/geofence", json={"radius_m": 100}).status_code == 403
        assert c.get("/api/admin/geofence/audit").status_code == 403

    ac = app.test_client()
    _login_as(ac, admin, mfa_verified=True)

    # Reject out-of-bounds radii (<40, >200, negative, non-int)
    for bad_r in (0, -10, 39, 201, 500, "60", True):
        bad = ac.patch("/api/admin/geofence", json={"radius_m": bad_r})
        assert bad.status_code == 400

    # Valid radii 40, 60, 100, 150, 200 all succeed
    for valid_r in (40, 60, 100, 150, 200):
        ok = ac.patch("/api/admin/geofence", json={"enabled": True, "radius_m": valid_r})
        assert ok.status_code == 200
        assert ok.get_json()["data"]["radius_m"] == valid_r

    # Centre coordinate change without explicit confirmation is rejected
    unconfirmed = ac.patch("/api/admin/geofence", json={"lat": 13.11820, "lng": 77.66170})
    assert unconfirmed.status_code == 400

    # Centre coordinate change WITH explicit confirmation succeeds and is audited
    confirmed = ac.patch(
        "/api/admin/geofence",
        json={"lat": 13.11820, "lng": 77.66170, "confirm_centre_change": True},
    )
    assert confirmed.status_code == 200
    assert confirmed.get_json()["data"]["lat"] == 13.1182

    # Emergency override suspends blocking temporarily and is audited
    ov = ac.post("/api/admin/geofence/override", json={"duration_minutes": 30, "reason": "Campus GPS outage test"})
    assert ov.status_code == 200
    assert ov.get_json()["data"]["override_active"] is True

    pub = app.test_client().get("/api/canteen/geofence").get_json()
    assert pub["override_active"] is True
    assert pub["enabled"] is False

    # Clear override restores enforcement
    clr = ac.post("/api/admin/geofence/override", json={"clear": True})
    assert clr.status_code == 200
    assert clr.get_json()["data"]["override_active"] is False

    # Immutable audit log records changes, rejections, and overrides
    audit = ac.get("/api/admin/geofence/audit").get_json()["data"]["logs"]
    actions = {row["action"] for row in audit}
    assert "config_updated" in actions
    assert "config_update_rejected" in actions
    assert "override_activated" in actions
    assert "override_cleared" in actions


def test_cached_stale_header_honors_valid_signed_token_but_rejects_without_token(app):
    import time
    from app.services.geofence_service import issue_location_token

    cfg = {
        "enabled": True,
        "name": "CMR University SOET Building",
        "lat": 13.11805,
        "lng": 77.66155,
        "radius_m": 60,
        "max_accuracy_m": 30,
        "version": 1,
    }
    stale_ms = str(int((time.time() - 180) * 1000))
    headers_no_token = {
        "X-User-Lat": "13.11805",
        "X-User-Lng": "77.66155",
        "X-User-Accuracy": "12",
        "X-User-Location-Ts": stale_ms,
    }

    with app.app_context():
        # Without a valid token or session, stale header is rejected (422 STALE_LOCATION)
        ok_bad, err_bad = enforce_order_geofence({}, headers_no_token, {}, cfg=cfg, subject_id=42)
        assert ok_bad is False
        assert err_bad[0] == "STALE_LOCATION"
        assert err_bad[2] == 422

        # With a valid signed X-Location-Token for the same student, cached stale header is allowed
        token = issue_location_token(42, cfg, 5.0)
        headers_with_token = {**headers_no_token, "X-Location-Token": token}
        ok_good, _ = enforce_order_geofence({}, headers_with_token, {}, cfg=cfg, subject_id=42)
        assert ok_good is True

        # Token bound to a different user must still be rejected
        ok_wrong_user, err_wrong = enforce_order_geofence({}, headers_with_token, {}, cfg=cfg, subject_id=99)
        assert ok_wrong_user is False
        assert err_wrong[0] == "STALE_LOCATION"
