import logging
import os
import sys
from pathlib import Path

from flask_migrate import upgrade as migrate_upgrade
from sqlalchemy import text

PROJECT_ROOT = str(Path(__file__).resolve().parent)
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from app import create_app
from app.extensions import db

logger = logging.getLogger(__name__)

# Production is the default: a missing FLASK_CONFIG must never start development settings.
# Local development sets FLASK_CONFIG=development in .env (see .env.example).
app = create_app(os.getenv("FLASK_CONFIG", "production"))


def _running_under_flask_cli():
    argv0 = os.path.basename(sys.argv[0] if sys.argv else "").lower()
    return argv0 in {"flask", "flask.exe"} or ("db" in sys.argv[1:3] and "flask" in " ".join(sys.argv[:2]).lower())


def _run_startup_migrations(flask_app):
    """Ensure Alembic migrations are applied only when started without `flask db upgrade`.

    `render.yaml` already runs `flask --app wsgi:app db upgrade` before Gunicorn starts,
    so running migrations again on every `wsgi` import used to execute Alembic 3 times
    per cold start (~31s delay). Default off unless explicitly enabled via
    AUTO_MIGRATE_ON_STARTUP=true.
    """
    if os.getenv("AUTO_MIGRATE_ON_STARTUP", "false").strip().lower() not in {"1", "true", "yes", "on"}:
        return
    if flask_app.config.get("TESTING") or _running_under_flask_cli():
        return

    with flask_app.app_context():
        uri = str(flask_app.config.get("SQLALCHEMY_DATABASE_URI", ""))
        is_postgres = uri.startswith("postgresql")
        lock_acquired = False
        try:
            if is_postgres:
                lock_acquired = bool(
                    db.session.execute(text("SELECT pg_try_advisory_lock(84729104)")).scalar()
                )
                db.session.commit()
                if not lock_acquired:
                    return
            migrate_upgrade()
        except Exception:
            db.session.rollback()
            logger.exception("Automatic startup migration encountered an error.")
        finally:
            if is_postgres and lock_acquired:
                try:
                    db.session.execute(text("SELECT pg_advisory_unlock(84729104)"))
                    db.session.commit()
                except Exception:
                    db.session.rollback()


_run_startup_migrations(app)
