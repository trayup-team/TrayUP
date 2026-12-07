"""Server-authoritative game sessions and TrayUP token wallet rules."""

import math
import secrets
import uuid
from datetime import datetime, time, timedelta

from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.extensions import db
from app.models.game_token import (
    ALL_GAME_TYPES,
    GameConfig,
    GameSession,
    StudentTokenWallet,
    TokenTransaction,
)
from app.services.cache_service import canteen_cache
from app.services.canteen_service import get_open_hours
from app.services.errors import GameError
from app.services.game_simulators import (
    verify_dino_score,
    verify_flappy_score,
    verify_hopy_score,
    verify_snake_score,
)
from app.services.time_utils import IST, as_utc, today_ist, utcnow

DAILY_CAP = 50
WALLET_CAP = 200
SESSION_TTL = timedelta(minutes=5)
MAX_CONCURRENT_ACTIVE_SESSIONS = 3
SUSPICIOUS_REJECT_WINDOW = timedelta(minutes=15)
SUSPICIOUS_REJECT_LIMIT = 5
DEFAULT_SESSION_RETENTION_DAYS = 7
MAX_STACK_TAPS = 60
MEMORY_ROUND_LENGTHS = (3, 4, 5, 6, 7, 8)
MEMORY_ITEMS = ("Chai", "Samosa", "Maggi", "Dosa", "Idli", "Coffee")
GAME_TYPES = frozenset(ALL_GAME_TYPES)

GAME_CATALOG = (
    {
        "game_type": "stack_burger",
        "title": "Stack the Burger",
        "category": "Timing Challenge",
        "reward_rule": "1 token per 5 layers (max 10/round)",
    },
    {
        "game_type": "order_memory",
        "title": "Order Memory Rush",
        "category": "Memory Challenge",
        "reward_rule": "1 token per 3 items (max 10/round)",
    },
    {
        "game_type": "dino_runner",
        "title": "Chrome Dino Runner",
        "category": "Endless Reflex",
        "reward_rule": "1 token per 50 pts (max 10/round)",
    },
    {
        "game_type": "flappy_bird",
        "title": "Flappy Canteen",
        "category": "Arcade Precision",
        "reward_rule": "1 token per 3 pipes (max 10/round)",
    },
    {
        "game_type": "snake_classic",
        "title": "Campus Snake",
        "category": "Classic Strategy",
        "reward_rule": "1 token per 3 apples (max 10/round)",
    },
    {
        "game_type": "hopy_jumper",
        "title": "Hopy Cyber Jumper",
        "category": "Vertical Climber",
        "reward_rule": "1 token per 80 pts (max 10/round)",
    },
)


class SeededRandom:
    """Small deterministic LCG for replaying server-verified game sessions."""

    def __init__(self, seed):
        try:
            self.state = int(str(seed), 16) & 0xFFFFFFFF
        except (TypeError, ValueError):
            raise GameError("INVALID_GAME_SESSION", "The game seed is invalid.", 400)

    def random(self):
        self.state = (1664525 * self.state + 1013904223) & 0xFFFFFFFF
        return self.state / 4294967296


def _wallet_for(user_id, lock=False):
    query = StudentTokenWallet.query.filter_by(user_id=user_id)
    if lock:
        # The wallet's user relationship is eager-loaded with a LEFT OUTER JOIN. PostgreSQL rejects
        # a bare FOR UPDATE on that join, so lock only the wallet row.
        query = query.with_for_update(of=StudentTokenWallet)
    wallet = query.first()
    if wallet is None:
        try:
            with db.session.begin_nested():
                wallet = StudentTokenWallet(user_id=user_id, earned_today_date=today_ist())
                db.session.add(wallet)
                db.session.flush()
        except IntegrityError:
            wallet = None
        if wallet is None or lock:
            retry = StudentTokenWallet.query.filter_by(user_id=user_id)
            if lock:
                retry = retry.with_for_update(of=StudentTokenWallet)
            wallet = retry.first()
    return wallet


def get_enabled_game_types():
    def _load():
        try:
            rows = {row.game_type: bool(row.is_enabled) for row in GameConfig.query.all()}
            return [g for g in ALL_GAME_TYPES if rows.get(g, True)]
        except SQLAlchemyError:
            db.session.rollback()
            return list(ALL_GAME_TYPES)

    return canteen_cache.get_or_set("enabled_game_types", _load)


def is_game_enabled(game_type):
    if game_type not in GAME_TYPES:
        return False
    return game_type in get_enabled_game_types()


def _rollover_day(wallet, today=None):
    today = today or today_ist()
    if wallet.earned_today_date != today:
        wallet.earned_today = 0
        wallet.earned_today_date = today
        wallet.updated_at = utcnow()


def _expire_wallet(wallet, now=None):
    now = as_utc(now or utcnow())
    expiry = as_utc(wallet.expires_at)
    if expiry is None or expiry > now:
        return False

    previous_balance = int(wallet.balance or 0)
    wallet.balance = 0
    wallet.max_reached_at = None
    wallet.expires_at = None
    wallet.notified_at_max = False
    wallet.updated_at = now
    db.session.add(TokenTransaction(
        user_id=wallet.user_id,
        delta=-previous_balance,
        reason="max_cap_expired",
        created_at=now,
    ))
    return True


def _settings_hours():
    return get_open_hours()


def is_game_open(now=None):
    now = as_utc(now or utcnow())
    accepting, opens_at, closes_at = _settings_hours()
    if not accepting:
        return False
    local = now.astimezone(IST)
    local_time = local.timetz().replace(tzinfo=None)
    return opens_at <= local_time < closes_at


def _started_inside_hours(started_at):
    accepting, opens_at, closes_at = _settings_hours()
    if not accepting:
        return False
    local = as_utc(started_at).astimezone(IST)
    local_time = local.timetz().replace(tzinfo=None)
    return opens_at <= local_time < closes_at


def _submit_grace_allowed(started_at, now):
    accepting, _opens_at, closes_at = _settings_hours()
    if not accepting or not _started_inside_hours(started_at):
        return False
    local_now = as_utc(now).astimezone(IST)
    local_start = as_utc(started_at).astimezone(IST)
    if local_now.date() != local_start.date():
        return False
    close_local = datetime.combine(local_now.date(), closes_at, tzinfo=local_now.tzinfo)
    return close_local <= local_now <= close_local + timedelta(minutes=2)


def _discount_percent(balance):
    return min(WALLET_CAP // 10, max(0, int(balance or 0) // 10))


def _wallet_payload(wallet, is_open):
    balance = int(wallet.balance or 0)
    return {
        "balance": balance,
        "discount_percent": _discount_percent(balance),
        "earned_today": int(wallet.earned_today or 0),
        "daily_remaining": max(0, DAILY_CAP - int(wallet.earned_today or 0)),
        "max_cap": WALLET_CAP,
        "daily_cap": DAILY_CAP,
        "is_open": bool(is_open),
        "max_reached_at": as_utc(wallet.max_reached_at).isoformat() if wallet.max_reached_at else None,
        "expires_at": as_utc(wallet.expires_at).isoformat() if wallet.expires_at else None,
        "show_max_warning": balance >= WALLET_CAP and not bool(wallet.notified_at_max),
        "enabled_games": get_enabled_game_types(),
    }


def get_wallet_status(user_id):
    """Get wallet state, applying the 24-hour expiry and IST day rollover first."""
    now = utcnow()
    wallet = _wallet_for(user_id, lock=True)
    changed = _expire_wallet(wallet, now)
    before_date = wallet.earned_today_date
    _rollover_day(wallet)
    changed = changed or before_date != wallet.earned_today_date
    if changed or wallet.updated_at is None:
        wallet.updated_at = now
    db.session.commit()
    return _wallet_payload(wallet, is_game_open(now))


def get_wallet_history(user_id, limit=30):
    """Return recent token ledger entries for the authenticated student."""
    limit = max(1, min(100, int(limit or 30)))
    status = get_wallet_status(user_id)
    rows = (
        TokenTransaction.query
        .filter_by(user_id=user_id)
        .order_by(TokenTransaction.created_at.desc(), TokenTransaction.id.desc())
        .limit(limit)
        .all()
    )
    reason_labels = {
        "game_reward": "Earned from game",
        "order_discount": "Redeemed at checkout",
        "order_refund": "Restored from cancelled/refunded order",
        "max_cap_expired": "24-hour full-wallet expiry",
        "admin_adjustment": "Administrator adjustment",
    }
    transactions = []
    for tx in rows:
        transactions.append({
            "id": tx.id,
            "delta": int(tx.delta),
            "reason": tx.reason,
            "reason_label": reason_labels.get(tx.reason, tx.reason),
            "game_type": tx.game_session.game_type if tx.game_session else None,
            "score": int(tx.game_session.score) if tx.game_session else None,
            "order_number": tx.order.order_number if tx.order else None,
            "note": tx.note,
            "created_at": as_utc(tx.created_at).isoformat() if tx.created_at else None,
        })
    return {
        "wallet": status,
        "transactions": transactions,
    }


def _cleanup_user_active_sessions(user_id, now):
    active_rows = (
        GameSession.query
        .filter_by(user_id=user_id, status="active")
        .order_by(GameSession.started_at.asc())
        .all()
    )
    surviving = []
    for row in active_rows:
        if now >= as_utc(row.started_at) + SESSION_TTL:
            row.status = "expired"
            row.completed_at = now
        else:
            surviving.append(row)
    while len(surviving) >= MAX_CONCURRENT_ACTIVE_SESSIONS:
        oldest = surviving.pop(0)
        oldest.status = "expired"
        oldest.completed_at = now


def _has_suspicious_reject_burst(user_id, now):
    cutoff = now - SUSPICIOUS_REJECT_WINDOW
    recent_rejects = (
        GameSession.query
        .filter(
            GameSession.user_id == user_id,
            GameSession.status == "rejected",
            GameSession.completed_at >= cutoff,
        )
        .count()
    )
    return recent_rejects >= SUSPICIOUS_REJECT_LIMIT


def start_session(user_id, game_type):
    if not isinstance(game_type, str) or game_type not in GAME_TYPES:
        raise GameError("INVALID_GAME_TYPE", "Choose a supported game.", 400)
    if not is_game_enabled(game_type):
        raise GameError("GAME_DISABLED", "This game is temporarily disabled by the canteen administrator.", 403)

    now = utcnow()
    wallet = _wallet_for(user_id, lock=True)
    _expire_wallet(wallet, now)
    _rollover_day(wallet)
    _cleanup_user_active_sessions(user_id, now)

    if _has_suspicious_reject_burst(user_id, now):
        db.session.commit()
        raise GameError(
            "SUSPICIOUS_ACTIVITY",
            "Unusual game activity detected. Please wait a few minutes before starting another Reward Mode round.",
            429,
        )

    if not is_game_open(now):
        db.session.commit()
        raise GameError("CANTEEN_CLOSED", "Reward Mode is available only during canteen open hours.", 403)
    if wallet.balance >= WALLET_CAP:
        db.session.commit()
        raise GameError("WALLET_CAP_REACHED", "Your wallet is full. You can continue in Free Play Mode.", 409)
    if wallet.earned_today >= DAILY_CAP:
        db.session.commit()
        raise GameError("DAILY_CAP_REACHED", "You have earned today's 50-token limit. Continue in Free Play Mode.", 409)

    row = GameSession(
        id=str(uuid.uuid4()),
        user_id=user_id,
        game_type=game_type,
        seed=secrets.token_hex(4),
        started_at=now,
        status="active",
    )
    db.session.add(row)
    db.session.commit()
    status = _wallet_payload(wallet, is_game_open(now))
    return {
        "session_id": row.id,
        "seed": row.seed,
        "game_type": row.game_type,
        "started_at": as_utc(row.started_at).isoformat(),
        "expires_in_seconds": int(SESSION_TTL.total_seconds()),
        "wallet": status,
        "show_max_warning": status["show_max_warning"],
        "expires_at": status["expires_at"],
    }


def _stack_score(seed, payload, actual_elapsed_ms):
    taps = payload.get("taps")
    elapsed_ms = payload.get("elapsed_ms")
    if not isinstance(taps, list) or not 1 <= len(taps) <= MAX_STACK_TAPS:
        raise GameError("INVALID_GAME_INPUT", "The burger stack inputs are invalid.", 400)
    if isinstance(elapsed_ms, bool) or not isinstance(elapsed_ms, int) or elapsed_ms < 1 or elapsed_ms > 300000:
        raise GameError("INVALID_GAME_INPUT", "The game duration is invalid.", 400)
    if any(isinstance(value, bool) or not isinstance(value, int) or value < 0 or value > 300000 for value in taps):
        raise GameError("INVALID_GAME_INPUT", "Tap times must be whole milliseconds.", 400)
    if len(taps) >= 2 and any(value < 55 for value in taps[1:]):
        raise GameError("INVALID_GAME_INPUT", "Tap cadence is faster than humanly possible.", 400)
    if sum(taps) > elapsed_ms + 500:
        raise GameError("INVALID_GAME_INPUT", "Tap timings do not match the submitted duration.", 400)

    rng = SeededRandom(seed)
    canvas_width = 640.0
    tower_left = 140.0
    tower_width = 360.0
    score = 0
    failed = False

    for tap_time in taps:
        if tower_width < 8:
            failed = True
            break
        speed = 120.0 + math.floor(rng.random() * 150.0)
        direction = -1.0 if rng.random() < 0.5 else 1.0
        max_x = max(0.0, canvas_width - tower_width)
        phase = (speed * (tap_time / 1000.0)) % (2.0 * max_x) if max_x else 0.0
        offset = phase if phase <= max_x else 2.0 * max_x - phase
        moving_left = offset if direction > 0 else max_x - offset
        overlap_left = max(tower_left, moving_left)
        overlap_right = min(tower_left + tower_width, moving_left + tower_width)
        overlap_width = overlap_right - overlap_left
        if overlap_width < max(6.0, tower_width * 0.04):
            failed = True
            break
        tower_left = overlap_left
        tower_width = overlap_width
        score += 1

    if failed and len(taps) > score + 1:
        raise GameError("INVALID_GAME_INPUT", "Inputs continue after the burger stack has fallen.", 400)
    if not failed and len(taps) > score:
        raise GameError("INVALID_GAME_INPUT", "The burger stack inputs could not be replayed.", 400)
    if score >= 5 and actual_elapsed_ms < score * 55:
        raise GameError("INVALID_GAME_INPUT", "Server session time is too short for this stack height.", 400)
    return score, min(10, score // 5)


def _memory_sequences(seed):
    rng = SeededRandom(seed)
    sequences = []
    for length in MEMORY_ROUND_LENGTHS:
        sequences.append([min(len(MEMORY_ITEMS) - 1, int(rng.random() * len(MEMORY_ITEMS))) for _ in range(length)])
    return sequences


def _memory_score(seed, payload):
    selections = payload.get("selections")
    elapsed_ms = payload.get("elapsed_ms")
    if not isinstance(selections, list) or not 1 <= len(selections) <= sum(MEMORY_ROUND_LENGTHS):
        raise GameError("INVALID_GAME_INPUT", "The memory-game inputs are invalid.", 400)
    if isinstance(elapsed_ms, bool) or not isinstance(elapsed_ms, int) or elapsed_ms < 1 or elapsed_ms > 300000:
        raise GameError("INVALID_GAME_INPUT", "The game duration is invalid.", 400)

    sequences = _memory_sequences(seed)
    score = 0
    previous_elapsed = -1
    previous_round_end = None
    expected_round = 0
    expected_index = 0
    wrong = False
    for entry in selections:
        if not isinstance(entry, dict):
            raise GameError("INVALID_GAME_INPUT", "Each memory selection must be an object.", 400)
        round_number = entry.get("round")
        item_index = entry.get("item")
        event_time = entry.get("elapsed_ms")
        if any(isinstance(v, bool) or not isinstance(v, int) for v in (round_number, item_index, event_time)):
            raise GameError("INVALID_GAME_INPUT", "Memory selections contain invalid values.", 400)
        if event_time < 0 or event_time > elapsed_ms or event_time < previous_elapsed:
            raise GameError("INVALID_GAME_INPUT", "Memory selection times are invalid.", 400)
        if expected_index > 0 and event_time - previous_elapsed < 40:
            raise GameError("INVALID_GAME_INPUT", "Memory selections arrived faster than human cadence.", 400)
        previous_elapsed = event_time
        if expected_round >= len(sequences):
            raise GameError("INVALID_GAME_INPUT", "The memory game contains too many selections.", 400)
        if round_number != expected_round:
            raise GameError("INVALID_GAME_INPUT", "Memory selections do not follow the round order.", 400)
        if not 0 <= item_index < len(MEMORY_ITEMS):
            raise GameError("INVALID_GAME_INPUT", "Memory selection references an unknown item.", 400)
        if expected_index == 0:
            display_ms = max(1600, 2600 - (expected_round * 120))
            minimum_round_start = display_ms + 550
            if previous_round_end is not None:
                minimum_round_start += previous_round_end + 650
            if event_time < minimum_round_start:
                raise GameError("INVALID_GAME_INPUT", "Memory selections arrived before the sequence could be shown.", 400)
        expected = sequences[expected_round][expected_index]
        if item_index != expected:
            wrong = True
            break
        score += 1
        expected_index += 1
        if expected_index >= len(sequences[expected_round]):
            previous_round_end = event_time
            expected_round += 1
            expected_index = 0

    if wrong and len(selections) > score + 1:
        raise GameError("INVALID_GAME_INPUT", "Selections continue after an incorrect answer.", 400)
    return score, min(10, score // 3)


def _evaluate_game_submission(game_type, seed, payload, actual_elapsed_ms):
    if game_type == "stack_burger":
        if int(payload.get("elapsed_ms", -1)) > actual_elapsed_ms + 1500:
            raise GameError("INVALID_GAME_INPUT", "The submitted duration exceeds the server session time.", 400)
        return _stack_score(seed, payload, actual_elapsed_ms)
    if game_type == "order_memory":
        if int(payload.get("elapsed_ms", -1)) > actual_elapsed_ms + 1500:
            raise GameError("INVALID_GAME_INPUT", "The submitted duration exceeds the server session time.", 400)
        return _memory_score(seed, payload)
    if game_type == "snake_classic":
        return verify_snake_score(SeededRandom(seed), payload, actual_elapsed_ms)
    if game_type == "flappy_bird":
        return verify_flappy_score(SeededRandom(seed), payload, actual_elapsed_ms)
    if game_type == "dino_runner":
        return verify_dino_score(SeededRandom(seed), payload, actual_elapsed_ms)
    if game_type == "hopy_jumper":
        return verify_hopy_score(SeededRandom(seed), payload, actual_elapsed_ms)
    raise GameError("INVALID_GAME_TYPE", "This game type is not supported.", 400)


def submit_session(user_id, session_id, payload):
    now = utcnow()
    # Apply lazy wallet expiry & IST rollover on every submit attempt, then lock session + wallet
    # inside a single atomic award transaction below.
    wallet = _wallet_for(user_id, lock=True)
    _expire_wallet(wallet, now)
    _rollover_day(wallet)
    db.session.commit()

    row = (
        GameSession.query.filter_by(id=session_id, user_id=user_id)
        .with_for_update(of=GameSession)
        .first()
    )
    if row is None:
        raise GameError("GAME_SESSION_NOT_FOUND", "Game session not found.", 404)
    if row.status != "active":
        raise GameError("GAME_SESSION_USED", "This game session has already been submitted or rejected.", 409)

    started_at = as_utc(row.started_at)
    if now >= started_at + SESSION_TTL:
        row.status = "expired"
        row.completed_at = now
        db.session.commit()
        raise GameError("GAME_SESSION_EXPIRED", "This game session expired. Start another round.", 409)

    if not is_game_enabled(row.game_type):
        row.status = "rejected"
        row.completed_at = now
        db.session.commit()
        raise GameError("GAME_DISABLED", "This game is currently disabled.", 403)

    if not is_game_open(now) and not _submit_grace_allowed(started_at, now):
        row.status = "rejected"
        row.completed_at = now
        db.session.commit()
        raise GameError("CANTEEN_CLOSED", "The canteen is closed. This round cannot earn tokens.", 403)

    if not isinstance(payload, dict):
        row.status = "rejected"
        row.completed_at = now
        db.session.commit()
        raise GameError("INVALID_GAME_INPUT", "The submitted game result is invalid.", 400)

    actual_elapsed_ms = max(0, int((now - started_at).total_seconds() * 1000))
    try:
        score, earned = _evaluate_game_submission(row.game_type, row.seed, payload, actual_elapsed_ms)
    except (TypeError, ValueError):
        row.status = "rejected"
        row.completed_at = now
        db.session.commit()
        raise GameError("INVALID_GAME_INPUT", "The submitted game result is invalid.", 400)
    except GameError:
        row.status = "rejected"
        row.completed_at = now
        db.session.commit()
        raise

    try:
        wallet = _wallet_for(user_id, lock=True)
        _expire_wallet(wallet, now)
        _rollover_day(wallet)
        earned_today = int(wallet.earned_today or 0)
        balance = int(wallet.balance or 0)
        credited = min(max(0, int(earned)), max(0, DAILY_CAP - earned_today), max(0, WALLET_CAP - balance))

        old_balance = balance
        wallet.balance = balance + credited
        wallet.earned_today = earned_today + credited
        wallet.updated_at = now
        if old_balance < WALLET_CAP and wallet.balance == WALLET_CAP:
            wallet.max_reached_at = now
            wallet.expires_at = now + timedelta(hours=24)
            wallet.notified_at_max = False

        row.status = "completed"
        row.completed_at = now
        row.score = int(score)
        row.tokens_awarded = credited
        if credited:
            db.session.add(TokenTransaction(
                user_id=user_id,
                delta=credited,
                reason="game_reward",
                session_id=row.id,
                created_at=now,
            ))
        db.session.commit()
    except IntegrityError as exc:
        db.session.rollback()
        raise GameError("GAME_SESSION_USED", "This game session reward was already recorded.", 409) from exc

    wallet_state = _wallet_payload(wallet, is_game_open(now))
    return {
        "session_id": row.id,
        "game_type": row.game_type,
        "score": row.score,
        "tokens_awarded": credited,
        "earned_from_game": int(earned),
        "wallet": wallet_state,
        "show_max_warning": wallet_state["show_max_warning"],
        "expires_at": as_utc(wallet.expires_at).isoformat() if wallet.expires_at else None,
    }


def acknowledge_max_warning(user_id):
    wallet = _wallet_for(user_id, lock=True)
    _expire_wallet(wallet)
    _rollover_day(wallet)
    if wallet.balance >= WALLET_CAP:
        wallet.notified_at_max = True
        wallet.updated_at = utcnow()
    db.session.commit()
    return _wallet_payload(wallet, is_game_open())


def expire_stale_wallets(batch_size=100):
    """Reset wallets whose 24-hour cap deadline passed; safe for the scheduled CLI sweep."""
    if not isinstance(batch_size, int) or not 1 <= batch_size <= 1000:
        raise ValueError("batch_size must be between 1 and 1000.")
    now = utcnow()
    expired = 0
    last_id = 0
    while True:
        try:
            rows = (
                StudentTokenWallet.query
                .filter(StudentTokenWallet.id > last_id, StudentTokenWallet.expires_at <= now)
                .order_by(StudentTokenWallet.id)
                .with_for_update(of=StudentTokenWallet)
                .limit(batch_size)
                .all()
            )
            if not rows:
                return expired
            for wallet in rows:
                last_id = wallet.id
                if _expire_wallet(wallet, now):
                    expired += 1
            db.session.commit()
        except Exception:
            db.session.rollback()
            raise


def prune_old_game_sessions(retention_days=DEFAULT_SESSION_RETENTION_DAYS, batch_size=500):
    """Delete finished game sessions older than retention_days while preserving financial ledger rows."""
    if not isinstance(retention_days, int) or not 1 <= retention_days <= 365:
        raise ValueError("retention_days must be between 1 and 365.")
    if not isinstance(batch_size, int) or not 1 <= batch_size <= 5000:
        raise ValueError("batch_size must be between 1 and 5000.")

    now = utcnow()
    stale_active_cutoff = now - SESSION_TTL
    retention_cutoff = now - timedelta(days=retention_days)

    # Mark stale active sessions as expired first so abandoned sessions are eventually cleaned up.
    (
        GameSession.query
        .filter(GameSession.status == "active", GameSession.started_at <= stale_active_cutoff)
        .update({"status": "expired", "completed_at": now}, synchronize_session=False)
    )
    db.session.commit()

    removed = 0
    while True:
        try:
            ids = [
                row_id
                for (row_id,) in (
                    GameSession.query
                    .filter(
                        GameSession.status.in_(("completed", "expired", "rejected")),
                        GameSession.started_at <= retention_cutoff,
                    )
                    .with_entities(GameSession.id)
                    .limit(batch_size)
                    .all()
                )
            ]
            if not ids:
                return removed
            # Detach session_id on TokenTransaction explicitly for SQLite compatibility when FK PRAGMA is off.
            TokenTransaction.query.filter(TokenTransaction.session_id.in_(ids)).update(
                {"session_id": None},
                synchronize_session=False,
            )
            deleted = GameSession.query.filter(GameSession.id.in_(ids)).delete(synchronize_session=False)
            db.session.commit()
            removed += int(deleted or 0)
        except Exception:
            db.session.rollback()
            raise


def restore_order_tokens(order, now=None):
    """Restore redeemed tokens once when an unpaid order expires or is cancelled/refunded."""
    redeemed = int(getattr(order, "tokens_redeemed", 0) or 0)
    if redeemed <= 0 or bool(getattr(order, "tokens_refunded", False)):
        return 0
    now = as_utc(now or utcnow())
    original_expiry = as_utc(getattr(order, "token_expires_at_snapshot", None))
    if original_expiry is not None and now >= original_expiry:
        order.tokens_refunded = True
        return 0

    wallet = _wallet_for(order.student_id, lock=True)
    _expire_wallet(wallet, now)
    _rollover_day(wallet)
    restore = min(redeemed, max(0, WALLET_CAP - int(wallet.balance or 0)))
    if restore:
        wallet.balance += restore
        wallet.updated_at = now
        if wallet.balance >= WALLET_CAP and wallet.expires_at is None:
            if original_expiry is not None:
                wallet.expires_at = original_expiry
                wallet.max_reached_at = original_expiry - timedelta(hours=24)
            else:
                wallet.max_reached_at = now
                wallet.expires_at = now + timedelta(hours=24)
            wallet.notified_at_max = False
        db.session.add(TokenTransaction(
            user_id=order.student_id,
            delta=restore,
            reason="order_refund",
            order_id=order.id,
            created_at=now,
        ))
    order.tokens_refunded = True
    return restore
