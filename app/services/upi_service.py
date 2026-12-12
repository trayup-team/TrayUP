# Business logic service for upi service.
import base64
import hashlib
import hmac
import json
import urllib.parse
from typing import Any, Dict, Optional, Tuple

from app.services.errors import OrderError


def _trusted_return_origins() -> set[str]:
    try:
        from flask import current_app, has_app_context, has_request_context, request
    except Exception:
        return set()
    if not has_app_context():
        return set()
    origins: set[str] = set()
    for key in ("PUBLIC_BASE_URL", "GAME_FRONTEND_ORIGIN"):
        raw = (current_app.config.get(key) or "").strip()
        if raw:
            p = urllib.parse.urlsplit(raw)
            if p.scheme in ("http", "https") and p.netloc:
                origins.add(f"{p.scheme.lower()}://{p.netloc.lower()}")
    if has_request_context() and not current_app.testing:
        p = urllib.parse.urlsplit(request.host_url)
        if p.scheme in ("http", "https") and p.netloc:
            origins.add(f"{p.scheme.lower()}://{p.netloc.lower()}")
    return origins


def _sanitize_return_url(return_url: Optional[str]) -> str:
    if not isinstance(return_url, str):
        return ""
    cleaned = return_url.strip()
    if not cleaned or len(cleaned) > 1024 or any(ch in cleaned for ch in ("\r", "\n", "\x00")):
        return ""
    parsed = urllib.parse.urlsplit(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc or parsed.username or parsed.password:
        return ""
    trusted = _trusted_return_origins()
    if trusted:
        origin = f"{parsed.scheme.lower()}://{parsed.netloc.lower()}"
        if origin not in trusted:
            return ""
    return cleaned


def _android_upi_intent(
    query_string: str,
    package: Optional[str],
    fallback_url: str,
    scheme: str = "upi",
    host_path: str = "pay",
) -> str:
    parts = [
        f"scheme={scheme}",
        "action=android.intent.action.VIEW",
        "category=android.intent.category.BROWSABLE",
    ]
    if package:
        parts.append(f"package={package}")
    if fallback_url:
        encoded_fallback = urllib.parse.quote(fallback_url, safe="")
        parts.append(f"S.browser_fallback_url={encoded_fallback}")
    return f"intent://{host_path}?{query_string}#Intent;{';'.join(parts)};end"


def build_upi_intent_uri(
    vpa: str,
    merchant_name: str,
    amount_paise: int,
    order_number: str,
    note: Optional[str] = None,
    return_url: Optional[str] = None,
) -> Dict[str, Any]:
    """Build standard NPCI UPI payment intent URI, app-specific URIs, and Android intents.

    Format:
        upi://pay?pa={vpa}&pn={name}&am={amount}&cu=INR&tr={order_number}&tn={note}[&url={return_url}]
    """
    if not vpa or "@" not in vpa:
        raise OrderError("INVALID_VPA", "A valid UPI VPA is required to generate payment links.", 400)
    if isinstance(amount_paise, bool) or not isinstance(amount_paise, int) or amount_paise <= 0:
        raise OrderError("INVALID_AMOUNT", "Amount must be a positive integer in paise.", 400)

    amount_inr = f"{amount_paise / 100:.2f}"
    clean_note = note or f"Order {order_number}"
    safe_return_url = _sanitize_return_url(return_url)

    params = {
        "pa": vpa.strip(),
        "pn": merchant_name.strip() or "Canteen",
        "am": amount_inr,
        "mam": amount_inr,
        "cu": "INR",
        "tr": str(order_number).strip(),
        "tn": clean_note,
    }
    if safe_return_url:
        params["url"] = safe_return_url

    query_string = urllib.parse.urlencode(params, quote_via=urllib.parse.quote)

    standard_uri = f"upi://pay?{query_string}"
    phonepe_uri = f"phonepe://pay?{query_string}"
    gpay_uri = f"gpay://upi/pay?{query_string}"
    tez_uri = f"tez://upi/pay?{query_string}"
    paytm_uri = f"paytmmp://pay?{query_string}"
    bhim_uri = f"bhim://pay?{query_string}"

    android_intents = {
        "gpay": _android_upi_intent(
            query_string,
            "com.google.android.apps.nbu.paisa.user",
            safe_return_url,
            scheme="tez",
            host_path="upi/pay",
        ),
        "phonepe": _android_upi_intent(
            query_string,
            "com.phonepe.app",
            safe_return_url,
            scheme="phonepe",
            host_path="pay",
        ),
        "paytm": _android_upi_intent(
            query_string,
            "net.one97.paytm",
            safe_return_url,
            scheme="paytmmp",
            host_path="pay",
        ),
        "bhim": _android_upi_intent(
            query_string,
            "in.org.npci.upiapp",
            safe_return_url,
            scheme="bhim",
            host_path="pay",
        ),
        "upi": _android_upi_intent(query_string, None, safe_return_url, scheme="upi", host_path="pay"),
    }

    return {
        "upi_uri": standard_uri,
        "phonepe_uri": phonepe_uri,
        "gpay_uri": gpay_uri,
        "tez_uri": tez_uri,
        "paytm_uri": paytm_uri,
        "bhim_uri": bhim_uri,
        "android_intents": android_intents,
        "return_url": safe_return_url or None,
        "amount_paise": amount_paise,
        "amount_inr": amount_inr,
        "order_number": order_number,
    }


def render_upi_qr_svg(upi_uri: str) -> str:
    """Render a pure SVG string for the given UPI URI using qrcode."""
    if not upi_uri or not upi_uri.startswith(("upi://", "phonepe://", "gpay://", "paytmmp://", "bhim://", "https://")):
        raise OrderError("INVALID_URI", "Cannot generate QR for invalid URI.", 400)

    # Imported here, like presence_service.py, so importing the app never requires the package.
    import qrcode
    import qrcode.image.svg

    img = qrcode.make(
        upi_uri,
        image_factory=qrcode.image.svg.SvgPathImage,
        box_size=10,
        border=2,
    )
    svg_raw = img.to_string()
    return svg_raw.decode("utf-8") if isinstance(svg_raw, (bytes, bytearray)) else str(svg_raw)


def render_token_qr_svg(payload: str) -> str:
    """Render an SVG QR code for a receipt or collection verification token."""
    if not payload or not isinstance(payload, str):
        raise OrderError("INVALID_TOKEN", "Cannot generate QR for empty token.", 400)

    import qrcode
    import qrcode.image.svg

    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=8,
        border=2,
    )
    qr.add_data(payload)
    qr.make(fit=True)
    img = qr.make_image(image_factory=qrcode.image.svg.SvgPathImage)
    svg_raw = img.to_string()
    return svg_raw.decode("utf-8") if isinstance(svg_raw, (bytes, bytearray)) else str(svg_raw)


def verify_phonepe_signature(
    response_base64: str,
    x_verify_header: str,
    salt_key: str,
    salt_index: str = "1",
) -> bool:
    """Verify PhonePe X-VERIFY header using SHA256(Base64_Response + SaltKey) + '###' + SaltIndex.

    Timing-attack resistant using hmac.compare_digest.
    """
    if not response_base64 or not x_verify_header or not salt_key:
        return False

    try:
        parts = x_verify_header.strip().split("###")
        if len(parts) != 2:
            return False
        received_hash, received_index = parts[0], parts[1]

        if str(received_index) != str(salt_index):
            return False

        to_hash = (response_base64.strip() + salt_key.strip()).encode("utf-8")
        expected_hash = hashlib.sha256(to_hash).hexdigest()

        return hmac.compare_digest(received_hash.lower(), expected_hash.lower())
    except Exception:
        return False


def decode_phonepe_callback(
    raw_body_bytes: bytes,
    x_verify_header: str,
    salt_key: str,
    salt_index: str = "1",
) -> Tuple[Dict[str, Any], str]:
    """Validate and decode a PhonePe server-to-server callback.

    Returns (payload_dict, raw_response_base64).
    Raises OrderError on verification failure or invalid payload.
    """
    if not raw_body_bytes:
        raise OrderError("EMPTY_PAYLOAD", "Empty webhook payload received.", 400)

    try:
        data = json.loads(raw_body_bytes.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise OrderError("INVALID_JSON", "Callback body is not valid JSON.", 400) from exc

    if not isinstance(data, dict):
        raise OrderError("INVALID_JSON", "Callback body must be a JSON object.", 400)

    response_b64 = data.get("response")
    if not response_b64 or not isinstance(response_b64, str):
        raise OrderError("MISSING_RESPONSE", "PhonePe callback missing base64 response string.", 400)

    if not verify_phonepe_signature(response_b64, x_verify_header, salt_key, salt_index):
        raise OrderError("INVALID_SIGNATURE", "PhonePe X-VERIFY signature verification failed.", 400)

    try:
        decoded_bytes = base64.b64decode(response_b64)
        callback_dict = json.loads(decoded_bytes.decode("utf-8"))
    except Exception as exc:
        raise OrderError("INVALID_DECODED_DATA", "Could not decode PhonePe base64 payload.", 400) from exc

    return callback_dict, response_b64
