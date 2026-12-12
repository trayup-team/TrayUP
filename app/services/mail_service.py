# Business logic service for mail service.
"""Outgoing email for registration OTPs and password recovery.

Supports free Gmail SMTP (via SMTP_EMAIL + SMTP_APP_PASSWORD) as well as any standard
SMTP provider (via MAIL_HOST / SMTP_HOST). Codes and email addresses are never logged
in production, and SMTP failures raise MailError without exposing secrets.
"""

import smtplib
import ssl
import requests
from email.message import EmailMessage

from flask import current_app

_GMAIL_DOMAINS = ("@gmail.com", "@googlemail.com")


class MailError(Exception):
    """Raised when outgoing email is unconfigured or delivery fails."""


def _resolve_smtp_settings():
    config = current_app.config
    smtp_email = (config.get("SMTP_EMAIL") or "").strip()
    smtp_app_password = (config.get("SMTP_APP_PASSWORD") or "").strip()
    username = (config.get("MAIL_USERNAME") or smtp_email).strip()
    password = (config.get("MAIL_PASSWORD") or smtp_app_password).strip()
    mail_from = (config.get("MAIL_FROM") or smtp_email or username).strip()
    host = (config.get("MAIL_HOST") or config.get("SMTP_HOST") or "").strip()

    # Only default to Gmail SMTP when the configured sender is actually a Gmail address.
    if not host and smtp_email and smtp_email.lower().endswith(_GMAIL_DOMAINS):
        host = "smtp.gmail.com"

    port = int(config.get("MAIL_PORT") or config.get("SMTP_PORT") or 587)
    use_tls = bool(config.get("MAIL_USE_TLS", config.get("SMTP_USE_TLS", True)))
    return {
        "host": host,
        "port": port,
        "username": username,
        "password": password,
        "mail_from": mail_from,
        "use_tls": use_tls,
    }


def _brevo_configured():
    config = current_app.config
    api_key = (config.get("BREVO_API_KEY") or "").strip()
    sender = (config.get("MAIL_FROM") or config.get("SMTP_EMAIL") or config.get("MAIL_USERNAME") or "").strip()
    return bool(api_key and sender)


def mail_configured():
    config = current_app.config
    backend = (config.get("MAIL_BACKEND") or "smtp").strip().lower()
    if backend in ("console", "memory"):
        return True
    if backend == "brevo" or _brevo_configured():
        return _brevo_configured()
    if backend == "smtp":
        settings = _resolve_smtp_settings()
        return bool(settings["host"] and settings["mail_from"])
    return False


def send_mail(to_address, subject, body, html_body=None):
    config = current_app.config
    backend = (config.get("MAIL_BACKEND") or "smtp").strip().lower()

    if backend == "memory" or current_app.testing:
        current_app.extensions.setdefault("mail_outbox", []).append(
            {"to": to_address, "subject": subject, "body": body}
        )
        return

    if backend == "console":
        current_app.logger.warning("DEVELOPMENT ONLY - email not sent. Subject: %s", subject)
        return

    if backend == "brevo" or (backend == "smtp" and _brevo_configured()):
        api_key = (config.get("BREVO_API_KEY") or "").strip()
        sender = (config.get("MAIL_FROM") or config.get("SMTP_EMAIL") or config.get("MAIL_USERNAME") or "").strip()
        payload = {
            "sender": {"name": "TrayUP", "email": sender},
            "to": [{"email": to_address}],
            "subject": subject,
            "textContent": body,
        }
        if html_body:
            payload["htmlContent"] = html_body
        try:
            resp = requests.post(
                "https://api.brevo.com/v3/smtp/email",
                headers={"api-key": api_key, "content-type": "application/json", "accept": "application/json"},
                json=payload,
                timeout=15,
            )
        except requests.RequestException as exc:
            current_app.logger.error("Brevo HTTPS email delivery failed: %s", type(exc).__name__)
            raise MailError("We could not send the verification email right now. Please try again shortly.") from exc
        if resp.status_code >= 400:
            current_app.logger.error("Brevo HTTPS email rejected with HTTP %s", resp.status_code)
            raise MailError("We could not send the verification email right now. Please try again shortly.")
        return

    if backend != "smtp" or not mail_configured():
        raise MailError(
            "Email delivery is not configured on the server. "
            "Set SMTP_EMAIL and SMTP_APP_PASSWORD (or MAIL_HOST and MAIL_FROM)."
        )

    settings = _resolve_smtp_settings()
    message = EmailMessage()
    message["From"] = settings["mail_from"]
    message["To"] = to_address
    message["Subject"] = subject
    message.set_content(body)
    if html_body:
        message.add_alternative(html_body, subtype="html")

    context = ssl.create_default_context()
    try:
        if settings["port"] == 465:
            with smtplib.SMTP_SSL(settings["host"], settings["port"], timeout=12, context=context) as smtp:
                if settings["username"]:
                    smtp.login(settings["username"], settings["password"])
                smtp.send_message(message)
        else:
            with smtplib.SMTP(settings["host"], settings["port"], timeout=12) as smtp:
                if settings["use_tls"]:
                    smtp.starttls(context=context)
                if settings["username"]:
                    smtp.login(settings["username"], settings["password"])
                smtp.send_message(message)
    except smtplib.SMTPAuthenticationError as exc:
        raise MailError("SMTP authentication failed. Check SMTP_EMAIL and SMTP_APP_PASSWORD.") from exc
    except (smtplib.SMTPException, OSError) as exc:
        raise MailError("Unable to send verification email right now. Please try again.") from exc
