# TrayUP backend core module: config.
import os
import re
from datetime import timedelta
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from dotenv import load_dotenv
from sqlalchemy.pool import NullPool

BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
load_dotenv(os.path.join(BASE_DIR, ".env"))

# Local development only. Production refuses this fallback.
DEV_SECRET_KEY = "dev-only-change-me"  # nosec B105
SUPABASE_TRANSACTION_POOLER_PORT = 6543
STRONG_SSL_MODES = frozenset({"require", "verify-ca", "verify-full"})


def _strip_env_quotes(raw_value):
    """Strip accidental surrounding single or double quotes from pasted environment values."""
    val = str(raw_value or "").strip()
    if len(val) >= 2 and val[0] == val[-1] and val[0] in {'"', "'"}:
        val = val[1:-1].strip()
    return val


_FIREBASE_CONSOLE_RE = re.compile(
    r"^https?://console\.firebase\.google\.com/(?:u/\d+/)?project/[^/]+/database/([^/?#]+)",
    re.IGNORECASE,
)


def normalize_firebase_database_url(raw_url):
    """Normalize a Firebase RTDB URL, converting pasted Firebase Console URLs into RTDB endpoints."""
    url = _strip_env_quotes(raw_url)
    if not url:
        return ""
    match = _FIREBASE_CONSOLE_RE.match(url)
    if match:
        instance = match.group(1).strip()
        return f"https://{instance}.firebaseio.com"
    parts = urlsplit(url)
    if parts.scheme in ("http", "https") and parts.netloc.endswith((".firebaseio.com", ".firebasedatabase.app")):
        return f"https://{parts.netloc}"
    return url.rstrip("/")


def normalize_database_url(raw_url, is_production=False):
    """Normalize DATABASE_URL for SQLAlchemy + psycopg and enforce SSL in production / Supabase."""
    url = _strip_env_quotes(raw_url) or "sqlite:///canteen.db"
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]

    if not url.startswith("sqlite:"):
        parts = urlsplit(url)
        needs_ssl = is_production or (".supabase." in (parts.hostname or "").lower())
        if needs_ssl:
            query_items = parse_qsl(parts.query, keep_blank_values=True)
            query_map = dict(query_items)
            if query_map.get("sslmode", "").lower() not in STRONG_SSL_MODES:
                filtered = [(k, v) for k, v in query_items if k != "sslmode"]
                filtered.append(("sslmode", "require"))
                url = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(filtered), parts.fragment))
    return url


def build_engine_options(database_url, is_production=False):
    """Build SQLALCHEMY_ENGINE_OPTIONS tuned for Supabase Supavisor (6543 vs 5432)."""
    url = _strip_env_quotes(database_url)
    if not url or url.startswith("sqlite:"):
        return {}

    parts = urlsplit(url)
    query_map = dict(parse_qsl(parts.query, keep_blank_values=True))
    connect_args = {}
    needs_ssl = is_production or (".supabase." in (parts.hostname or "").lower())

    if needs_ssl and query_map.get("sslmode", "").lower() not in STRONG_SSL_MODES:
        connect_args["sslmode"] = "require"
    elif query_map.get("sslmode", "").lower() in STRONG_SSL_MODES:
        connect_args["sslmode"] = query_map["sslmode"].lower()

    if parts.port == SUPABASE_TRANSACTION_POOLER_PORT:
        # Supavisor transaction pooler manages server connections externally; disable client pooling
        # and psycopg3 server-side prepared statements to avoid DuplicatePreparedStatement errors.
        if "+psycopg2" not in parts.scheme:
            connect_args["prepare_threshold"] = None
        options = {"poolclass": NullPool}
        if connect_args:
            options["connect_args"] = connect_args
        return options

    options = {
        "pool_size": 5,
        "max_overflow": 5,
        "pool_pre_ping": True,
        "pool_recycle": 300,
    }
    if connect_args:
        options["connect_args"] = connect_args
    return options


def _positive_int_env(name, default):
    value = int(os.getenv(name, str(default)))
    if value < 1:
        raise ValueError(f"{name} must be a positive integer.")
    return value


def validate_rate_limit_storage(config, environment):
    """Reject process-local rate-limit counters in production deployments."""
    uri = str(config.get("RATELIMIT_STORAGE_URI", "memory://"))
    raw_allow_memory = config.get("RATELIMIT_ALLOW_MEMORY", False)
    allow_memory = raw_allow_memory is True or str(raw_allow_memory).strip().lower() in {"1", "true", "yes", "on"}
    if str(environment).lower() == "production" and not uri.startswith(("redis://", "rediss://")) and not allow_memory:
        raise RuntimeError("Production requires a shared rate-limit store (Redis or another shared backend).")
    return True


def validate_runtime_settings(settings, environment):
    """Validate runtime settings before startup."""
    environment = str(environment).lower()
    if environment == "production":
        base_url = settings.get("PUBLIC_BASE_URL")
        if not isinstance(base_url, str) or not base_url.startswith("https://"):
            raise RuntimeError("PUBLIC_BASE_URL must use https in production.")
    return True


class Config:
    SECRET_KEY = os.getenv("SECRET_KEY", DEV_SECRET_KEY)

    # Email for password-recovery codes. "smtp" sends real mail; "console" writes the message to
    # the log (development only); "memory" collects messages in tests.
    MAIL_BACKEND = os.getenv("MAIL_BACKEND", "smtp")
    MAIL_HOST = os.getenv("MAIL_HOST", "")
    MAIL_PORT = _positive_int_env("MAIL_PORT", 587)
    MAIL_USERNAME = os.getenv("MAIL_USERNAME", "")
    MAIL_PASSWORD = os.getenv("MAIL_PASSWORD", "")
    MAIL_FROM = os.getenv("MAIL_FROM", "")
    MAIL_USE_TLS = os.getenv("MAIL_USE_TLS", "true").lower() == "true"

    # Free SMTP credentials (e.g. Gmail App Password) for registration OTP & recovery emails.
    SMTP_EMAIL = os.getenv("SMTP_EMAIL", "")
    SMTP_APP_PASSWORD = os.getenv("SMTP_APP_PASSWORD", "")
    SMTP_HOST = os.getenv("SMTP_HOST", "")
    SMTP_PORT = _positive_int_env("SMTP_PORT", 587)
    SMTP_USE_TLS = os.getenv("SMTP_USE_TLS", "true").lower() == "true"
    BREVO_API_KEY = os.getenv("BREVO_API_KEY", "").strip()

    # Free Google OAuth 2.0 / OpenID Connect (Continue with Google).
    GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "")
    GOOGLE_CLIENT_SECRET = os.getenv("GOOGLE_CLIENT_SECRET", "")
    GOOGLE_REDIRECT_URI = os.getenv("GOOGLE_REDIRECT_URI", "")

    _raw_database_url = os.getenv("DATABASE_URL", "sqlite:///canteen.db")
    SQLALCHEMY_DATABASE_URI = normalize_database_url(_raw_database_url, is_production=False)
    SQLALCHEMY_ENGINE_OPTIONS = build_engine_options(SQLALCHEMY_DATABASE_URI, is_production=False)
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    PUBLIC_CACHE_TTL_SECONDS = _positive_int_env("PUBLIC_CACHE_TTL_SECONDS", 45)

    # Bound request bodies (including webhook payloads) to reduce memory exhaustion risk.
    MAX_CONTENT_LENGTH = 1_048_576

    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = "Lax"
    SESSION_COOKIE_SECURE = False
    # Frontend is hosted on Vercel and proxies /api/* to Render; Referer host differs from Render Host.
    # Cryptographic X-CSRFToken validation against the signed session cookie remains enforced.
    WTF_CSRF_SSL_STRICT = False
    # Longest a browser keeps the session cookie. The server enforces the real limits per
    # session (see the SESSION_* lifetimes below), so this is only an upper bound.
    PERMANENT_SESSION_LIFETIME = timedelta(days=7)

    # Server-side session lifetimes. Privileged roles get short idle and absolute limits.
    SESSION_IDLE_MINUTES_PRIVILEGED = _positive_int_env("SESSION_IDLE_MINUTES_PRIVILEGED", 30)
    SESSION_ABSOLUTE_HOURS_PRIVILEGED = _positive_int_env("SESSION_ABSOLUTE_HOURS_PRIVILEGED", 8)
    SESSION_IDLE_MINUTES_STUDENT = _positive_int_env("SESSION_IDLE_MINUTES_STUDENT", 10080)
    STUDENT_DATA_RETENTION_DAYS = _positive_int_env("STUDENT_DATA_RETENTION_DAYS", 7)
    SESSION_ABSOLUTE_HOURS_STUDENT = _positive_int_env("SESSION_ABSOLUTE_HOURS_STUDENT", 168)

    # Administrator two-factor authentication: how long a password step stays valid while
    # the code is entered, and how many wrong codes lock the account for a while.
    MFA_PENDING_MINUTES = _positive_int_env("MFA_PENDING_MINUTES", 5)
    MFA_MAX_FAILED_ATTEMPTS = _positive_int_env("MFA_MAX_FAILED_ATTEMPTS", 5)
    MFA_LOCKOUT_MINUTES = _positive_int_env("MFA_LOCKOUT_MINUTES", 15)

    # Content-Security-Policy. Report-only is for rollout checks; production enforces.
    CSP_REPORT_ONLY = os.getenv("CSP_REPORT_ONLY", "false").lower() == "true"
    CSP_UPGRADE_INSECURE = False

    # Hosts that menu item images may be loaded from. Exact hostnames only.
    MENU_IMAGE_ALLOWED_HOSTS = [
        host.strip()
        for host in os.getenv("MENU_IMAGE_ALLOWED_HOSTS", "images.unsplash.com").split(",")
        if host.strip()
    ]

    RATELIMIT_ENABLED = True
    # For production with multiple workers/instances, configure a shared Redis store.
    RATELIMIT_STORAGE_URI = _strip_env_quotes(os.getenv("RATELIMIT_STORAGE_URI", "memory://")) or "memory://"
    # Off by default everywhere. Render sets RENDER=true on every service, so a default keyed to
    # that variable would silently allow process-local rate limits in production.
    RATELIMIT_ALLOW_MEMORY = os.getenv("RATELIMIT_ALLOW_MEMORY", "false").lower() == "true"
    REGISTER_RATE_LIMIT = os.getenv("REGISTER_RATE_LIMIT", "20 per hour; 100 per day")

    # Trust only the configured reverse-proxy count when interpreting forwarded client headers.
    TRUSTED_PROXY_COUNT = max(0, int(os.getenv("TRUSTED_PROXY_COUNT", "0")))

    ORDER_PAYMENT_EXPIRY_MINUTES = int(os.getenv("ORDER_PAYMENT_EXPIRY_MINUTES", "10"))
    # Unpaid orders this far past their payment window mean the expiry sweep has stalled.
    ORDER_EXPIRY_ALERT_MINUTES = int(os.getenv("ORDER_EXPIRY_ALERT_MINUTES", "15"))
    COLLECTION_TOKEN_EXPIRY_MINUTES = int(os.getenv("COLLECTION_TOKEN_EXPIRY_MINUTES", "60"))
    CANTEEN_UTC_OFFSET_MINUTES = int(os.getenv("CANTEEN_UTC_OFFSET_MINUTES", "330"))
    PICKUP_ITEM_LIMIT = _positive_int_env("PICKUP_ITEM_LIMIT", 10)

    PUBLIC_BASE_URL = _strip_env_quotes(os.getenv("PUBLIC_BASE_URL") or os.getenv("RENDER_EXTERNAL_URL", ""))
    # Exact browser origin allowed to submit rewarded game actions. The frontend is hosted
    # separately (Vercel); never infer this from the Render API's PUBLIC_BASE_URL.
    GAME_FRONTEND_ORIGIN = _strip_env_quotes(os.getenv("GAME_FRONTEND_ORIGIN", ""))

    RECOVERY_DELIVERY = os.getenv("RECOVERY_DELIVERY", "smtp")
    RECOVERY_CODE_MINUTES = _positive_int_env("RECOVERY_CODE_MINUTES", 5)
    RECOVERY_RESET_MINUTES = _positive_int_env("RECOVERY_RESET_MINUTES", 10)
    RECOVERY_RESEND_SECONDS = _positive_int_env("RECOVERY_RESEND_SECONDS", 30)
    RECOVERY_MAX_CODES_PER_HOUR = _positive_int_env("RECOVERY_MAX_CODES_PER_HOUR", 5)
    RECOVERY_MAX_ATTEMPTS = _positive_int_env("RECOVERY_MAX_ATTEMPTS", 5)
    ALLOW_CONSOLE_DELIVERY = os.getenv("ALLOW_CONSOLE_DELIVERY", "false").lower() == "true"
    SMTP_HOST = os.getenv("SMTP_HOST", "")
    SMTP_PORT = _positive_int_env("SMTP_PORT", 587)
    SMTP_FROM = os.getenv("SMTP_FROM", "")
    SMTP_USERNAME = os.getenv("SMTP_USERNAME", "")
    SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
    SMTP_USE_TLS = os.getenv("SMTP_USE_TLS", "true").lower() == "true"
    BREVO_API_KEY = os.getenv("BREVO_API_KEY", "").strip()
    PHONEPE_MERCHANT_ID = os.getenv("PHONEPE_MERCHANT_ID", "")
    PHONEPE_SALT_KEY = os.getenv("PHONEPE_SALT_KEY", "")
    PHONEPE_SALT_INDEX = os.getenv("PHONEPE_SALT_INDEX", "1")
    PHONEPE_BASE_URL = os.getenv("PHONEPE_BASE_URL", "https://api.phonepe.com/apis/hermes")
    CANTEEN_2_PHONEPE_MERCHANT_ID = os.getenv("CANTEEN_2_PHONEPE_MERCHANT_ID", "")
    CANTEEN_2_PHONEPE_SALT_KEY = os.getenv("CANTEEN_2_PHONEPE_SALT_KEY", "")
    CANTEEN_2_PHONEPE_SALT_INDEX = os.getenv("CANTEEN_2_PHONEPE_SALT_INDEX", "1")
    CANTEEN_2_PHONEPE_BASE_URL = os.getenv("CANTEEN_2_PHONEPE_BASE_URL", "")
    UPI_VPA = os.getenv("UPI_VPA", "")
    CANTEEN_2_UPI_VPA = os.getenv("CANTEEN_2_UPI_VPA", "")

    # Firebase project endpoint is deployment configuration, not source code.
    FIREBASE_ENABLED = _strip_env_quotes(os.getenv("FIREBASE_ENABLED", "false")).lower() == "true"
    FIREBASE_DATABASE_URL = normalize_firebase_database_url(os.getenv("FIREBASE_DATABASE_URL", ""))
    FIREBASE_SERVICE_ACCOUNT_JSON = _strip_env_quotes(os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON", ""))
    _firebase_service_account_path = _strip_env_quotes(os.getenv("FIREBASE_SERVICE_ACCOUNT_PATH", "serviceAccountKey.json")) or "serviceAccountKey.json"
    if not os.path.isabs(_firebase_service_account_path):
        _firebase_service_account_path = os.path.join(BASE_DIR, _firebase_service_account_path)
    FIREBASE_SERVICE_ACCOUNT_PATH = os.path.abspath(_firebase_service_account_path)


class DevelopmentConfig(Config):
    DEBUG = True
    MAIL_BACKEND = os.getenv("MAIL_BACKEND", "console")


class TestingConfig(Config):
    TESTING = True
    WTF_CSRF_ENABLED = False
    SECRET_KEY = "test-secret-key"  # nosec B105
    SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"
    SQLALCHEMY_ENGINE_OPTIONS = {}
    RATELIMIT_ENABLED = False
    RATELIMIT_STORAGE_URI = "memory://"
    FIREBASE_ENABLED = False
    MAIL_BACKEND = "memory"
    RECOVERY_DELIVERY = "memory"
    PHONEPE_SALT_KEY = "test_phonepe_salt_key_1234567890"
    CANTEEN_2_PHONEPE_MERCHANT_ID = ""
    CANTEEN_2_PHONEPE_SALT_KEY = "test_phonepe_c2_salt_key_9876543210"
    CANTEEN_2_PHONEPE_SALT_INDEX = "1"
    UPI_VPA = "canteen@ybl"
    CANTEEN_2_UPI_VPA = ""


class ProductionConfig(Config):
    DEBUG = False
    SESSION_COOKIE_SECURE = True
    CSP_UPGRADE_INSECURE = True
    SQLALCHEMY_DATABASE_URI = normalize_database_url(Config._raw_database_url, is_production=True)
    SQLALCHEMY_ENGINE_OPTIONS = build_engine_options(SQLALCHEMY_DATABASE_URI, is_production=True)


config_map = {
    "development": DevelopmentConfig,
    "testing": TestingConfig,
    "production": ProductionConfig,
}
