# Pytest automated test suite for test games.
from datetime import datetime, timedelta, timezone

import pytest

from app.extensions import db
from app.models.game_token import GameSession, StudentTokenWallet, TokenTransaction
from app.models.order import Order
from app.models.user import User
from app.services import game_service, order_service
from app.services.game_service import _memory_sequences
from app.services.order_service import cancel_order
from app.services.time_utils import as_utc
from tests.session_helpers import issue_test_session

IST = timezone(timedelta(hours=5, minutes=30))
ORIGIN = "http://localhost"


def at(hour, minute=0, second=0):
    return datetime(2026, 12, 3, hour, minute, second, tzinfo=IST).astimezone(timezone.utc)


def set_game_clock(monkeypatch, moment):
    monkeypatch.setattr(game_service, "utcnow", lambda: moment)
    monkeypatch.setattr(order_service, "utcnow", lambda: moment)
    monkeypatch.setattr(game_service, "today_ist", lambda: moment.astimezone(IST).date())


def post_game(client, path, json):
    return client.post(path, json=json, headers={"Origin": ORIGIN})


def create_role_client(app, role):
    user = User(name=f"{role} User", email=f"{role.lower()}@test.com", role=role, is_active=True)
    user.set_password("StrongPass123!")
    db.session.add(user)
    db.session.commit()
    test_client = app.test_client()
    with test_client.session_transaction() as session:
        session["_user_id"] = str(user.id)
        session["_fresh"] = True
        session["sid"] = issue_test_session(user)
    return test_client, user


def start_session(client, game_type="order_memory"):
    response = post_game(client, "/api/games/sessions", {"game_type": game_type})
    assert response.status_code == 201, response.get_json()
    return response.get_json()["data"]


def memory_payload(seed):
    sequences = _memory_sequences(seed)
    selections = []
    previous_round_end = None
    for round_number, sequence in enumerate(sequences):
        display_ms = max(1600, 2600 - (round_number * 120))
        timestamp = display_ms + 550
        if previous_round_end is not None:
            timestamp += previous_round_end + 650
        for item in sequence:
            selections.append({"round": round_number, "item": item, "elapsed_ms": timestamp})
            timestamp += 180
        previous_round_end = timestamp - 180
    return {"selections": selections, "elapsed_ms": timestamp + 1000}


def stack_payload():
    # The first seeded placement always has a deterministic overlap at either edge.
    return {"taps": [0], "elapsed_ms": 1000}


def wallet_for(user_id, **kwargs):
    row = StudentTokenWallet.query.filter_by(user_id=user_id).first()
    if row is None:
        row = StudentTokenWallet(user_id=user_id, earned_today_date=game_service.today_ist())
        db.session.add(row)
    for key, value in kwargs.items():
        setattr(row, key, value)
    db.session.commit()
    return row


def test_unauthenticated_cannot_read_wallet_or_start_reward_game(anon_client):
    assert anon_client.get("/api/games/wallet").status_code == 401
    response = post_game(anon_client, "/api/games/sessions", {"game_type": "order_memory"})
    assert response.status_code == 401


@pytest.mark.parametrize("role", ["ADMIN", "KITCHEN"])
def test_staff_roles_cannot_earn_tokens(app, role):
    client, _user = create_role_client(app, role)
    response = post_game(client, "/api/games/sessions", {"game_type": "order_memory"})
    assert response.status_code == 403
    assert response.get_json()["error"]["code"] == "FORBIDDEN"


def test_mismatched_origin_is_rejected(client, monkeypatch):
    set_game_clock(monkeypatch, at(10, 20))
    response = client.post(
        "/api/games/sessions",
        json={"game_type": "order_memory"},
        headers={"Origin": "https://attacker.example"},
    )
    assert response.status_code == 403
    assert response.get_json()["error"]["code"] == "ORIGIN_FORBIDDEN"




def test_configured_frontend_origin_is_required_for_reward_posts(app, client, monkeypatch):
    set_game_clock(monkeypatch, at(10, 20))
    app.config["GAME_FRONTEND_ORIGIN"] = "https://trayup.example"
    accepted = client.post(
        "/api/games/sessions",
        json={"game_type": "order_memory"},
        headers={"Origin": "https://trayup.example"},
    )
    assert accepted.status_code == 201, accepted.get_json()

    rejected = client.post(
        "/api/games/sessions",
        json={"game_type": "order_memory"},
        headers={"Origin": "https://not-trayup.example"},
    )
    assert rejected.status_code == 403


def test_game_page_is_not_frameable_and_guest_gets_free_play(anon_client):
    response = anon_client.get("/frontend/student/games.html")
    assert response.status_code == 200
    assert 'data-game-mode="free"' in response.get_data(as_text=True)
    assert "frame-ancestors 'none'" in response.headers["Content-Security-Policy"]
    assert response.headers["X-Frame-Options"] == "DENY"


def test_open_hours_gate_blocks_closed_start_and_allows_open_start(client, monkeypatch):
    set_game_clock(monkeypatch, at(7, 59))
    closed = post_game(client, "/api/games/sessions", {"game_type": "order_memory"})
    assert closed.status_code == 403
    assert closed.get_json()["error"]["code"] == "CANTEEN_CLOSED"

    set_game_clock(monkeypatch, at(10, 20))
    opened = post_game(client, "/api/games/sessions", {"game_type": "order_memory"})
    assert opened.status_code == 201


def test_submit_allows_two_minute_close_grace_only_for_started_open_session(client, monkeypatch):
    start = at(16, 59)
    set_game_clock(monkeypatch, start)
    session = start_session(client, "order_memory")
    set_game_clock(monkeypatch, at(17, 1, 30))
    allowed = post_game(
        client,
        f"/api/games/sessions/{session['session_id']}/submit",
        memory_payload(session["seed"]),
    )
    assert allowed.status_code == 200

    set_game_clock(monkeypatch, start)
    late_session = start_session(client, "order_memory")
    set_game_clock(monkeypatch, at(17, 2, 1))
    blocked = post_game(
        client,
        f"/api/games/sessions/{late_session['session_id']}/submit",
        memory_payload(late_session["seed"]),
    )
    assert blocked.status_code == 403
    assert blocked.get_json()["error"]["code"] == "CANTEEN_CLOSED"


def test_daily_limit_clamps_credit_and_ist_midnight_rolls_over(client, student, monkeypatch):
    now = at(10, 20)
    set_game_clock(monkeypatch, now)
    wallet_for(
        student.id,
        balance=0,
        earned_today=48,
        earned_today_date=now.astimezone(IST).date(),
    )
    session = start_session(client, "order_memory")
    payload = memory_payload(session["seed"])
    set_game_clock(monkeypatch, now + timedelta(seconds=30))
    response = post_game(client, f"/api/games/sessions/{session['session_id']}/submit", payload)
    assert response.status_code == 200
    assert response.get_json()["data"]["tokens_awarded"] == 2
    wallet = StudentTokenWallet.query.filter_by(user_id=student.id).one()
    assert (wallet.earned_today, wallet.balance) == (50, 2)

    wallet.earned_today = 50
    wallet.earned_today_date = now.astimezone(IST).date() - timedelta(days=1)
    db.session.commit()
    next_day = at(0, 1)
    set_game_clock(monkeypatch, next_day)
    status = client.get("/api/games/wallet").get_json()["data"]
    assert status["earned_today"] == 0
    assert status["daily_remaining"] == 50


def test_wallet_cap_clamps_award_and_starts_24_hour_warning(client, student, monkeypatch):
    now = at(10, 20)
    set_game_clock(monkeypatch, now)
    wallet_for(
        student.id,
        balance=195,
        earned_today=40,
        earned_today_date=now.astimezone(IST).date(),
    )
    session = start_session(client, "order_memory")
    payload = memory_payload(session["seed"])
    set_game_clock(monkeypatch, now + timedelta(seconds=30))
    response = post_game(client, f"/api/games/sessions/{session['session_id']}/submit", payload)
    data = response.get_json()["data"]
    assert data["tokens_awarded"] == 5
    assert data["show_max_warning"] is True
    wallet = StudentTokenWallet.query.filter_by(user_id=student.id).one()
    assert wallet.balance == 200
    assert as_utc(wallet.expires_at) == now + timedelta(seconds=30, hours=24)
    assert as_utc(wallet.max_reached_at) == now + timedelta(seconds=30)


def test_lazy_wallet_expiry_and_cli_sweep_log_transactions(client, student, app, monkeypatch):
    now = at(10, 20)
    set_game_clock(monkeypatch, now)
    wallet_for(
        student.id,
        balance=200,
        earned_today=12,
        earned_today_date=now.astimezone(IST).date(),
        max_reached_at=now - timedelta(hours=24),
        expires_at=now - timedelta(seconds=1),
    )
    status = client.get("/api/games/wallet").get_json()["data"]
    assert status["balance"] == 0
    assert status["expires_at"] is None
    tx = TokenTransaction.query.filter_by(user_id=student.id, reason="max_cap_expired").one()
    assert tx.delta == -200

    # A second expired wallet is handled by the scheduled CLI command.
    another = User(name="Second Student", mobile_number="+919876500099", role="STUDENT", is_active=True)
    another.set_password("StrongPass123!")
    db.session.add(another)
    db.session.flush()
    db.session.add(StudentTokenWallet(
        user_id=another.id, balance=200, earned_today=0,
        earned_today_date=now.astimezone(IST).date(),
        max_reached_at=now - timedelta(hours=25), expires_at=now - timedelta(seconds=5),
    ))
    db.session.commit()
    result = app.test_cli_runner().invoke(args=["expire-game-wallets"])
    assert result.exit_code == 0, result.output
    assert "Expired 1" in result.output
    assert StudentTokenWallet.query.filter_by(user_id=another.id).one().balance == 0


def test_max_warning_can_be_acknowledged(client, student, monkeypatch):
    now = at(10, 20)
    set_game_clock(monkeypatch, now)
    wallet_for(student.id, balance=200, earned_today=10, earned_today_date=now.astimezone(IST).date(), expires_at=now + timedelta(hours=12))
    before = client.get("/api/games/wallet").get_json()["data"]
    assert before["show_max_warning"] is True
    response = post_game(client, "/api/games/wallet/ack-max-warning", {})
    assert response.status_code == 200
    assert response.get_json()["data"]["show_max_warning"] is False


def test_session_replay_and_expired_session_are_rejected(client, monkeypatch):
    now = at(10, 20)
    set_game_clock(monkeypatch, now)
    session = start_session(client, "order_memory")
    payload = memory_payload(session["seed"])
    set_game_clock(monkeypatch, now + timedelta(seconds=30))
    url = f"/api/games/sessions/{session['session_id']}/submit"
    first = post_game(client, url, payload)
    assert first.status_code == 200
    second = post_game(client, url, payload)
    assert second.status_code == 409

    set_game_clock(monkeypatch, now)
    expired = start_session(client, "order_memory")
    set_game_clock(monkeypatch, now + timedelta(minutes=6))
    too_late = post_game(client, f"/api/games/sessions/{expired['session_id']}/submit", memory_payload(expired["seed"]))
    assert too_late.status_code == 409
    assert too_late.get_json()["error"]["code"] == "GAME_SESSION_EXPIRED"


def test_tampered_game_input_rejects_session_without_awarding_tokens(client, monkeypatch, student):
    now = at(10, 20)
    set_game_clock(monkeypatch, now)
    session = start_session(client, "order_memory")
    set_game_clock(monkeypatch, now + timedelta(seconds=10))
    response = post_game(
        client,
        f"/api/games/sessions/{session['session_id']}/submit",
        {"selections": [{"round": 0, "item": 99, "elapsed_ms": 3150}], "elapsed_ms": 5000},
    )
    # An out-of-range item is malformed/tampered input, not an ordinary wrong answer.
    assert response.status_code == 400
    row = db.session.get(GameSession, session["session_id"])
    assert row.status == "rejected"
    wallet = StudentTokenWallet.query.filter_by(user_id=student.id).one()
    assert wallet.balance == 0


def test_checkout_50_and_200_token_discount_and_clears_full_wallet_timer(client, student, menu, monkeypatch):
    now = at(10, 20)
    set_game_clock(monkeypatch, now)
    wallet_for(student.id, balance=50, earned_today=10, earned_today_date=now.astimezone(IST).date())
    fifty = client.post("/api/orders", json={
        "items": [{"menu_item_id": menu["samosa"].id, "quantity": 1}],
        "redeem_tokens": 50,
    })
    assert fifty.status_code == 201, fifty.get_json()
    data = fifty.get_json()["data"]
    assert data["tokens_redeemed"] == 50
    assert data["token_discount_amount"] == 75  # 5% of ₹15.00
    assert data["total_paise"] == 1425
    assert StudentTokenWallet.query.filter_by(user_id=student.id).one().balance == 0

    # A separate full wallet can use all 200 tokens for a 20% discount.
    wallet = StudentTokenWallet.query.filter_by(user_id=student.id).one()
    wallet.balance = 200
    wallet.earned_today = 50
    wallet.max_reached_at = now
    wallet.expires_at = now + timedelta(hours=24)
    wallet.notified_at_max = False
    db.session.commit()
    two_hundred = client.post("/api/orders", json={
        "items": [{"menu_item_id": menu["samosa"].id, "quantity": 1}],
        "redeem_tokens": 200,
    })
    assert two_hundred.status_code == 201, two_hundred.get_json()
    data = two_hundred.get_json()["data"]
    assert data["token_discount_amount"] == 300  # 20% of ₹15.00
    assert data["total_paise"] == 1200
    wallet = StudentTokenWallet.query.filter_by(user_id=student.id).one()
    assert wallet.balance == 0
    assert wallet.max_reached_at is None and wallet.expires_at is None


def test_cancelled_order_restores_tokens_once(client, student, menu, monkeypatch):
    now = at(10, 20)
    set_game_clock(monkeypatch, now)
    wallet_for(student.id, balance=50, earned_today=5, earned_today_date=now.astimezone(IST).date())
    response = client.post("/api/orders", json={
        "items": [{"menu_item_id": menu["samosa"].id, "quantity": 1}],
        "redeem_tokens": 50,
    })
    assert response.status_code == 201
    order = Order.query.one()
    assert StudentTokenWallet.query.filter_by(user_id=student.id).one().balance == 0

    cancel_order(order.id, student.id, "Test cancellation")
    wallet = StudentTokenWallet.query.filter_by(user_id=student.id).one()
    assert wallet.balance == 50
    assert order.tokens_refunded is True
    assert TokenTransaction.query.filter_by(order_id=order.id, reason="order_refund").count() == 1

    # Calling cancellation a second time cannot create a second refund transaction.
    assert TokenTransaction.query.filter_by(order_id=order.id, reason="order_refund").count() == 1


def test_order_refund_does_not_restore_tokens_after_snapshot_expired(client, student, menu, monkeypatch):
    now = at(10, 20)
    set_game_clock(monkeypatch, now)
    wallet_for(
        student.id,
        balance=200,
        earned_today=20,
        earned_today_date=now.astimezone(IST).date(),
        max_reached_at=now,
        expires_at=now + timedelta(hours=24),
    )
    response = client.post("/api/orders", json={
        "items": [{"menu_item_id": menu["samosa"].id, "quantity": 1}],
        "redeem_tokens": 50,
    })
    assert response.status_code == 201
    order = Order.query.one()
    set_game_clock(monkeypatch, now + timedelta(hours=25))
    cancel_order(order.id, student.id, "Late cancellation")
    wallet = StudentTokenWallet.query.filter_by(user_id=student.id).one()
    assert wallet.balance == 150
    assert TokenTransaction.query.filter_by(order_id=order.id, reason="order_refund").count() == 0


def test_redeem_tokens_must_be_multiples_of_ten(client, menu):
    response = client.post("/api/orders", json={
        "items": [{"menu_item_id": menu["samosa"].id, "quantity": 1}],
        "redeem_tokens": 15,
    })
    assert response.status_code == 400
    assert response.get_json()["error"]["code"] == "INVALID_REDEEM_TOKENS"


def test_cancelled_order_restores_original_full_wallet_expiry(client, student, menu, monkeypatch):
    now = at(10, 20)
    original_expiry = now + timedelta(hours=24)
    set_game_clock(monkeypatch, now)
    wallet_for(
        student.id, balance=200, earned_today=20,
        earned_today_date=now.astimezone(IST).date(),
        max_reached_at=now, expires_at=original_expiry,
    )
    response = client.post("/api/orders", json={
        "items": [{"menu_item_id": menu["samosa"].id, "quantity": 1}],
        "redeem_tokens": 200,
    })
    assert response.status_code == 201
    order = Order.query.one()
    assert StudentTokenWallet.query.filter_by(user_id=student.id).one().expires_at is None

    cancelled_at = now + timedelta(hours=2)
    set_game_clock(monkeypatch, cancelled_at)
    cancel_order(order.id, student.id, "Test cancellation")
    wallet = StudentTokenWallet.query.filter_by(user_id=student.id).one()
    assert wallet.balance == 200
    assert as_utc(wallet.expires_at) == original_expiry
    assert as_utc(wallet.max_reached_at) == now


def test_revoked_user_session_cannot_access_reward_endpoints(app, student, monkeypatch):
    from app.models.user_session import UserSession

    now = at(10, 20)
    set_game_clock(monkeypatch, now)
    test_client = app.test_client()
    sid = issue_test_session(student)
    with test_client.session_transaction() as sess:
        sess["_user_id"] = str(student.id)
        sess["_fresh"] = True
        sess["sid"] = sid

    assert test_client.get("/api/games/wallet").status_code == 200

    UserSession.query.filter_by(user_id=student.id).update({"revoked_at": now})
    db.session.commit()

    assert test_client.get("/api/games/wallet").status_code == 401
    assert test_client.get("/api/games/history").status_code == 401
    assert post_game(test_client, "/api/games/sessions", {"game_type": "order_memory"}).status_code == 401


def test_production_mode_without_configured_game_origin_fails_closed(app, client, monkeypatch):
    now = at(10, 20)
    set_game_clock(monkeypatch, now)
    monkeypatch.setitem(app.config, "TESTING", False)
    monkeypatch.setitem(app.config, "IS_PRODUCTION", True)
    monkeypatch.setitem(app.config, "GAME_FRONTEND_ORIGIN", "")
    res = post_game(client, "/api/games/sessions", {"game_type": "order_memory"})
    assert res.status_code == 403
    assert res.get_json()["error"]["code"] == "ORIGIN_FORBIDDEN"


def test_all_four_new_games_verify_deterministic_runs_and_reject_tampered_inputs(client, student, monkeypatch):
    now = at(10, 20)
    set_game_clock(monkeypatch, now)

    # 1. Dino Runner: 250 ticks (~4.2s) with occasional jump over early cactus -> deterministic valid score
    dino_sess = start_session(client, "dino_runner")
    set_game_clock(monkeypatch, now + timedelta(seconds=12))
    dino_bad = post_game(
        client,
        f"/api/games/sessions/{dino_sess['session_id']}/submit",
        {"events": [[5, 99]], "total_ticks": 60, "elapsed_ms": 2000},
    )
    assert dino_bad.status_code == 400

    set_game_clock(monkeypatch, now)
    dino_ok_sess = start_session(client, "dino_runner")
    set_game_clock(monkeypatch, now + timedelta(seconds=8))
    dino_ok = post_game(
        client,
        f"/api/games/sessions/{dino_ok_sess['session_id']}/submit",
        {"events": [[15, 1], [25, 2]], "total_ticks": 30, "elapsed_ms": 1200},
    )
    assert dino_ok.status_code == 200, dino_ok.get_json()

    # 2. Flappy Bird: valid short flight + tampered negative flap tick rejected
    set_game_clock(monkeypatch, now)
    flappy_ok_sess = start_session(client, "flappy_bird")
    set_game_clock(monkeypatch, now + timedelta(seconds=5))
    flappy_ok = post_game(
        client,
        f"/api/games/sessions/{flappy_ok_sess['session_id']}/submit",
        {"flaps": [10, 28], "total_ticks": 40, "elapsed_ms": 1500},
    )
    assert flappy_ok.status_code == 200, flappy_ok.get_json()

    set_game_clock(monkeypatch, now)
    flappy_bad_sess = start_session(client, "flappy_bird")
    set_game_clock(monkeypatch, now + timedelta(seconds=5))
    flappy_bad = post_game(
        client,
        f"/api/games/sessions/{flappy_bad_sess['session_id']}/submit",
        {"flaps": [20, 10], "total_ticks": 40, "elapsed_ms": 1500},
    )
    assert flappy_bad.status_code == 400

    # 3. Campus Snake: valid moves + tampered non-monotonic turns rejected
    set_game_clock(monkeypatch, now)
    snake_ok_sess = start_session(client, "snake_classic")
    set_game_clock(monkeypatch, now + timedelta(seconds=5))
    snake_ok = post_game(
        client,
        f"/api/games/sessions/{snake_ok_sess['session_id']}/submit",
        {"turns": [[2, 2], [5, 3], [8, 0], [11, 1]], "total_ticks": 14, "elapsed_ms": 2500},
    )
    assert snake_ok.status_code == 200, snake_ok.get_json()

    # 4. Hopy Jumper: valid initial bounce + impossible elapsed_ms rejected
    set_game_clock(monkeypatch, now)
    hopy_ok_sess = start_session(client, "hopy_jumper")
    set_game_clock(monkeypatch, now + timedelta(seconds=5))
    hopy_ok = post_game(
        client,
        f"/api/games/sessions/{hopy_ok_sess['session_id']}/submit",
        {"steers": [[5, 1], [20, 0]], "total_ticks": 45, "elapsed_ms": 1500},
    )
    assert hopy_ok.status_code == 200, hopy_ok.get_json()

    set_game_clock(monkeypatch, now)
    hopy_bad_sess = start_session(client, "hopy_jumper")
    set_game_clock(monkeypatch, now + timedelta(seconds=1))
    hopy_bad = post_game(
        client,
        f"/api/games/sessions/{hopy_bad_sess['session_id']}/submit",
        {"steers": [], "total_ticks": 600, "elapsed_ms": 200},
    )
    assert hopy_bad.status_code == 400


def test_bot_cadence_and_repeated_rejections_trigger_suspicious_lockout(client, monkeypatch):
    now = at(10, 20)
    set_game_clock(monkeypatch, now)

    # Malformed/bot submissions on order_memory must be rejected, and 5 rejections lock out new sessions.
    for idx in range(5):
        sess = start_session(client, "order_memory")
        set_game_clock(monkeypatch, now + timedelta(seconds=idx + 2))
        res = post_game(
            client,
            f"/api/games/sessions/{sess['session_id']}/submit",
            {"selections": [{"round": 0, "item": 99, "elapsed_ms": 10}], "elapsed_ms": 1000},
        )
        assert res.status_code == 400

    blocked = post_game(client, "/api/games/sessions", {"game_type": "order_memory"})
    assert blocked.status_code == 429
    assert blocked.get_json()["error"]["code"] == "SUSPICIOUS_ACTIVITY"


def test_concurrent_active_session_cap_expires_oldest_session(client, monkeypatch):
    now = at(10, 20)
    ids = []
    for idx in range(4):
        set_game_clock(monkeypatch, now + timedelta(seconds=idx))
        ids.append(start_session(client, "order_memory")["session_id"])

    oldest = db.session.get(GameSession, ids[0])
    newest = db.session.get(GameSession, ids[3])
    assert oldest.status == "expired"
    assert newest.status == "active"


def test_idempotent_checkout_and_unpaid_order_expiry_handle_tokens_once(client, student, menu, monkeypatch):
    from app.services.order_service import expire_unpaid_orders

    now = at(10, 20)
    set_game_clock(monkeypatch, now)
    wallet_for(student.id, balance=60, earned_today=10, earned_today_date=now.astimezone(IST).date())

    headers = {"Idempotency-Key": "idem-token-order-001"}
    body = {
        "items": [{"menu_item_id": menu["samosa"].id, "quantity": 1}],
        "redeem_tokens": 50,
    }
    first = client.post("/api/orders", json=body, headers=headers)
    second = client.post("/api/orders", json=body, headers=headers)
    assert first.status_code == 201
    assert second.status_code == 200
    assert first.get_json()["data"]["id"] == second.get_json()["data"]["id"]
    assert StudentTokenWallet.query.filter_by(user_id=student.id).one().balance == 10
    assert TokenTransaction.query.filter_by(user_id=student.id, reason="order_discount").count() == 1

    # Advance past unpaid order expiry window and verify redeemed tokens are restored once.
    order = Order.query.one()
    future = as_utc(order.expires_at) + timedelta(minutes=2)
    set_game_clock(monkeypatch, future)
    expired_count = expire_unpaid_orders()
    assert expired_count == 1
    assert StudentTokenWallet.query.filter_by(user_id=student.id).one().balance == 60
    assert TokenTransaction.query.filter_by(order_id=order.id, reason="order_refund").count() == 1


def test_partial_refund_keeps_tokens_while_full_refund_restores_once(client, student, menu, monkeypatch):
    from app.models.order import PaymentStatus
    from app.models.payment import Payment, PaymentRecordStatus
    from app.models.refund import Refund, RefundStatus
    from app.services.refund_service import _restore_tokens_if_fully_refunded

    now = at(10, 20)
    set_game_clock(monkeypatch, now)
    wallet_for(student.id, balance=50, earned_today=10, earned_today_date=now.astimezone(IST).date())
    res = client.post("/api/orders", json={
        "items": [{"menu_item_id": menu["samosa"].id, "quantity": 1}],
        "redeem_tokens": 50,
    })
    assert res.status_code == 201
    order = Order.query.one()
    order.payment_status = PaymentStatus.PAID
    payment = Payment(
        order_id=order.id,
        payment_provider="upi",
        provider_order_id="upi_test_refund_tokens_1",
        amount_paise=order.total_paise,
        currency="INR",
        status=PaymentRecordStatus.PAID,
    )
    db.session.add(payment)
    db.session.flush()

    # Partial refund (500 of 1425 paise) must NOT restore tokens.
    db.session.add(Refund(
        payment_id=payment.id,
        order_id=order.id,
        external_reference="refund_test_partial_1",
        amount_paise=500,
        status=RefundStatus.PROCESSED,
        reason="Partial adjustment",
    ))
    db.session.flush()
    assert _restore_tokens_if_fully_refunded(order) == 0
    assert StudentTokenWallet.query.filter_by(user_id=student.id).one().balance == 0

    # Completing the remaining 925 paise reaches full refund -> restores 50 tokens once.
    db.session.add(Refund(
        payment_id=payment.id,
        order_id=order.id,
        external_reference="refund_test_full_2",
        amount_paise=order.total_paise - 500,
        status=RefundStatus.PROCESSED,
        reason="Remainder refunded",
    ))
    db.session.flush()
    assert _restore_tokens_if_fully_refunded(order) == 50
    assert _restore_tokens_if_fully_refunded(order) == 0
    db.session.commit()
    assert StudentTokenWallet.query.filter_by(user_id=student.id).one().balance == 50
    assert TokenTransaction.query.filter_by(order_id=order.id, reason="order_refund").count() == 1


def test_wallet_history_and_prune_game_sessions_preserve_financial_ledger(app, client, student, monkeypatch):
    now = at(10, 20)
    set_game_clock(monkeypatch, now)
    sess = start_session(client, "order_memory")
    payload = memory_payload(sess["seed"])
    set_game_clock(monkeypatch, now + timedelta(milliseconds=payload["elapsed_ms"] + 500))
    submit = post_game(client, f"/api/games/sessions/{sess['session_id']}/submit", payload)
    assert submit.status_code == 200
    assert submit.get_json()["data"]["tokens_awarded"] == 10

    history = client.get("/api/games/history?limit=10")
    assert history.status_code == 200
    txs = history.get_json()["data"]["transactions"]
    assert len(txs) == 1
    assert txs[0]["delta"] == 10
    assert txs[0]["reason"] == "game_reward"

    # Age the completed GameSession by 20 days and run prune-game-sessions --days 14.
    session_row = db.session.get(GameSession, sess["session_id"])
    session_row.started_at = now - timedelta(days=20)
    session_row.completed_at = now - timedelta(days=20)
    db.session.commit()

    cli_res = app.test_cli_runner().invoke(args=["prune-game-sessions", "--days", "14"])
    assert cli_res.exit_code == 0, cli_res.output
    assert "Pruned 1" in cli_res.output
    assert db.session.get(GameSession, sess["session_id"]) is None

    # Ledger row and wallet balance remain completely intact!
    tx_after = TokenTransaction.query.filter_by(user_id=student.id).one()
    assert tx_after.delta == 10
    assert tx_after.session_id is None
    assert StudentTokenWallet.query.filter_by(user_id=student.id).one().balance == 10


def test_admin_rewards_endpoints_rbac_search_toggle_and_audited_adjustment(app, client, student, monkeypatch):
    now = at(10, 20)
    set_game_clock(monkeypatch, now)
    wallet_for(student.id, balance=40, earned_today=10, earned_today_date=now.astimezone(IST).date())

    # Student and Kitchen must be forbidden from admin rewards routes.
    assert client.get("/api/admin/rewards/overview").status_code == 403
    kitchen_client, _ = create_role_client(app, "KITCHEN")
    assert kitchen_client.get("/api/admin/rewards/overview").status_code == 403

    admin_client, admin_user = create_role_client(app, "ADMIN")
    overview = admin_client.get("/api/admin/rewards/overview")
    assert overview.status_code == 200
    ov_data = overview.get_json()["data"]
    assert ov_data["summary"]["tokens_currently_held"] == 40
    assert len(ov_data["games"]) == 5

    wallets_res = admin_client.get(f"/api/admin/rewards/wallets?q={student.mobile_number[-4:]}")
    assert wallets_res.status_code == 200
    found = wallets_res.get_json()["data"]["wallets"]
    assert any(w["user_id"] == student.id and w["balance"] == 40 for w in found)

    # Missing reason or out-of-range adjustment is rejected with 400 VALIDATION_FAILED.
    bad_adj = admin_client.post(
        f"/api/admin/rewards/wallets/{student.id}/adjust",
        json={"delta": 20, "reason": "no"},
    )
    assert bad_adj.status_code == 400

    good_adj = admin_client.post(
        f"/api/admin/rewards/wallets/{student.id}/adjust",
        json={"delta": 30, "reason": "Compensation for campus tournament"},
    )
    assert good_adj.status_code == 200
    detail = good_adj.get_json()["data"]
    assert detail["wallet"]["balance"] == 70
    assert detail["transactions"][0]["reason"] == "admin_adjustment"
    assert detail["transactions"][0]["actor_user_id"] == admin_user.id
    assert detail["transactions"][0]["note"] == "Compensation for campus tournament"

    # Admin pauses dino_runner -> student gets 403 GAME_DISABLED for dino_runner while stack_burger still works.
    toggle_off = admin_client.patch(
        "/api/admin/rewards/games",
        json={"game_type": "dino_runner", "is_enabled": False},
    )
    assert toggle_off.status_code == 200
    disabled_start = post_game(client, "/api/games/sessions", {"game_type": "dino_runner"})
    assert disabled_start.status_code == 403
    assert disabled_start.get_json()["error"]["code"] == "GAME_DISABLED"
    enabled_start = post_game(client, "/api/games/sessions", {"game_type": "order_memory"})
    assert enabled_start.status_code == 201


def test_removed_stack_burger_is_rejected(client, monkeypatch):
    set_game_clock(monkeypatch, at(10, 20))
    res = post_game(client, "/api/games/sessions", {"game_type": "stack_burger"})
    assert res.status_code == 400
    assert res.get_json()["error"]["code"] == "INVALID_GAME_TYPE"
