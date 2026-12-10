import hashlib
import json
import secrets
import re
from urllib.parse import urlsplit

from flask import current_app
import requests
from sqlalchemy.exc import IntegrityError

from app.extensions import db
from app.models.canteen import CanteenSettings
from app.models.order import Order, OrderStatus, PaymentStatus
from app.models.order_status_history import OrderStatusHistory
from app.models.payment import Payment, PaymentRecordStatus
from app.models.webhook_event import WebhookEvent, WebhookStatus
from app.services.canteen_service import VALID_CANTEEN_IDS
from app.services.errors import OrderError
from app.services.firebase_service import sync_order_to_firebase
from app.services.inventory_service import commit_reservations, release_reservations
from app.services.order_service import expire_order, payment_window_closed
from app.services.pickup_service import release_pickup_places
from app.services.time_utils import utcnow
from app.services.upi_service import build_upi_intent_uri, decode_phonepe_callback
<<<<<<< HEAD
=======
from app.services.user_block_service import record_payment_rejection
>>>>>>> 2113144 (Upgraded code)

_UTR_PATTERN = re.compile(r"^\d{12}$")
_UTR_CLEANER = re.compile(r"[\s-]+")
_SEEDED_PLACEHOLDER_VPAS = frozenset({"canteen@ybl"})
_DEFAULT_FALLBACK_VPA = "9036042601@fam"
_ALLOWED_UPI_APPS = frozenset({"upi", "gpay", "phonepe", "paytm", "bhim"})


def _resolve_upi_vpa(row, canteen_id="canteen_1"):
    cid = (canteen_id or "canteen_1").strip()
    if cid == "canteen_2":
        db_vpa_2 = (row.second_upi_vpa or "").strip() if row else ""
        env_vpa_2 = (current_app.config.get("CANTEEN_2_UPI_VPA") or "").strip()
        if db_vpa_2 and db_vpa_2 not in _SEEDED_PLACEHOLDER_VPAS:
            return db_vpa_2
        if env_vpa_2 and (current_app.testing or env_vpa_2 not in _SEEDED_PLACEHOLDER_VPAS):
            return env_vpa_2

    db_vpa = (row.upi_vpa or "").strip() if row else ""
    env_vpa = (current_app.config.get("UPI_VPA") or "").strip()
    # If the database still holds the seeded placeholder VPA ("canteen@ybl"), prefer the
    # operator's UPI_VPA environment variable, then fall back to the default canteen VPA
    # so students never hit PAYMENTS_NOT_CONFIGURED after placing an order.
    if db_vpa and db_vpa not in _SEEDED_PLACEHOLDER_VPAS:
        return db_vpa
    if env_vpa and (current_app.testing or env_vpa not in _SEEDED_PLACEHOLDER_VPAS):
        return env_vpa
    if current_app.testing and db_vpa:
        return db_vpa
    default_vpa = (current_app.config.get("DEFAULT_UPI_VPA") or _DEFAULT_FALLBACK_VPA).strip()
    return default_vpa


def _settings(canteen_id="canteen_1"):
    cid = (canteen_id or "canteen_1").strip()
    try:
        row = db.session.get(CanteenSettings, 1)
    except Exception:
        db.session.rollback()
        row = None
    raw_provider = (row.payment_provider or "").strip() if row else ""
    provider = raw_provider if raw_provider and raw_provider != "sandbox" else "upi"

    if cid == "canteen_2":
        merchant_name = (
            row.second_merchant_display_name
            if row and row.second_merchant_display_name
            else "TrayUP Canteen 2"
        )
    else:
        merchant_name = (
            row.merchant_display_name
            if row and row.merchant_display_name
            else "TrayUP Canteen"
        )

    return {
        "canteen_id": cid,
        "payment_provider": provider,
        "merchant_display_name": merchant_name,
        "upi_vpa": _resolve_upi_vpa(row, cid),
        "cash_enabled": row.cash_enabled if row else False,
        "cash_max_order_paise": row.cash_max_order_paise if row else 15000,
    }


def available_payment_methods(canteen_id="canteen_1"):
    settings = _settings(canteen_id)
    return {
        **settings,
        "upi": True,
        "sandbox": current_app.testing or current_app.config.get("PAYMENT_SANDBOX_ENABLED", False),
    }


def payment_methods(order_id, student_id):
    order = Order.query.filter_by(id=order_id, student_id=student_id).first()
    if order is None:
        raise OrderError("ORDER_NOT_FOUND", "Order not found.", 404)
    settings = _settings(getattr(order, "canteen_id", "canteen_1"))
    return {
        **settings,
        "upi": True,
        "sandbox": current_app.testing,
    }


def start_upi_payment(order_id, student_id, return_url=None):
    order = Order.query.filter_by(id=order_id, student_id=student_id).with_for_update().first()
    if order is None:
        raise OrderError("ORDER_NOT_FOUND", "Order not found.", 404)
    if (
        order.order_status == OrderStatus.PENDING_PAYMENT
        and order.payment_status == PaymentStatus.PENDING
        and payment_window_closed(order)
    ):
        expire_order(order)
        db.session.commit()
        raise OrderError("ORDER_EXPIRED", "This order's payment window has expired. Place a new order.", 409)
    if order.order_status != OrderStatus.PENDING_PAYMENT or order.payment_status not in (
        PaymentStatus.PENDING,
        PaymentStatus.AWAITING_CONFIRMATION,
    ):
        raise OrderError("ORDER_NOT_PAYABLE", "This order is not waiting for payment.", 409)

    if int(order.total_paise or 0) <= 0:
        raise OrderError("INVALID_AMOUNT", "Order total must be greater than zero for UPI payment.", 400)

    settings = _settings(getattr(order, "canteen_id", "canteen_1"))
    vpa = settings["upi_vpa"]
    if not vpa:
        raise OrderError(
            "PAYMENTS_NOT_CONFIGURED",
            "UPI payments are not configured. Set the canteen UPI VPA in Admin Settings or UPI_VPA.",
            503,
        )
    payment = Payment.query.filter_by(order_id=order.id, status=PaymentRecordStatus.CREATED).first()
    if payment is None:
        payment = Payment(
            order_id=order.id,
            payment_provider="upi",
            provider_order_id="upi_" + secrets.token_urlsafe(24),
            amount_paise=order.total_paise,
            currency="INR",
            status=PaymentRecordStatus.CREATED,
        )
        try:
            db.session.add(payment)
            db.session.commit()
        except IntegrityError:
            db.session.rollback()
            payment = Payment.query.filter_by(order_id=order.id).order_by(Payment.created_at.desc()).first()
            if payment is None:
                raise OrderError("PAYMENT_INIT_FAILED", "Could not initialize UPI payment. Please try again.", 500)

    links = build_upi_intent_uri(
        vpa=vpa,
        merchant_name=settings["merchant_display_name"],
        amount_paise=order.total_paise,
        order_number=order.order_number,
        return_url=return_url,
    )
    return {
        **links,
        "order_id": order.id,
        "payment_id": payment.id,
        "payment_status": order.payment_status,
        "order_status": order.order_status,
        "canteen_id": settings["canteen_id"],
        "merchant_display_name": settings["merchant_display_name"],
        "upi_vpa": vpa,
        "payment_provider": settings["payment_provider"],
        "qr_svg_url": f"/api/payments/{order.id}/upi-qr.svg",
    }


def upi_qr_for_order(order_id, student_id):
    from app.services.upi_service import render_upi_qr_svg

    data = start_upi_payment(order_id, student_id)
    return render_upi_qr_svg(data["upi_uri"])


def _normalize_payment_app(raw_app):
    if not isinstance(raw_app, str):
        return "upi"
    cleaned = raw_app.strip().lower()
    return cleaned if cleaned in _ALLOWED_UPI_APPS else "upi"


def submit_upi_claim(order_id, student_id, raw_utr=None, payment_app=None):
    # Student-supplied UTR numbers are intentionally not accepted or stored because they can be
    # fabricated. Payment is marked PAID only after kitchen/admin verification or a signed webhook.
    _ = raw_utr
    order = Order.query.filter_by(id=order_id, student_id=student_id).with_for_update().first()
    if order is None:
        raise OrderError("ORDER_NOT_FOUND", "Order not found.", 404)

    # Idempotent handling: if the order is already paid or awaiting confirmation, return cleanly.
    if order.payment_status in (PaymentStatus.PAID, PaymentStatus.AWAITING_CONFIRMATION):
        return order

    if order.order_status == OrderStatus.PENDING_PAYMENT and payment_window_closed(order):
        expire_order(order)
        db.session.commit()
        raise OrderError("ORDER_EXPIRED", "This order's payment window has expired. Place a new order.", 409)
    if order.order_status != OrderStatus.PENDING_PAYMENT or order.payment_status != PaymentStatus.PENDING:
        raise OrderError("ORDER_NOT_PAYABLE", "This order is not waiting for payment.", 409)

    payment = Payment.query.filter_by(order_id=order.id).order_by(Payment.created_at.desc()).first()
    if payment is None:
        payment = Payment(
            order_id=order.id,
            payment_provider="upi",
            provider_order_id="upi_" + secrets.token_urlsafe(24),
            amount_paise=order.total_paise,
            currency="INR",
            status=PaymentRecordStatus.CREATED,
        )
        db.session.add(payment)

    order.payment_method = _normalize_payment_app(payment_app)
    order.payment_status = PaymentStatus.AWAITING_CONFIRMATION
    try:
        db.session.commit()
    except Exception:
        db.session.rollback()
        raise
    return order


def confirm_upi_payment(order_id, staff_id, notes=""):
    order = Order.query.filter_by(id=order_id).with_for_update().first()
    if order is None:
        raise OrderError("ORDER_NOT_FOUND", "Order not found.", 404)
    # Idempotent: if already paid (e.g. double-click or webhook already confirmed), succeed cleanly.
    if order.payment_status == PaymentStatus.PAID and order.order_status != OrderStatus.CANCELLED:
        return order
    if order.order_status != OrderStatus.PENDING_PAYMENT or order.payment_status not in (
        PaymentStatus.AWAITING_CONFIRMATION,
        PaymentStatus.PENDING,
    ):
        raise OrderError("PAYMENT_NOT_AWAITING_CONFIRMATION", "No UPI payment is awaiting confirmation.", 409)
    now = utcnow()
    commit_reservations(order.id)
    previous = order.order_status
    order.payment_status = PaymentStatus.PAID
    order.order_status = OrderStatus.RECEIVED
    if not order.payment_method:
        order.payment_method = "upi"
    payment = Payment.query.filter_by(order_id=order.id).order_by(Payment.created_at.desc()).first()
    if payment is None:
        payment = Payment(
            order_id=order.id,
            payment_provider="upi",
            provider_order_id="upi_" + secrets.token_urlsafe(24),
            amount_paise=order.total_paise,
            currency="INR",
            status=PaymentRecordStatus.PAID,
            verified_at=now,
        )
        db.session.add(payment)
    else:
        payment.status = PaymentRecordStatus.PAID
        payment.verified_at = now
    db.session.add(OrderStatusHistory(
        order_id=order.id,
        previous_status=previous,
        new_status=OrderStatus.RECEIVED,
        changed_by=staff_id,
        changed_at=now,
        notes=notes or "UPI payment confirmed by staff",
    ))
    db.session.commit()
    sync_order_to_firebase(order)
    return order


def reject_upi_payment(order_id, staff_id, reason):
    order = Order.query.filter_by(id=order_id).with_for_update().first()
    if order is None:
        raise OrderError("ORDER_NOT_FOUND", "Order not found.", 404)
    if order.order_status != OrderStatus.PENDING_PAYMENT or order.payment_status not in (
        PaymentStatus.AWAITING_CONFIRMATION,
        PaymentStatus.PENDING,
    ):
        raise OrderError("PAYMENT_NOT_AWAITING_CONFIRMATION", "No UPI payment is awaiting confirmation.", 409)
    now = utcnow()
    previous = order.order_status
    order.payment_status = PaymentStatus.FAILED
    order.order_status = OrderStatus.CANCELLED
    release_pickup_places(order.id)
    release_reservations(order.id)
    payment = Payment.query.filter_by(order_id=order.id).order_by(Payment.created_at.desc()).first()
    if payment is not None:
        payment.status = PaymentRecordStatus.FAILED
    db.session.add(OrderStatusHistory(
        order_id=order.id,
        previous_status=previous,
        new_status=OrderStatus.CANCELLED,
        changed_by=staff_id,
        changed_at=now,
        notes=reason or "UPI payment rejected by staff",
    ))
<<<<<<< HEAD
    db.session.commit()
=======
    rejection_meta = record_payment_rejection(
        order.student_id,
        staff_id,
        order_phone=order.customer_phone,
        reason=reason,
        commit=False,
    )
    db.session.commit()
    order._rejection_meta = rejection_meta
>>>>>>> 2113144 (Upgraded code)
    sync_order_to_firebase(order)
    return order


def _phonepe_credentials(canteen_id="canteen_1"):
    """Return isolated PhonePe merchant credentials for the specified canteen.

    Canteen 2 never falls back to Canteen 1's merchant ID or salt key so each
    canteen owner's settlements and webhook verification remain strictly separate.
    """
    cid = (canteen_id or "canteen_1").strip()
    if cid not in VALID_CANTEEN_IDS:
        raise OrderError("INVALID_CANTEEN", "Invalid canteen identifier.", 400)

    config = current_app.config
    default_base_url = (config.get("PHONEPE_BASE_URL") or "https://api.phonepe.com/apis/hermes").rstrip("/")
    if cid == "canteen_2":
        return {
            "canteen_id": cid,
            "merchant_id": (config.get("CANTEEN_2_PHONEPE_MERCHANT_ID") or "").strip(),
            "salt_key": (config.get("CANTEEN_2_PHONEPE_SALT_KEY") or "").strip(),
            "salt_index": (config.get("CANTEEN_2_PHONEPE_SALT_INDEX") or "1").strip(),
            "base_url": ((config.get("CANTEEN_2_PHONEPE_BASE_URL") or "").strip() or default_base_url).rstrip("/"),
        }
    return {
        "canteen_id": cid,
        "merchant_id": (config.get("PHONEPE_MERCHANT_ID") or "").strip(),
        "salt_key": (config.get("PHONEPE_SALT_KEY") or "").strip(),
        "salt_index": (config.get("PHONEPE_SALT_INDEX") or "1").strip(),
        "base_url": default_base_url,
    }


def phonepe_webhook(raw_body, signature, canteen_id="canteen_1"):
    creds = _phonepe_credentials(canteen_id)
    cid = creds["canteen_id"]
    payload, _ = decode_phonepe_callback(
        raw_body,
        signature,
        creds["salt_key"],
        creds["salt_index"],
    )
    data = payload.get("data") if isinstance(payload, dict) else None
    if not isinstance(data, dict):
        raise OrderError("INVALID_DECODED_DATA", "PhonePe callback data is invalid.", 400)
    event_id = data.get("transactionId")
    merchant_transaction_id = data.get("merchantTransactionId")
    if not isinstance(event_id, str) or not event_id or not isinstance(merchant_transaction_id, str):
        raise OrderError("INVALID_DECODED_DATA", "PhonePe transaction details are missing.", 400)

    callback_merchant_id = (data.get("merchantId") or "").strip() if isinstance(data.get("merchantId"), str) else ""
    if creds["merchant_id"] and callback_merchant_id and callback_merchant_id != creds["merchant_id"]:
        raise OrderError("MERCHANT_MISMATCH", "PhonePe merchant ID does not match this canteen.", 409)

    provider_name = "phonepe" if cid == "canteen_1" else f"phonepe:{cid}"
    existing = WebhookEvent.query.filter_by(provider=provider_name, provider_event_id=event_id).first()
    if existing is not None and existing.processing_status == WebhookStatus.PROCESSED:
        return "already_processed"

    order_number = merchant_transaction_id.removeprefix("phonepe_")
    order = Order.query.filter_by(order_number=order_number).with_for_update().first()
    event = WebhookEvent(
        provider=provider_name,
        provider_event_id=event_id,
        event_type=str(payload.get("code", "unknown")),
        payload_hash=hashlib.sha256(raw_body).hexdigest(),
        processing_status=WebhookStatus.RECEIVED,
    )
    db.session.add(event)
    if order is None:
        event.processing_status = WebhookStatus.IGNORED
        db.session.commit()
        return "ignored"

    order_canteen_id = (getattr(order, "canteen_id", "canteen_1") or "canteen_1").strip()
    if order_canteen_id != cid:
        raise OrderError(
            "CANTEEN_MISMATCH",
            "Order does not belong to this canteen's PhonePe merchant account.",
            409,
        )

    if data.get("amount") != order.total_paise:
        raise OrderError("PAYMENT_MISMATCH", "PhonePe amount does not match the order.", 409)
    if payload.get("success") is not True:
        event.processing_status = WebhookStatus.IGNORED
        db.session.commit()
        return "payment_failed"

    now = utcnow()
    if order.payment_status == PaymentStatus.PAID:
        event.processing_status = WebhookStatus.PROCESSED
        event.processed_at = now
        db.session.commit()
        return "already_processed"

    if order.order_status != OrderStatus.PENDING_PAYMENT:
        event.processing_status = WebhookStatus.IGNORED
        db.session.commit()
        return "ignored"

    utr = (data.get("paymentInstrument") or {}).get("utr")
    if isinstance(utr, str) and _UTR_PATTERN.fullmatch(utr):
        order.utr_number = utr
    previous = order.order_status
    order.payment_method = "phonepe"
    order.payment_status = PaymentStatus.PAID
    order.order_status = OrderStatus.RECEIVED
    commit_reservations(order.id)
    payment = Payment.query.filter_by(order_id=order.id).order_by(Payment.created_at.desc()).first()
    if payment is not None:
        payment.status = PaymentRecordStatus.PAID
        payment.verified_at = now
        if isinstance(utr, str) and _UTR_PATTERN.fullmatch(utr):
            payment.utr_number = utr
    db.session.add(OrderStatusHistory(
        order_id=order.id,
        previous_status=previous,
        new_status=OrderStatus.RECEIVED,
        changed_by=None,
        changed_at=now,
        notes=f"PhonePe payment confirmed ({cid})",
    ))
    event.processing_status = WebhookStatus.PROCESSED
    event.processed_at = now
    db.session.commit()
    sync_order_to_firebase(order)
    return "payment_confirmed"


def check_phonepe_order_status(order):
    """Fallback check against PhonePe Order Status API when webhook is delayed or missed."""
    if (
        order.payment_status == PaymentStatus.PAID
        or order.order_status != OrderStatus.PENDING_PAYMENT
        or order.payment_status not in (PaymentStatus.PENDING, PaymentStatus.AWAITING_CONFIRMATION)
    ):
        return order

    cid = (getattr(order, "canteen_id", "canteen_1") or "canteen_1").strip()
    try:
        creds = _phonepe_credentials(cid)
    except OrderError:
        return order

    merchant_id = creds["merchant_id"]
    salt_key = creds["salt_key"]
    salt_index = creds["salt_index"]
    base_url = creds["base_url"]

    if not merchant_id or not salt_key:
        return order

    try:
        parsed_base_url = urlsplit(base_url)
        if (
            parsed_base_url.scheme != "https"
            or not parsed_base_url.hostname
            or parsed_base_url.username
            or parsed_base_url.password
        ):
            return order
    except ValueError:
        return order

    merchant_txn_id = f"phonepe_{order.order_number}"
    path = f"/pg/v1/status/{merchant_id}/{merchant_txn_id}"
    checksum = hashlib.sha256(f"{path}{salt_key}".encode("utf-8")).hexdigest()
    x_verify = f"{checksum}###{salt_index}"

    try:
        response = requests.get(
            f"{base_url}{path}",
            headers={
                "Content-Type": "application/json",
                "X-VERIFY": x_verify,
                "X-MERCHANT-ID": merchant_id,
            },
            timeout=2,
            allow_redirects=False,
        )
        if response.status_code != 200:
            return order
        payload = response.json()
    except (requests.RequestException, ValueError):
        return order

    if not isinstance(payload, dict) or payload.get("success") is not True:
        return order
    if payload.get("code") != "PAYMENT_SUCCESS":
        return order

    data = payload.get("data") or {}
    if data.get("amount") != order.total_paise:
        return order

    locked_order = Order.query.filter_by(id=order.id).with_for_update().first()
    if (
        locked_order is None
        or locked_order.payment_status == PaymentStatus.PAID
        or locked_order.order_status != OrderStatus.PENDING_PAYMENT
    ):
        return locked_order or order

    now = utcnow()
    utr = (data.get("paymentInstrument") or {}).get("utr")
    if isinstance(utr, str) and _UTR_PATTERN.fullmatch(utr):
        locked_order.utr_number = utr

    previous = locked_order.order_status
    locked_order.payment_method = "phonepe"
    locked_order.payment_status = PaymentStatus.PAID
    locked_order.order_status = OrderStatus.RECEIVED
    commit_reservations(locked_order.id)
    payment = Payment.query.filter_by(order_id=locked_order.id).order_by(Payment.created_at.desc()).first()
    if payment is not None:
        payment.status = PaymentRecordStatus.PAID
        payment.verified_at = now
        if isinstance(utr, str) and _UTR_PATTERN.fullmatch(utr):
            payment.utr_number = utr
    db.session.add(OrderStatusHistory(
        order_id=locked_order.id,
        previous_status=previous,
        new_status=OrderStatus.RECEIVED,
        changed_by=None,
        changed_at=now,
        notes="PhonePe payment confirmed via status API fallback",
    ))
    db.session.commit()
    sync_order_to_firebase(locked_order)
    return locked_order
