# Alembic database migration script: b2c3d4e5f6a7 seed chartcafe admin.
"""seed_chartcafe_admin

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-12-06 15:15:00.000000

Creates or updates the TrayUP administrator account from the ADMIN_EMAIL and
ADMIN_PASSWORD environment variables (neither email nor password is stored in the repo).
If either variable is unset, this migration is a safe no-op.
"""
from datetime import datetime, timezone
import os

import sqlalchemy as sa
from alembic import op
from werkzeug.security import generate_password_hash

revision = "b2c3d4e5f6a7"
down_revision = "a1b2c3d4e5f6"
branch_labels = None
depends_on = None


def _clean(raw_val):
    val = (raw_val or "").strip()
    if len(val) >= 2 and val[0] == val[-1] and val[0] in {'"', "'"}:
        val = val[1:-1].strip()
    return val


def upgrade():
    admin_email = _clean(os.getenv("ADMIN_EMAIL")).lower()
    admin_password = _clean(os.getenv("ADMIN_PASSWORD"))
    admin_name = _clean(os.getenv("ADMIN_NAME") or "TrayUP Admin") or "TrayUP Admin"

    if not admin_email or not admin_password:
        return

    password_hash = generate_password_hash(admin_password, method="scrypt")
    conn = op.get_bind()
    now = datetime.now(timezone.utc)
    existing = conn.execute(
        sa.text("SELECT id FROM users WHERE LOWER(email) = LOWER(:email)"),
        {"email": admin_email},
    ).first()

    if existing is not None:
        conn.execute(
            sa.text(
                "UPDATE users "
                "SET name = :name, email = :email, password_hash = :password_hash, "
                "role = :role, is_active = :is_active, password_changed_at = :now "
                "WHERE id = :id"
            ),
            {
                "id": existing.id,
                "name": admin_name,
                "email": admin_email,
                "password_hash": password_hash,
                "role": "ADMIN",
                "is_active": True,
                "now": now,
            },
        )
        return

    conn.execute(
        sa.text(
            "INSERT INTO users "
            "(name, email, password_hash, role, is_active, created_at, mfa_enabled, mfa_failed_attempts) "
            "VALUES (:name, :email, :password_hash, :role, :is_active, :created_at, :mfa_enabled, :mfa_failed_attempts)"
        ),
        {
            "name": admin_name,
            "email": admin_email,
            "password_hash": password_hash,
            "role": "ADMIN",
            "is_active": True,
            "created_at": now,
            "mfa_enabled": False,
            "mfa_failed_attempts": 0,
        },
    )


def downgrade():
    pass
