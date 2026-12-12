# Business logic service for admin rewards service.
"""Administrator rewards analytics, wallet lookup, ledger audit, and game toggles."""

from datetime import timedelta
from sqlalchemy import func, or_

from app.extensions import db
from app.models.game_token import (
    ALL_GAME_TYPES,
    GameConfig,
    GameSession,
    StudentTokenWallet,
    TokenTransaction,
)
from app.models.user import User, UserRole
from app.services.cache_service import invalidate_canteen_cache
from app.services.errors import GameError, ServiceValidationError
from app.services.game_service import (
    GAME_CATALOG,
    WALLET_CAP,
    _expire_wallet,
    _rollover_day,
    _wallet_for,
    _wallet_payload,
    is_game_open,
)
from app.services.time_utils import as_utc, today_ist, utcnow


def get_rewards_overview():
    now = utcnow()
    today = today_ist()

    total_held = int(
        db.session.query(func.coalesce(func.sum(StudentTokenWallet.balance), 0)).scalar() or 0
    )
    earned_today_total = int(
        db.session.query(func.coalesce(func.sum(StudentTokenWallet.earned_today), 0))
        .filter(StudentTokenWallet.earned_today_date == today)
        .scalar()
        or 0
    )
    full_wallets = int(
        StudentTokenWallet.query.filter(StudentTokenWallet.balance >= WALLET_CAP).count()
    )

    reason_totals = dict(
        db.session.query(TokenTransaction.reason, func.coalesce(func.sum(TokenTransaction.delta), 0))
        .group_by(TokenTransaction.reason)
        .all()
    )
    total_redeemed = abs(int(reason_totals.get("order_discount", 0) or 0))
    total_refunded = int(reason_totals.get("order_refund", 0) or 0)
    total_expired = abs(int(reason_totals.get("max_cap_expired", 0) or 0))
    total_earned_all_time = int(reason_totals.get("game_reward", 0) or 0)

    # Game-type analytics
    session_stats = {}
    for game_type, status, count, max_score, avg_score, awarded in (
        db.session.query(
            GameSession.game_type,
            GameSession.status,
            func.count(GameSession.id),
            func.coalesce(func.max(GameSession.score), 0),
            func.coalesce(func.avg(GameSession.score), 0),
            func.coalesce(func.sum(GameSession.tokens_awarded), 0),
        )
        .group_by(GameSession.game_type, GameSession.status)
        .all()
    ):
        entry = session_stats.setdefault(game_type, {
            "completed": 0,
            "rejected": 0,
            "expired": 0,
            "active": 0,
            "max_score": 0,
            "avg_score": 0.0,
            "tokens_awarded": 0,
        })
        entry[status] = int(count or 0)
        if status == "completed":
            entry["max_score"] = int(max_score or 0)
            entry["avg_score"] = round(float(avg_score or 0.0), 1)
            entry["tokens_awarded"] = int(awarded or 0)

    configs = {row.game_type: row for row in GameConfig.query.all()}
    games = []
    for meta in GAME_CATALOG:
        gtype = meta["game_type"]
        cfg = configs.get(gtype)
        stats = session_stats.get(gtype, {})
        games.append({
            **meta,
            "is_enabled": True if cfg is None else bool(cfg.is_enabled),
            "completed_sessions": int(stats.get("completed", 0)),
            "rejected_sessions": int(stats.get("rejected", 0)),
            "max_score": int(stats.get("max_score", 0)),
            "avg_score": float(stats.get("avg_score", 0.0)),
            "tokens_awarded": int(stats.get("tokens_awarded", 0)),
        })

    # Suspicious repeated rejected attempts in the last 24 hours
    cutoff_24h = now - timedelta(hours=24)
    suspicious_rows = (
        db.session.query(
            GameSession.user_id,
            User.name,
            User.email,
            func.count(GameSession.id).label("reject_count"),
            func.max(GameSession.completed_at).label("last_rejected_at"),
        )
        .join(User, User.id == GameSession.user_id)
        .filter(GameSession.status == "rejected", GameSession.completed_at >= cutoff_24h)
        .group_by(GameSession.user_id, User.name, User.email)
        .having(func.count(GameSession.id) >= 3)
        .order_by(func.count(GameSession.id).desc())
        .limit(25)
        .all()
    )
    suspicious = [
        {
            "user_id": int(uid),
            "name": name,
            "email": email,
            "rejected_attempts_24h": int(rcount),
            "last_rejected_at": as_utc(last_at).isoformat() if last_at else None,
        }
        for uid, name, email, rcount, last_at in suspicious_rows
    ]

    return {
        "summary": {
            "tokens_currently_held": total_held,
            "tokens_earned_today": earned_today_total,
            "tokens_earned_all_time": total_earned_all_time,
            "tokens_redeemed": total_redeemed,
            "tokens_refunded": total_refunded,
            "tokens_expired": total_expired,
            "full_wallets_count": full_wallets,
        },
        "games": games,
        "suspicious_activity": suspicious,
    }


def search_student_wallets(query_text="", limit=40):
    limit = max(1, min(100, int(limit or 40)))
    q = (query_text or "").strip()

    user_query = User.query.filter(User.role == UserRole.STUDENT)
    if q:
        if q.isdigit():
            user_query = user_query.filter(
                or_(
                    User.id == int(q),
                    User.mobile_number.ilike(f"%{q}%"),
                    User.email.ilike(f"%{q}%"),
                    User.name.ilike(f"%{q}%"),
                )
            )
        else:
            user_query = user_query.filter(
                or_(
                    User.email.ilike(f"%{q}%"),
                    User.name.ilike(f"%{q}%"),
                    User.mobile_number.ilike(f"%{q}%"),
                )
            )

    students = user_query.order_by(User.id.desc()).limit(limit).all()
    if not students:
        return []

    student_ids = [s.id for s in students]
    wallets = {
        w.user_id: w
        for w in StudentTokenWallet.query.filter(StudentTokenWallet.user_id.in_(student_ids)).all()
    }
    today = today_ist()
    results = []
    for student in students:
        w = wallets.get(student.id)
        balance = int(w.balance or 0) if w else 0
        earned_today = int(w.earned_today or 0) if (w and w.earned_today_date == today) else 0
        results.append({
            "user_id": student.id,
            "name": student.name,
            "email": student.email,
            "mobile_number": student.mobile_number,
            "balance": balance,
            "discount_percent": balance // 10,
            "earned_today": earned_today,
            "expires_at": as_utc(w.expires_at).isoformat() if (w and w.expires_at) else None,
            "updated_at": as_utc(w.updated_at).isoformat() if (w and w.updated_at) else None,
        })
    return results


def get_student_wallet_detail(user_id):
    student = db.session.get(User, user_id)
    if student is None or student.role != UserRole.STUDENT:
        raise GameError("STUDENT_NOT_FOUND", "Student account not found.", 404)

    now = utcnow()
    wallet = _wallet_for(student.id, lock=True)
    _expire_wallet(wallet, now)
    _rollover_day(wallet)
    db.session.commit()

    tx_rows = (
        TokenTransaction.query
        .filter_by(user_id=student.id)
        .order_by(TokenTransaction.created_at.desc(), TokenTransaction.id.desc())
        .limit(40)
        .all()
    )
    session_rows = (
        GameSession.query
        .filter_by(user_id=student.id)
        .order_by(GameSession.started_at.desc())
        .limit(30)
        .all()
    )

    return {
        "student": {
            "id": student.id,
            "name": student.name,
            "email": student.email,
            "mobile_number": student.mobile_number,
        },
        "wallet": _wallet_payload(wallet, is_game_open(now)),
        "transactions": [
            {
                "id": tx.id,
                "delta": int(tx.delta),
                "reason": tx.reason,
                "order_number": tx.order.order_number if tx.order else None,
                "game_type": tx.game_session.game_type if tx.game_session else None,
                "note": tx.note,
                "actor_user_id": tx.actor_user_id,
                "created_at": as_utc(tx.created_at).isoformat() if tx.created_at else None,
            }
            for tx in tx_rows
        ],
        "sessions": [
            {
                "id": s.id,
                "game_type": s.game_type,
                "status": s.status,
                "score": int(s.score or 0),
                "tokens_awarded": int(s.tokens_awarded or 0),
                "started_at": as_utc(s.started_at).isoformat() if s.started_at else None,
                "completed_at": as_utc(s.completed_at).isoformat() if s.completed_at else None,
            }
            for s in session_rows
        ],
    }


def adjust_student_wallet(user_id, admin_user_id, payload):
    if not isinstance(payload, dict):
        raise ServiceValidationError({"body": "Request body must be a JSON object."})

    student = db.session.get(User, user_id)
    if student is None or student.role != UserRole.STUDENT:
        raise GameError("STUDENT_NOT_FOUND", "Student account not found.", 404)

    delta = payload.get("delta")
    reason = payload.get("reason")
    errors = {}
    if isinstance(delta, bool) or not isinstance(delta, int) or delta == 0 or abs(delta) > WALLET_CAP:
        errors["delta"] = "Enter a non-zero whole token adjustment between -200 and 200."
    if not isinstance(reason, str) or not 3 <= len(reason.strip()) <= 200:
        errors["reason"] = "Provide a reason between 3 and 200 characters."
    if errors:
        raise ServiceValidationError(errors)

    clean_reason = reason.strip()
    now = utcnow()
    wallet = _wallet_for(student.id, lock=True)
    _expire_wallet(wallet, now)
    _rollover_day(wallet)

    old_balance = int(wallet.balance or 0)
    new_balance = old_balance + delta
    if new_balance < 0 or new_balance > WALLET_CAP:
        db.session.commit()
        raise ServiceValidationError({
            "delta": f"Resulting balance must stay between 0 and {WALLET_CAP} (current balance: {old_balance})."
        })

    wallet.balance = new_balance
    wallet.updated_at = now
    if old_balance < WALLET_CAP and new_balance == WALLET_CAP:
        wallet.max_reached_at = now
        wallet.expires_at = now + timedelta(hours=24)
        wallet.notified_at_max = False
    elif new_balance < WALLET_CAP:
        wallet.max_reached_at = None
        wallet.expires_at = None
        wallet.notified_at_max = False

    db.session.add(TokenTransaction(
        user_id=student.id,
        delta=delta,
        reason="admin_adjustment",
        actor_user_id=admin_user_id,
        note=clean_reason,
        created_at=now,
    ))
    db.session.commit()
    return get_student_wallet_detail(student.id)


def update_game_availability(admin_user_id, payload):
    if not isinstance(payload, dict):
        raise ServiceValidationError({"body": "Request body must be a JSON object."})

    game_type = payload.get("game_type")
    is_enabled = payload.get("is_enabled")
    errors = {}
    if not isinstance(game_type, str) or game_type not in ALL_GAME_TYPES:
        errors["game_type"] = "Unknown game type."
    if not isinstance(is_enabled, bool):
        errors["is_enabled"] = "is_enabled must be true or false."
    if errors:
        raise ServiceValidationError(errors)

    now = utcnow()
    cfg = db.session.get(GameConfig, game_type)
    if cfg is None:
        cfg = GameConfig(game_type=game_type, is_enabled=is_enabled, updated_at=now, updated_by=admin_user_id)
        db.session.add(cfg)
    else:
        cfg.is_enabled = is_enabled
        cfg.updated_at = now
        cfg.updated_by = admin_user_id
    db.session.commit()
    invalidate_canteen_cache()
    return get_rewards_overview()
