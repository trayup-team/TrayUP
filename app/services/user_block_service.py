# Business logic service for user block service.
"""Student blocking, payment-rejection auto-ban (>4 rejections), phone blacklist, and admin-only unban."""

from sqlalchemy import desc, or_

from app.extensions import db
from app.models.blocked_phone import BlockedPhone
from app.models.order import Order
from app.models.user import User, UserRole
from app.models.user_session import UserSession
from app.security.account_rules import normalize_mobile_number
from app.services.errors import OrderError
from app.services.time_utils import utcnow

# Auto-block when a user's payment has been rejected MORE than 4 times (i.e. on the 5th rejection).
MAX_ALLOWED_PAYMENT_REJECTIONS = 4
PAYMENT_REJECTION_BLOCK_THRESHOLD = MAX_ALLOWED_PAYMENT_REJECTIONS + 1


def _normalize_optional_phone(raw_phone):
    if not isinstance(raw_phone, str) or not raw_phone.strip():
        return None
    return normalize_mobile_number(raw_phone)


def is_phone_blocked(raw_phone) -> bool:
    """Return True if the normalized Indian mobile number is blacklisted or belongs to a blocked user."""
    normalized = _normalize_optional_phone(raw_phone)
    if not normalized:
        return False
    if BlockedPhone.query.filter_by(mobile_number=normalized).first() is not None:
        return True
    blocked_user = User.query.filter_by(mobile_number=normalized, is_blocked=True).first()
    return blocked_user is not None


def _blacklist_phone(raw_phone, user_id, actor_id, reason):
    normalized = _normalize_optional_phone(raw_phone)
    if not normalized:
        return
    existing = BlockedPhone.query.filter_by(mobile_number=normalized).first()
    if existing is None:
        db.session.add(
            BlockedPhone(
                mobile_number=normalized,
                user_id=user_id,
                reason=reason,
                blocked_by_id=actor_id,
                created_at=utcnow(),
            )
        )
    else:
        if user_id and existing.user_id is None:
            existing.user_id = user_id
        if reason:
            existing.reason = reason
        if actor_id:
            existing.blocked_by_id = actor_id


def _revoke_user_sessions(user_id):
    now = utcnow()
    UserSession.query.filter(
        UserSession.user_id == user_id,
        UserSession.revoked_at.is_(None),
    ).update({UserSession.revoked_at: now}, synchronize_session=False)


def serialize_student_moderation(user):
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "mobile_number": user.mobile_number,
        "mobile_verified": bool(getattr(user, "mobile_verified", False)),
        "is_active": bool(user.is_active),
        "is_blocked": bool(getattr(user, "is_blocked", False)),
        "blocked_at": user.blocked_at.isoformat() if getattr(user, "blocked_at", None) else None,
        "blocked_reason": getattr(user, "blocked_reason", None),
        "blocked_by_id": getattr(user, "blocked_by_id", None),
        "payment_rejection_count": int(getattr(user, "payment_rejection_count", 0) or 0),
        "rejection_limit": MAX_ALLOWED_PAYMENT_REJECTIONS,
        "created_at": user.created_at.isoformat() if user.created_at else None,
    }


def block_user(user_id, actor_id, reason=None, extra_phones=None, commit=True):
    """Block a student account, blacklist their mobile number(s), and revoke active sessions.

    Callable by both ADMIN and KITCHEN staff (enforced at the route layer).
    """
    user = db.session.get(User, user_id)
    if user is None:
        raise OrderError("USER_NOT_FOUND", "User not found.", 404)
    if user.role != UserRole.STUDENT:
        raise OrderError("CANNOT_BLOCK_STAFF", "Only student accounts can be blocked here.", 403)
    if actor_id and user.id == actor_id:
        raise OrderError("CANNOT_BLOCK_SELF", "You cannot block your own account.", 400)

    clean_reason = (reason or "").strip()[:255] or "Blocked by canteen staff"
    now = utcnow()
    user.is_blocked = True
    user.is_active = False
    user.blocked_at = now
    user.blocked_reason = clean_reason
    user.blocked_by_id = actor_id

    phones_to_block = []
    if user.mobile_number:
        phones_to_block.append(user.mobile_number)
    if extra_phones:
        phones_to_block.extend(extra_phones)

    # Also blacklist any valid Indian phone number used on this student's orders.
    recent_order_phones = (
        db.session.query(Order.customer_phone)
        .filter(Order.student_id == user.id, Order.customer_phone.isnot(None))
        .distinct()
        .all()
    )
    for (phone,) in recent_order_phones:
        if phone:
            phones_to_block.append(phone)

    for phone in phones_to_block:
        _blacklist_phone(phone, user.id, actor_id, clean_reason)

    _revoke_user_sessions(user.id)

    if commit:
        db.session.commit()
    return user


def unban_user(user_id, admin_id, commit=True):
    """Unban a blocked student, reset their payment rejection count, and remove their phone blacklist.

    Strictly ADMIN-only (enforced at the route layer).
    """
    user = db.session.get(User, user_id)
    if user is None:
        raise OrderError("USER_NOT_FOUND", "User not found.", 404)
    if user.role != UserRole.STUDENT:
        raise OrderError("CANNOT_UNBAN_STAFF", "Use staff management to activate or deactivate staff accounts.", 400)

    user.is_blocked = False
    user.is_active = True
    user.blocked_at = None
    user.blocked_reason = None
    user.blocked_by_id = None
    user.payment_rejection_count = 0

    conditions = [BlockedPhone.user_id == user.id]
    normalized_mobile = _normalize_optional_phone(user.mobile_number)
    if normalized_mobile:
        conditions.append(BlockedPhone.mobile_number == normalized_mobile)
    BlockedPhone.query.filter(or_(*conditions)).delete(synchronize_session=False)

    if commit:
        db.session.commit()
    return user


def record_payment_rejection(student_id, staff_id, order_phone=None, reason=None, commit=False):
    """Increment a student's payment rejection count and auto-block if rejections exceed 4."""
    user = db.session.get(User, student_id)
    if user is None or user.role != UserRole.STUDENT:
        return {"payment_rejection_count": 0, "auto_blocked": False}

    user.payment_rejection_count = int(user.payment_rejection_count or 0) + 1
    auto_blocked = False

    if user.payment_rejection_count >= PAYMENT_REJECTION_BLOCK_THRESHOLD and not user.is_blocked:
        auto_reason = (
            f"Automatically blocked after {user.payment_rejection_count} rejected payments"
            + (f" (last: {reason.strip()[:120]})" if isinstance(reason, str) and reason.strip() else "")
        )
        block_user(
            user.id,
            actor_id=staff_id,
            reason=auto_reason,
            extra_phones=[order_phone] if order_phone else None,
            commit=False,
        )
        auto_blocked = True
    elif user.is_blocked and order_phone:
        _blacklist_phone(order_phone, user.id, staff_id, user.blocked_reason or "Blocked user")

    if commit:
        db.session.commit()

    return {
        "payment_rejection_count": user.payment_rejection_count,
        "auto_blocked": auto_blocked,
    }


def list_students(search=None, blocked_only=False, limit=100):
    """List student accounts with rejection counts and block status."""
    query = User.query.filter(User.role == UserRole.STUDENT)
    if blocked_only:
        query = query.filter(User.is_blocked.is_(True))
    if isinstance(search, str) and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                User.name.ilike(term),
                User.mobile_number.ilike(term),
                User.email.ilike(term),
            )
        )
    safe_limit = max(1, min(int(limit or 100), 250))
    rows = (
        query.order_by(
            desc(User.is_blocked),
            desc(User.payment_rejection_count),
            desc(User.created_at),
        )
        .limit(safe_limit)
        .all()
    )
    return [serialize_student_moderation(u) for u in rows]
