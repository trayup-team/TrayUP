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


def _run_startup_migrations(flask_app):
    """Ensure Alembic migrations are applied even when Render uses `gunicorn wsgi:app` directly."""
    if os.getenv("AUTO_MIGRATE_ON_STARTUP", "true").strip().lower() not in {"1", "true", "yes", "on"}:
        return
    if flask_app.config.get("TESTING"):
        return

    with flask_app.app_context():
        try:
            migrate_upgrade()
        except Exception:
            db.session.rollback()
            logger.exception("Automatic startup migration encountered an error.")


_run_startup_migrations(app)
