# Business logic service for firebase service.
"""Server-side Firebase Realtime Database mirror for TrayUP orders.

The relational SQL database remains the source of truth. Firebase is a
server-managed live mirror; browser clients must not write order/payment data.
"""
from __future__ import annotations

import json
import os
import threading
import uuid
from datetime import datetime, timezone

from app.config import normalize_firebase_database_url

try:
    import firebase_admin
    from firebase_admin import credentials, db as firebase_db
except ImportError:  # Keep Firebase optional for local tests and disabled deployments.
    firebase_admin = None
    credentials = None
    firebase_db = None

from flask import current_app

_APP_EXTENSION_KEY = "trayup_firebase_app"


def initialize_firebase(app):
    """Initialize Firebase Admin only when explicitly enabled in configuration."""
    if not app.config.get("FIREBASE_ENABLED", False):
        app.extensions[_APP_EXTENSION_KEY] = None
        app.logger.info("Firebase Realtime Database integration is disabled.")
        return

    if firebase_admin is None:
        app.extensions[_APP_EXTENSION_KEY] = None
        app.logger.warning("FIREBASE_ENABLED=true but firebase-admin is not installed; continuing with SQL only.")
        return

    database_url = normalize_firebase_database_url(app.config.get("FIREBASE_DATABASE_URL") or "")
    credential_json = (app.config.get("FIREBASE_SERVICE_ACCOUNT_JSON") or "").strip()
    credential_path = app.config.get("FIREBASE_SERVICE_ACCOUNT_PATH")
    if not database_url:
        app.extensions[_APP_EXTENSION_KEY] = None
        app.logger.warning("FIREBASE_ENABLED=true without FIREBASE_DATABASE_URL; continuing with SQL only.")
        return

    credential = None
    if credential_json:
        try:
            credential = credentials.Certificate(json.loads(credential_json))
        except Exception:
            app.extensions[_APP_EXTENSION_KEY] = None
            app.logger.exception("FIREBASE_SERVICE_ACCOUNT_JSON is invalid; continuing with SQL only.")
            return
    elif credential_path and os.path.isfile(credential_path):
        credential = credentials.Certificate(credential_path)
    else:
        app.extensions[_APP_EXTENSION_KEY] = None
        app.logger.warning(
            "Firebase service-account credentials not found; continuing with SQL only."
        )
        return

    app_name = "trayup-admin-sdk"
    try:
        firebase_app = firebase_admin.get_app(app_name)
    except ValueError:
        try:
            firebase_app = firebase_admin.initialize_app(
                credential,
                {"databaseURL": database_url},
                name=app_name,
            )
        except Exception:
            app.extensions[_APP_EXTENSION_KEY] = None
            app.logger.exception("Failed to initialize Firebase Admin SDK; continuing with SQL only.")
            return
    app.extensions[_APP_EXTENSION_KEY] = firebase_app
    app.logger.info("Firebase Admin SDK initialized for TrayUP (%s).", database_url)


def firebase_is_enabled() -> bool:
    return bool(current_app.extensions.get(_APP_EXTENSION_KEY))


def _order_payload(order):
    """Return a deliberately limited payload: no phone, email, tokens or secrets."""
    created_at = order.created_at
    updated_at = order.updated_at
    if created_at and created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    if updated_at and updated_at.tzinfo is None:
        updated_at = updated_at.replace(tzinfo=timezone.utc)

    items = [{
        "menu_item_id": item.menu_item_id,
        "name": item.item_name_snapshot,
        "quantity": item.quantity,
    } for item in order.items]

    return {
        "order_id": order.id,
        "order_number": order.order_number,
        "order_status": order.order_status,
        "payment_status": order.payment_status,
        "total_paise": order.total_paise,
        "items": items,
        "created_at": created_at.isoformat() if created_at else None,
        "updated_at": updated_at.isoformat() if updated_at else None,
    }


def _write_order_mirror(firebase_app, order_id, payload, is_active_kitchen_order, logger):
    try:
        firebase_db.reference(f"orders/{order_id}", app=firebase_app).set(payload)
        kitchen_ref = firebase_db.reference(f"kitchen/orders/{order_id}", app=firebase_app)
        if is_active_kitchen_order:
            kitchen_ref.set(payload)
        else:
            kitchen_ref.delete()
        return True
    except Exception:
        if logger is not None:
            logger.exception(
                "Could not mirror TrayUP order %s to Firebase; SQL remains authoritative.",
                order_id,
            )
        return False


def sync_order_to_firebase(order):
    """Mirror a committed order. Firebase failure never rolls back SQL/payment.

    In non-testing environments, writes are dispatched asynchronously on a daemon
    thread so order placement and payment confirmation respond immediately.
    """
    if not firebase_is_enabled():
        return False

    try:
        payload = _order_payload(order)
        order_id = order.id
        is_active_kitchen_order = (
            order.payment_status == "paid"
            and order.order_status in {"received", "preparing", "ready"}
        )
        firebase_app = current_app.extensions[_APP_EXTENSION_KEY]
        logger = current_app.logger
        if current_app.testing:
            return _write_order_mirror(firebase_app, order_id, payload, is_active_kitchen_order, logger)
        threading.Thread(
            target=_write_order_mirror,
            args=(firebase_app, order_id, payload, is_active_kitchen_order, logger),
            daemon=True,
        ).start()
        return True
    except Exception:
        current_app.logger.exception(
            "Could not prepare Firebase mirror for TrayUP order %s; SQL remains authoritative.",
            getattr(order, "id", "unknown"),
        )
        return False


def firebase_connection_status():
    """Perform a small authenticated write/delete to verify actual RTDB access."""
    if not firebase_is_enabled():
        return {"enabled": False, "connected": False, "message": "Firebase integration is disabled."}
    try:
        firebase_app = current_app.extensions[_APP_EXTENSION_KEY]
        health_ref = firebase_db.reference(
            f"_system/health_checks/{uuid.uuid4().hex}", app=firebase_app
        )
        health_ref.set({
            "checked_at": datetime.now(timezone.utc).isoformat(),
            "service": "trayup-backend",
        })
        health_ref.delete()
        return {
            "enabled": True,
            "connected": True,
            "message": "Authenticated read/write access to Firebase Realtime Database is working.",
        }
    except Exception:
        current_app.logger.exception("Firebase connection health check failed.")
        return {
            "enabled": True,
            "connected": False,
            "message": "Firebase health check failed. Check the database URL, service-account key and database permissions.",
        }
