# Business logic service for cache service.
"""Thread-safe in-memory TTL cache for read-heavy public endpoints.

Designed to shield Supabase Free Tier connections under 10,000+ daily requests while keeping
memory bounded on Render Free Tier and invalidating immediately on admin or stock mutations.
"""

import copy
import threading
import time

from flask import current_app, has_app_context
from sqlalchemy import event
from sqlalchemy.orm import Session

DEFAULT_TTL_SECONDS = 45
_MISSING = object()
_HOOKS_LOCK = threading.Lock()
_HOOKS_REGISTERED = False


def _configured_ttl(default_ttl):
    if has_app_context():
        try:
            configured = int(current_app.config.get("PUBLIC_CACHE_TTL_SECONDS", default_ttl))
            if configured > 0:
                return configured
        except (TypeError, ValueError):
            pass
    return default_ttl


class TTLCache:
    """Bounded, thread-safe in-memory key-value cache with monotonic TTL expiration."""

    def __init__(self, default_ttl=DEFAULT_TTL_SECONDS, max_entries=128):
        self.default_ttl = default_ttl
        self.max_entries = max_entries
        self._lock = threading.RLock()
        self._store = {}

    def get(self, key, default=None):
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key, _MISSING)
            if entry is _MISSING:
                return default
            expires_at, value = entry
            if now >= expires_at:
                self._store.pop(key, None)
                return default
            return copy.deepcopy(value)

    def get_or_set(self, key, loader, ttl=None):
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key, _MISSING)
            if entry is not _MISSING:
                expires_at, value = entry
                if now < expires_at:
                    return copy.deepcopy(value)
                self._store.pop(key, None)

        computed = loader()
        effective_ttl = ttl if ttl is not None else _configured_ttl(self.default_ttl)
        expires_at = time.monotonic() + max(1, effective_ttl)
        stored_copy = copy.deepcopy(computed)
        with self._lock:
            if len(self._store) >= self.max_entries and key not in self._store:
                self._evict_locked(time.monotonic())
            self._store[key] = (expires_at, stored_copy)
        return copy.deepcopy(stored_copy)

    def set(self, key, value, ttl=None):
        effective_ttl = ttl if ttl is not None else _configured_ttl(self.default_ttl)
        expires_at = time.monotonic() + max(1, effective_ttl)
        with self._lock:
            if len(self._store) >= self.max_entries and key not in self._store:
                self._evict_locked(time.monotonic())
            self._store[key] = (expires_at, copy.deepcopy(value))

    def delete(self, key):
        with self._lock:
            self._store.pop(key, None)

    def clear(self):
        with self._lock:
            self._store.clear()

    def _evict_locked(self, now):
        expired = [k for k, (exp, _) in self._store.items() if now >= exp]
        for k in expired:
            self._store.pop(k, None)
        while len(self._store) >= self.max_entries:
            oldest_key = next(iter(self._store))
            self._store.pop(oldest_key, None)


menu_cache = TTLCache(default_ttl=DEFAULT_TTL_SECONDS, max_entries=128)
category_cache = TTLCache(default_ttl=DEFAULT_TTL_SECONDS, max_entries=32)
canteen_cache = TTLCache(default_ttl=DEFAULT_TTL_SECONDS, max_entries=32)


def invalidate_menu_cache():
    """Clear cached public menu catalogs, item details, and category item counts."""
    menu_cache.clear()
    category_cache.clear()


def invalidate_category_cache():
    """Clear cached categories and public menu catalogs (sort order / renamed categories)."""
    category_cache.clear()
    menu_cache.clear()


def invalidate_canteen_cache():
    """Clear cached canteen status/hours/settings and public menu outlet metadata."""
    canteen_cache.clear()
    menu_cache.clear()


def clear_all_caches():
    canteen_cache.clear()
    category_cache.clear()
    menu_cache.clear()


def register_cache_invalidation_hooks():
    """Attach SQLAlchemy session hooks so direct ORM mutations also invalidate caches on commit."""
    global _HOOKS_REGISTERED
    with _HOOKS_LOCK:
        if _HOOKS_REGISTERED:
            return
        _HOOKS_REGISTERED = True

    @event.listens_for(Session, "after_flush")
    def _track_pending_mutations(session, _flush_context):
        pending = session.info.setdefault("_cache_invalidations", set())
        for obj in (*session.new, *session.dirty, *session.deleted):
            cls_name = obj.__class__.__name__
            if cls_name in {"MenuItem", "StockReservation"}:
                pending.add("menu")
            elif cls_name == "MenuCategory":
                pending.add("category")
            elif cls_name == "CanteenSettings":
                pending.add("canteen")
            elif cls_name in {"Order", "OrderItem"}:
                pending.add("popular")

    @event.listens_for(Session, "after_commit")
    def _apply_pending_invalidations(session):
        pending = session.info.pop("_cache_invalidations", None)
        if not pending:
            return
        if "canteen" in pending:
            invalidate_canteen_cache()
        if "category" in pending:
            invalidate_category_cache()
        if "menu" in pending:
            invalidate_menu_cache()
        elif "popular" in pending:
            for period in ("day", "week", "month"):
                menu_cache.delete(("popular", period))

    @event.listens_for(Session, "after_rollback")
    def _clear_pending_invalidations(session):
        session.info.pop("_cache_invalidations", None)
