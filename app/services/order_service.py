# Business logic service for order service.
import hashlib
import secrets
import time
from datetime import timedelta

from flask import current_app
from sqlalchemy.exc import IntegrityError

from app.extensions import db
from app.models.order import Order, OrderStatus, PaymentStatus
from app.models.order_item import OrderItem
from app.models.order_status_history import OrderStatusHistory
from app.models.payment import Payment, PaymentRecordStatus
from app.services.collection_service import expire_collection_tokens
from app.services.canteen_service import get_status, is_open_now
from app.services.errors import OrderError
from app.services.order_details import CustomerDetails, request_fingerprint
from app.services.pickup_service import (
    release_pickup_places,
    require_open_window,
    reserve_pickup_places,
)
from app.services.pickup_slot_service import (
    assert_slot_has_capacity,
    encode_instructions_with_slot,
)
from app.services.inventory_service import release_reservations, reserve_stock, return_sold_stock
from app.services.pricing_service import normalize_requested_items, normalize_redeem_tokens, price_order
from app.models.game_token import TokenTransaction
from app.services.game_service import _expire_wallet, _rollover_day, _wallet_for, restore_order_tokens
from app.services.time_utils import as_utc, utcnow
from app.services.firebase_service import sync_order_to_firebase

MAX_IDEMPOTENCY_KEY_LENGTH = 64
EXPIRY_NOTE = "Payment not completed in time"
DEFAULT_EXPIRY_BATCH_SIZE = 100
MAX_EXPIRY_BATCH_SIZE = 1000


def _generate_order_number():
    stamp = utcnow().strftime("%y%m%d")
    return f"TU{stamp}{secrets.token_hex(4).upper()}"


def _hash_token(raw_token):
    # Only the hash is stored. The raw token is returned to the student once.
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _validate_idempotency_key(key):
    if key is None:
        return None
    key = key.strip()
    if not key or len(key) > MAX_IDEMPOTENCY_KEY_LENGTH:
        raise OrderError(
            "INVALID_IDEMPOTENCY_KEY",
            f"Idempotency-Key must be 1 to {MAX_IDEMPOTENCY_KEY_LENGTH} characters.",
        )
    return key


def _find_existing_order(student_id, key):
    return Order.query.filter_by(student_id=student_id, idempotency_key=key).first()


def _assert_same_request(existing, requested, fingerprint, redeem_tokens=0):
    """A reused key must carry the same request. Otherwise it would return the wrong order."""
    if existing.request_fingerprint is not None:
        same = existing.request_fingerprint == fingerprint
    else:
        # Legacy orders predate token fingerprints; never let a new token redemption piggyback
        # on an old idempotency key whose stored request did not include that redemption.
        stored = sorted((line.menu_item_id, line.quantity) for line in existing.items)
        same = stored == sorted(requested) and int(getattr(existing, "tokens_redeemed", 0) or 0) == redeem_tokens
    if not same:
        raise OrderError(
            "IDEMPOTENCY_KEY_REUSED",
            "This Idempotency-Key was already used for a different order.",
            409,
        )


def _reuse_existing(existing, requested, fingerprint, redeem_tokens=0):
    """Check a reused key before returning its order. The request must match, and the order must still be live.

    A cancelled or expired order can never be paid, so returning it would leave the student stuck on it.
    """
    _assert_same_request(existing, requested, fingerprint, redeem_tokens=redeem_tokens)
    if (
        existing.order_status == OrderStatus.PENDING_PAYMENT
        and existing.payment_status == PaymentStatus.PENDING
        and payment_window_closed(existing)
    ):
        expire_order(existing)
        db.session.commit()
        raise OrderError(
            "ORDER_EXPIRED",
            "This order's payment window has expired. Place a new order.",
            409,
        )
    if existing.order_status == OrderStatus.CANCELLED:
        raise OrderError(
            "ORDER_CANCELLED",
            "This order was cancelled. Place a new order.",
            409,
        )


def payment_window_closed(order, now=None):
    """True once an unpaid order has waited longer than ORDER_PAYMENT_EXPIRY_MINUTES."""
    now = now or utcnow()
    minutes = current_app.config["ORDER_PAYMENT_EXPIRY_MINUTES"]
    configured_expiry = as_utc(order.created_at) + timedelta(minutes=minutes)
    explicit_expiry = as_utc(order.expires_at) if order.expires_at is not None else configured_expiry
    return min(configured_expiry, explicit_expiry) <= now


def expire_order(order, now=None):
    """Cancel one unpaid order and free its held stock. The caller must commit."""
    now = now or utcnow()
    previous_status = order.order_status

    order.order_status = OrderStatus.CANCELLED
    order.payment_status = PaymentStatus.FAILED
    restore_order_tokens(order, now)
    release_pickup_places(order.id)
    release_reservations(order.id)

    db.session.add(OrderStatusHistory(
        order_id=order.id,
        previous_status=previous_status,
        new_status=OrderStatus.CANCELLED,
        changed_by=None,  # System change, not a staff member
        changed_at=now,
        notes=EXPIRY_NOTE,
    ))


def _unpaid_pending_orders():
    return Order.query.filter(
        Order.order_status == OrderStatus.PENDING_PAYMENT,
        Order.payment_status == PaymentStatus.PENDING,
    )


def expire_unpaid_orders(batch_size=DEFAULT_EXPIRY_BATCH_SIZE):
    """Cancel every unpaid order whose payment window has closed. Returns how many.

    Orders are processed in batches of `batch_size`. Each batch commits on its own, so a long
    backlog never holds one large transaction open, and a failure undoes only the batch in
    progress. Paid orders are never touched. Runs lazily before each new order, and from the
    `expire-orders` CLI command.
    """
    if not isinstance(batch_size, int) or not 1 <= batch_size <= MAX_EXPIRY_BATCH_SIZE:
        raise ValueError(f"batch_size must be between 1 and {MAX_EXPIRY_BATCH_SIZE}.")

    now = utcnow()
    expired_total = 0
    last_id = 0
    while True:
        try:
            batch = (
                _unpaid_pending_orders()
                .filter(Order.id > last_id)
                .order_by(Order.id)
                .with_for_update()
                .limit(batch_size)
                .all()
            )
            if not batch:
                return expired_total
            last_id = batch[-1].id

            expired_in_batch = 0
            for order in batch:
                if payment_window_closed(order, now):
                    expire_order(order, now)
                    expired_in_batch += 1
            db.session.commit()
            expired_total += expired_in_batch
        except Exception:
            db.session.rollback()
            raise


def expiry_status(now=None):
    """Read-only health check for the expiry sweep. It never changes an order.

    `oldest_overdue_minutes` is how far past its payment window the oldest unpaid order is,
    or None when nothing is overdue. `stalled` is True once that passes
    ORDER_EXPIRY_ALERT_MINUTES, which usually means the scheduled sweep is not running.
    """
    now = now or utcnow()
    window = timedelta(minutes=current_app.config["ORDER_PAYMENT_EXPIRY_MINUTES"])
    alert_minutes = current_app.config["ORDER_EXPIRY_ALERT_MINUTES"]

    overdue_count = 0
    oldest_minutes = None
    for (created_at,) in _unpaid_pending_orders().with_entities(Order.created_at).all():
        past_window = (now - window) - as_utc(created_at)
        if past_window >= timedelta(0):
            overdue_count += 1
            minutes = past_window.total_seconds() / 60
            if oldest_minutes is None or minutes > oldest_minutes:
                oldest_minutes = minutes

    return {
        "overdue_orders": overdue_count,
        "oldest_overdue_minutes": round(oldest_minutes, 2) if oldest_minutes is not None else None,
        "stalled": oldest_minutes is not None and oldest_minutes > alert_minutes,
    }


_LAST_EXPIRY_SWEEP_MONOTONIC = 0.0
_EXPIRY_SWEEP_INTERVAL_SECONDS = 30.0


def _sweep_expired_orders_safely():
    """Free stock held by expired orders before a new order is priced.

    Throttled in non-testing environments so rapid order creation never stalls on
    repeated full-table expiry sweeps. If the sweep fails, students can still order.
    """
    global _LAST_EXPIRY_SWEEP_MONOTONIC
    now_mono = time.monotonic()
    if not current_app.testing and (now_mono - _LAST_EXPIRY_SWEEP_MONOTONIC) < _EXPIRY_SWEEP_INTERVAL_SECONDS:
        return
    try:
        expire_unpaid_orders()
        _LAST_EXPIRY_SWEEP_MONOTONIC = time.monotonic()
    except Exception:
        current_app.logger.exception("Could not expire unpaid orders before creating a new order.")


def create_order(
    student_id,
    raw_items,
    idempotency_key=None,
    customer=None,
    redeem_tokens=0,
):
    """Create a pending_payment order and reserve its stock in one transaction.

    Returns (order, raw_tracking_token). raw_tracking_token is None when an existing
    order is returned for a retried key, because the raw token was shown the first time.
    A reused key with a different request raises IDEMPOTENCY_KEY_REUSED (409).
    """
    key = _validate_idempotency_key(idempotency_key)
    customer = customer or CustomerDetails()

    requested = normalize_requested_items(raw_items)
    redeem_tokens = normalize_redeem_tokens(redeem_tokens)
    fingerprint = request_fingerprint(requested, customer, redeem_tokens=redeem_tokens)

    # Expire a full wallet and roll the IST daily counter on every checkout attempt,
    # including idempotent retries and attempts that later fail a pickup/canteen check.
    try:
        wallet = _wallet_for(student_id, lock=True)
        if wallet is not None:
            _expire_wallet(wallet, utcnow())
            _rollover_day(wallet)
            db.session.commit()
    except Exception:
        db.session.rollback()
        if redeem_tokens:
            raise
        current_app.logger.exception("Non-fatal wallet rollover failure for student %s", student_id)

    if key:
        existing = _find_existing_order(student_id, key)
        if existing:
            _reuse_existing(existing, requested, fingerprint, redeem_tokens=redeem_tokens)
            return existing, None

    # Temporarily disabled: pre-order window enforcement commented out so students can order at any time.
    # pickup_window = require_open_window()
    pickup_window = None
    open_now, closed_reason = is_open_now()
    if not open_now:
        raise OrderError(
            "CANTEEN_CLOSED",
            closed_reason or "The canteen is not accepting new orders right now.",
            409,
        )

    _sweep_expired_orders_safely()

    if getattr(customer, "pickup_slot", None):
        assert_slot_has_capacity(customer.pickup_slot)

    priced = price_order(requested, redeem_tokens=redeem_tokens)
    raw_token = secrets.token_urlsafe(32)

    # Lock and verify the wallet when redeeming tokens; skip redundant locking otherwise.
    wallet = None
    wallet_expiry_snapshot = None
    if redeem_tokens:
        wallet = _wallet_for(student_id, lock=True)
        if wallet is None:
            raise OrderError("INSUFFICIENT_TOKENS", "Your token balance changed. Refresh checkout and try again.", 409)
        now = utcnow()
        _expire_wallet(wallet, now)
        _rollover_day(wallet)
        wallet_expiry_snapshot = wallet.expires_at
        if int(wallet.balance or 0) < redeem_tokens:
            # Persist lazy expiry/day-rollover work even when the requested redemption is refused.
            db.session.commit()
            raise OrderError("INSUFFICIENT_TOKENS", "Your token balance changed. Refresh checkout and try again.", 409)

    order = Order(
        order_number=_generate_order_number(),
        canteen_id=priced.canteen_id,
        student_id=student_id,
        idempotency_key=key,
        expires_at=utcnow() + timedelta(minutes=current_app.config["ORDER_PAYMENT_EXPIRY_MINUTES"]),
        subtotal_paise=priced.subtotal_paise,
        discount_paise=priced.discount_paise,
        tax_paise=priced.tax_paise,
        tokens_redeemed=redeem_tokens,
        token_discount_amount=priced.token_discount_paise,
        token_expires_at_snapshot=wallet_expiry_snapshot,
        tokens_refunded=False,
        total_paise=priced.total_paise,
        payment_status=PaymentStatus.PENDING,
        order_status=OrderStatus.PENDING_PAYMENT,
        tracking_token_hash=_hash_token(raw_token),
        request_fingerprint=fingerprint,
        customer_name=customer.name,
        customer_phone=customer.phone,
        pickup_session_at=pickup_window.session_at if pickup_window is not None else None,
        instructions=encode_instructions_with_slot(customer.instructions, getattr(customer, "pickup_slot", None)),
    )

    for line in priced.lines:
        order.items.append(
            OrderItem(
                menu_item_id=line.menu_item_id,
                item_name_snapshot=line.item_name,
                unit_price_snapshot_paise=line.unit_price_paise,
                quantity=line.quantity,
                line_total_paise=line.line_total_paise,
            )
        )

    try:
        db.session.add(order)
        db.session.flush()  # Assigns order.id, which the stock reservations need.
        if customer.phone:
            from app.models.user import User
            student_user = db.session.get(User, student_id)
            if student_user is not None and not (student_user.mobile_number or "").strip():
                existing_owner = User.query.filter(
                    User.mobile_number == customer.phone,
                    User.id != student_id,
                ).first()
                if existing_owner is None:
                    student_user.mobile_number = customer.phone
        # Temporarily disabled: pre-order capacity holds commented out so students can order at any time.
        # reserve_pickup_places(order, priced.lines, pickup_window)
        reserve_stock(order.id, priced.lines)
        if redeem_tokens:
            wallet.balance -= redeem_tokens
            wallet.updated_at = utcnow()
            if wallet.balance < 200:
                wallet.max_reached_at = None
                wallet.expires_at = None
                wallet.notified_at_max = False
            db.session.add(TokenTransaction(
                user_id=student_id,
                delta=-redeem_tokens,
                reason="order_discount",
                order_id=order.id,
                created_at=utcnow(),
            ))
        db.session.commit()
    except IntegrityError:
        # A parallel request with the same key may have won the race.
        db.session.rollback()
        if key:
            existing = _find_existing_order(student_id, key)
            if existing:
                _reuse_existing(existing, requested, fingerprint, redeem_tokens=redeem_tokens)
                return existing, None
        raise OrderError(
            "ORDER_CREATE_FAILED",
            "Could not create the order. Please try again.",
            500,
        )
    except Exception:
        # Also covers OrderError from reserve_stock. The order and any partial holds are rolled back.
        db.session.rollback()
        raise

    committed_order = db.session.get(Order, order.id)
    if committed_order is not None:
        sync_order_to_firebase(committed_order)
    return committed_order or order, raw_token


def cancel_order(order_id, staff_user_id, reason):
    """Admin cancels an order. Returns (order, refund_required).

    Unpaid orders free their held stock. Paid orders get their sold stock back, and
    their money is flagged REFUND_REQUIRED until an admin refunds it. In both cases
    the collection code stops working immediately.
    """
    try:
        order = Order.query.filter_by(id=order_id).with_for_update().first()
        if order is None:
            raise OrderError("ORDER_NOT_FOUND", "Order not found.", 404)

        if order.order_status == OrderStatus.COLLECTED:
            raise OrderError(
                "ORDER_ALREADY_COLLECTED",
                "This order has already been collected and cannot be cancelled.",
                409,
            )
        if order.order_status == OrderStatus.CANCELLED:
            raise OrderError("ALREADY_CANCELLED", "This order is already cancelled.", 409)

        now = utcnow()
        previous_status = order.order_status

        release_pickup_places(order.id)
        release_reservations(order.id)
        return_sold_stock(order.id)
        expire_collection_tokens(order.id, now)

        captured_payments = Payment.query.filter(
            Payment.order_id == order.id,
            Payment.status.in_([PaymentRecordStatus.PAID, PaymentRecordStatus.PARTIALLY_REFUNDED]),
        ).all()
        for payment in captured_payments:
            payment.status = PaymentRecordStatus.REFUND_REQUIRED
        refund_required = bool(captured_payments)

        # Unpaid/cancelled orders restore tokens immediately. Paid orders wait for a confirmed
        # full refund webhook before their tokens are restored by refund_service.
        if not refund_required:
            restore_order_tokens(order, now)

        # Paid and partly refunded orders keep their payment status. Only unpaid/unconfirmed orders change.
        if order.payment_status in (PaymentStatus.PENDING, PaymentStatus.AWAITING_CONFIRMATION):
            order.payment_status = PaymentStatus.FAILED

        order.order_status = OrderStatus.CANCELLED
        db.session.add(OrderStatusHistory(
            order_id=order.id,
            previous_status=previous_status,
            new_status=OrderStatus.CANCELLED,
            changed_by=staff_user_id,
            changed_at=now,
            notes=reason,
        ))

        db.session.commit()
        committed_order = db.session.get(Order, order.id)
        if committed_order is not None:
            sync_order_to_firebase(committed_order)
        return committed_order or order, refund_required

    except Exception:
        db.session.rollback()
        raise


def cancel_unconfirmed_order_by_student(order_id, student_id, reason="Cancelled by student before payment confirmation"):
    """Allow a student to cancel their own order only while payment is not yet confirmed."""
    order = Order.query.filter_by(id=order_id, student_id=student_id).with_for_update().first()
    if order is None:
        raise OrderError("ORDER_NOT_FOUND", "Order not found.", 404)
    if order.payment_status == PaymentStatus.PAID or order.order_status != OrderStatus.PENDING_PAYMENT:
        raise OrderError(
            "CANNOT_CANCEL_ORDER",
            "Only orders whose payment is not yet confirmed can be cancelled.",
            409,
        )
    updated_order, _ = cancel_order(order_id, student_id, reason)
    return updated_order
