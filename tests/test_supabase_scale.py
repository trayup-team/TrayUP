# Pytest automated test suite for test supabase scale.
"""Tests for Supabase PostgreSQL pooler configuration, read-heavy TTL caching, indexes, and 7-day retention."""

from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path

from sqlalchemy import event, inspect
from sqlalchemy.pool import NullPool

from app.config import build_engine_options, normalize_database_url
from app.extensions import db
from app.models.game_token import GameSession, TokenTransaction
from app.models.user import User
from app.services.cache_service import TTLCache, clear_all_caches
from app.services.category_service import list_categories
from app.services.time_utils import utcnow
from tests.session_helpers import issue_test_session

ROOT = Path(__file__).resolve().parent.parent


def _admin_client(app):
    admin = User(
        name="Scale Admin",
        email="scale-admin@test.com",
        role="ADMIN",
        is_active=True,
        mfa_enabled=True,
        mfa_secret="JBSWY3DPEHPK3PXP",
    )
    admin.set_password("StrongPass123!")
    db.session.add(admin)
    db.session.commit()
    client = app.test_client()
    with client.session_transaction() as sess:
        sess["_user_id"] = str(admin.id)
        sess["_fresh"] = True
        sess["sid"] = issue_test_session(admin, mfa_verified=True)
    return client


def _count_queries(fn):
    statements = []

    def _before_cursor_execute(_conn, _cursor, statement, _params, _context, _executemany):
        statements.append(statement)

    event.listen(db.engine, "before_cursor_execute", _before_cursor_execute)
    try:
        result = fn()
    finally:
        event.remove(db.engine, "before_cursor_execute", _before_cursor_execute)
    return result, len(statements)


def test_supabase_url_normalization_and_ssl_enforcement():
    raw_tx = "postgres://postgres.projref:p%40ss@aws-0-ap-south-1.pooler.supabase.com:6543/postgres"
    dev_url = normalize_database_url(raw_tx, is_production=False)
    assert dev_url.startswith("postgresql+psycopg://postgres.projref:p%40ss@")
    assert ":6543/postgres" in dev_url

    prod_url = normalize_database_url(raw_tx, is_production=True)
    assert prod_url.startswith("postgresql+psycopg://postgres.projref:p%40ss@")
    assert "sslmode=require" in prod_url

    # Weak sslmode=prefer in production is upgraded to sslmode=require
    weak_url = "postgresql://postgres.projref:secret@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=prefer"
    upgraded = normalize_database_url(weak_url, is_production=True)
    assert "sslmode=require" in upgraded
    assert "sslmode=prefer" not in upgraded

    # Strong sslmode=verify-full is preserved
    strict_url = "postgresql://postgres.projref:secret@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=verify-full"
    assert "sslmode=verify-full" in normalize_database_url(strict_url, is_production=True)

    # SQLite URLs are never given sslmode
    assert normalize_database_url("sqlite:///canteen.db", is_production=True) == "sqlite:///canteen.db"


def test_supabase_engine_options_for_transaction_and_session_poolers():
    tx_url = "postgresql+psycopg://postgres.ref:pw@aws-0-ap-south-1.pooler.supabase.com:6543/postgres"
    tx_opts = build_engine_options(tx_url, is_production=True)
    assert tx_opts["poolclass"] is NullPool
    assert tx_opts["connect_args"]["prepare_threshold"] is None
    assert tx_opts["connect_args"]["sslmode"] == "require"

    session_url = "postgresql+psycopg://postgres.ref:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres"
    sess_opts = build_engine_options(session_url, is_production=True)
    assert sess_opts["pool_size"] == 5
    assert sess_opts["max_overflow"] == 5
    assert sess_opts["pool_pre_ping"] is True
    assert sess_opts["pool_recycle"] == 300
    assert sess_opts["connect_args"]["sslmode"] == "require"

    assert build_engine_options("sqlite:///:memory:", is_production=True) == {}


def test_psycopg_driver_is_present_in_requirements():
    reqs = (ROOT / "requirements.txt").read_text(encoding="utf-8")
    assert "psycopg" in reqs


def test_ttl_cache_is_thread_safe_and_returns_isolated_copies():
    cache = TTLCache(default_ttl=30, max_entries=16)
    calls = []

    def loader():
        calls.append(1)
        return {"items": [1, 2, 3]}

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda _: cache.get_or_set("k", loader), range(16)))

    assert all(r == {"items": [1, 2, 3]} for r in results)
    # Mutating a returned dict must not mutate cached state
    results[0]["items"].append(999)
    assert cache.get("k") == {"items": [1, 2, 3]}


def test_public_menu_category_and_canteen_endpoints_use_ttl_cache_and_invalidate_on_admin_writes(app, anon_client, menu):
    clear_all_caches()
    admin = _admin_client(app)

    # 1. Public menu catalog & single item: first call queries DB, second call executes 0 SQL queries
    res1, q1 = _count_queries(lambda: anon_client.get("/api/menu"))
    assert res1.status_code == 200
    assert q1 >= 1
    res2, q2 = _count_queries(lambda: anon_client.get("/api/menu"))
    assert res2.status_code == 200
    assert q2 == 0
    assert res1.get_json() == res2.get_json()

    samosa_id = menu["samosa"].id
    clear_all_caches()
    db.session.expunge_all()
    _, item_q1 = _count_queries(lambda: anon_client.get(f"/api/menu/{samosa_id}"))
    assert item_q1 >= 1
    db.session.expunge_all()
    _, item_q2 = _count_queries(lambda: anon_client.get(f"/api/menu/{samosa_id}"))
    assert item_q2 == 0

    # Admin updates menu item price -> invalidates cache immediately
    patch_res = admin.patch(f"/api/admin/menu/{samosa_id}", json={"price_paise": 2200})
    assert patch_res.status_code == 200
    after_menu = anon_client.get("/api/menu").get_json()["items"]
    samosa_entry = next(i for i in after_menu if i["id"] == samosa_id)
    assert samosa_entry["price_paise"] == 2200

    # 2. Canteen status & hours: cached with 0 SQL queries on repeat, invalidated on admin status/settings update
    clear_all_caches()
    db.session.expunge_all()
    status1, cq1 = _count_queries(lambda: anon_client.get("/api/canteen/status"))
    assert status1.get_json()["is_accepting_orders"] is True
    assert cq1 >= 1
    db.session.expunge_all()
    _, cq2 = _count_queries(lambda: anon_client.get("/api/canteen/status"))
    assert cq2 == 0

    close_res = admin.patch("/api/admin/canteen/status", json={"is_accepting_orders": False, "closed_message": "Break"})
    assert close_res.status_code == 200
    status_after = anon_client.get("/api/canteen/status").get_json()
    assert status_after == {"is_accepting_orders": False, "is_open": False, "payments_enabled": True, "games_enabled": True, "effective_payments_enabled": False, "effective_games_enabled": False, "message": "Break"}

    # 3. Categories: cached with 0 SQL queries on repeat, invalidated on category create/update/delete
    cat_res = admin.post("/api/admin/categories", json={"name": "Specials", "sort_order": 1})
    assert cat_res.status_code == 201
    cat_id = cat_res.get_json()["category"]["id"]

    cats1, kq1 = _count_queries(list_categories)
    assert any(c["name"] == "Specials" for c in cats1)
    assert kq1 >= 1
    _, kq2 = _count_queries(list_categories)
    assert kq2 == 0

    del_res = admin.delete(f"/api/admin/categories/{cat_id}")
    assert del_res.status_code == 200
    assert all(c["name"] != "Specials" for c in list_categories())


def test_high_traffic_lookup_indexes_and_7_day_game_session_cleanup(app, student):
    inspector = inspect(db.engine)

    order_indexed_cols = {tuple(idx["column_names"]) for idx in inspector.get_indexes("orders")}
    assert ("student_id",) in order_indexed_cols
    assert ("created_at",) in order_indexed_cols
    assert ("order_status",) in order_indexed_cols

    session_indexed_cols = {tuple(idx["column_names"]) for idx in inspector.get_indexes("game_sessions")}
    assert ("user_id",) in session_indexed_cols
    assert ("status", "started_at") in session_indexed_cols

    wallet_indexed_cols = {tuple(idx["column_names"]) for idx in inspector.get_indexes("student_token_wallets")}
    assert ("user_id",) in wallet_indexed_cols

    # Verify default 7-day CLI cleanup prunes 8-day-old finished sessions while keeping 3-day-old ones and ledger rows
    now = utcnow()
    old_session = GameSession(
        id="sess-old-8d",
        user_id=student.id,
        game_type="order_memory",
        seed="1a2b3c4d",
        started_at=now - timedelta(days=8),
        completed_at=now - timedelta(days=8),
        status="completed",
        score=15,
        tokens_awarded=3,
    )
    recent_session = GameSession(
        id="sess-recent-3d",
        user_id=student.id,
        game_type="dino_runner",
        seed="5e6f7a8b",
        started_at=now - timedelta(days=3),
        completed_at=now - timedelta(days=3),
        status="completed",
        score=120,
        tokens_awarded=2,
    )
    db.session.add_all([old_session, recent_session])
    db.session.flush()
    db.session.add(TokenTransaction(
        user_id=student.id,
        delta=3,
        reason="game_reward",
        session_id=old_session.id,
        created_at=now - timedelta(days=8),
    ))
    db.session.commit()

    result = app.test_cli_runner().invoke(args=["prune-game-sessions"])
    assert result.exit_code == 0, result.output
    assert "Pruned 1" in result.output
    assert db.session.get(GameSession, "sess-old-8d") is None
    assert db.session.get(GameSession, "sess-recent-3d") is not None
    assert TokenTransaction.query.filter_by(user_id=student.id, delta=3).count() == 1
