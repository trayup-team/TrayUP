# TrayUP backend core module: extensions.
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from flask_login import LoginManager
from flask_migrate import Migrate
from flask_sqlalchemy import SQLAlchemy
from flask_sock import Sock
from flask_wtf import CSRFProtect

db = SQLAlchemy()
migrate = Migrate()
# Fall back to in-memory counters and swallow transient Redis errors so a sleeping or
# restarting Render KeyValue/Redis instance never turns order/payment/login routes into 500s.
limiter = Limiter(
    key_func=get_remote_address,
    swallow_errors=True,
    in_memory_fallback_enabled=True,
)
login_manager = LoginManager()

csrf = CSRFProtect()
sock = Sock()
