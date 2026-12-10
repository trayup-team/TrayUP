"""Outgoing email for registration OTPs and password recovery.

Supports free Gmail SMTP (via SMTP_EMAIL + SMTP_APP_PASSWORD) as well as any standard
SMTP provider (via MAIL_HOST / SMTP_HOST). Codes and email addresses are never logged
in production, and SMTP failures raise MailError without exposing secrets.
"""

import smtplib
import ssl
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


def mail_configured():
    config = current_app.config
    backend = (config.get("MAIL_BACKEND") or "smtp").strip().lower()
    if backend == "smtp":
        settings = _resolve_smtp_settings()
        return bool(settings["host"] and settings["mail_from"])
    return backend in ("console", "memory")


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
