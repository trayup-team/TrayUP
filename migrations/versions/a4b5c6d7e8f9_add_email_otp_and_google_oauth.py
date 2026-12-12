# Alembic database migration script: a4b5c6d7e8f9 add email otp and google oauth.
"""Add email verification, Google OAuth fields, and email-based registration OTP support.

Revision ID: a4b5c6d7e8f9
Revises: f3a4b5c6d7e8
Create Date: 2026-12-10 04:25:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "a4b5c6d7e8f9"
down_revision = "f3a4b5c6d7e8"
branch_labels = None
depends_on = None


def _table_columns(table_name):
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if table_name not in inspector.get_table_names():
        return set()
    return {col["name"] for col in inspector.get_columns(table_name)}


def _table_indexes(table_name):
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if table_name not in inspector.get_table_names():
        return set()
    return {idx["name"] for idx in inspector.get_indexes(table_name)}


def upgrade():
    user_cols = _table_columns("users")
    user_indexes = _table_indexes("users")

    if "email_verified" not in user_cols:
        op.add_column(
            "users",
            sa.Column("email_verified", sa.Boolean(), nullable=False, server_default=sa.false()),
        )
    if "auth_provider" not in user_cols:
        op.add_column(
            "users",
            sa.Column("auth_provider", sa.String(length=32), nullable=False, server_default="email"),
        )
    if "google_sub" not in user_cols:
        op.add_column(
            "users",
            sa.Column("google_sub", sa.String(length=64), nullable=True),
        )
    if "ix_users_google_sub" not in user_indexes:
        op.create_index("ix_users_google_sub", "users", ["google_sub"], unique=True)

    otp_cols = _table_columns("registration_otps")
    otp_indexes = _table_indexes("registration_otps")
    if otp_cols:
        with op.batch_alter_table("registration_otps") as batch_op:
            if "mobile_number" in otp_cols:
                batch_op.alter_column(
                    "mobile_number",
                    existing_type=sa.String(length=16),
                    nullable=True,
                )
        if "ix_registration_otps_email" not in otp_indexes:
            op.create_index("ix_registration_otps_email", "registration_otps", ["email"], unique=False)


def downgrade():
    otp_indexes = _table_indexes("registration_otps")
    if "ix_registration_otps_email" in otp_indexes:
        op.drop_index("ix_registration_otps_email", table_name="registration_otps")

    user_indexes = _table_indexes("users")
    if "ix_users_google_sub" in user_indexes:
        op.drop_index("ix_users_google_sub", table_name="users")

    user_cols = _table_columns("users")
    with op.batch_alter_table("users") as batch_op:
        if "google_sub" in user_cols:
            batch_op.drop_column("google_sub")
        if "auth_provider" in user_cols:
            batch_op.drop_column("auth_provider")
        if "email_verified" in user_cols:
            batch_op.drop_column("email_verified")
