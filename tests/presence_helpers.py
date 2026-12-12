# Pytest automated test suite for presence helpers.
"""Compatibility helpers for order tests after removing GPS/presence verification."""
from app.services.order_service import create_order as _create_order


def presence_headers_for(client):
    return {}


def create_order_for(student_id, raw_items, idempotency_key=None):
    return _create_order(
        student_id,
        raw_items,
        idempotency_key=idempotency_key,
    )
