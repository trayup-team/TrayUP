# Alembic database migration script: f3a4b5c6d7e8 add user blocking and registration otp.
"""Add user blocking, payment rejection tracking, blocked_phones, and registration_otps tables."""

from alembic import op
import sqlalchemy as sa

revision = "f3a4b5c6d7e8"
down_revision = "e2f3a4b5c6d7"
branch_labels = None
depends_on = None


def _existing_columns(table_name):
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    return {col["name"] for col in inspector.get_columns(table_name)}


def _existing_tables():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    return set(inspector.get_table_names())


def upgrade():
    existing_user_cols = _existing_columns("users")
    user_cols_to_add = [
        ("is_blocked", sa.Column("is_blocked", sa.Boolean(), nullable=False, server_default=sa.false())),
        ("blocked_at", sa.Column("blocked_at", sa.DateTime(timezone=True), nullable=True)),
        ("blocked_reason", sa.Column("blocked_reason", sa.String(length=255), nullable=True)),
        ("blocked_by_id", sa.Column("blocked_by_id", sa.Integer(), nullable=True)),
        (
            "payment_rejection_count",
            sa.Column("payment_rejection_count", sa.Integer(), nullable=False, server_default="0"),
        ),
        (
            "mobile_verified",
            sa.Column("mobile_verified", sa.Boolean(), nullable=False, server_default=sa.false()),
        ),
    ]
    missing_user_cols = [(name, col) for name, col in user_cols_to_add if name not in existing_user_cols]
    if missing_user_cols:
        with op.batch_alter_table("users") as batch_op:
            for name, col in missing_user_cols:
                batch_op.add_column(col)
                if name == "blocked_by_id":
                    batch_op.create_foreign_key(
                        "fk_users_blocked_by_id_users",
                        "users",
                        ["blocked_by_id"],
                        ["id"],
                        ondelete="SET NULL",
                    )

    tables = _existing_tables()
    if "blocked_phones" not in tables:
        op.create_table(
            "blocked_phones",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("mobile_number", sa.String(length=16), nullable=False),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("reason", sa.String(length=255), nullable=True),
            sa.Column("blocked_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_blocked_phones_mobile_number", "blocked_phones", ["mobile_number"], unique=True)
        op.create_index("ix_blocked_phones_user_id", "blocked_phones", ["user_id"], unique=False)

    if "registration_otps" not in tables:
        op.create_table(
            "registration_otps",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("mobile_number", sa.String(length=16), nullable=False),
            sa.Column("name", sa.String(length=100), nullable=False),
            sa.Column("email", sa.String(length=120), nullable=True),
            sa.Column("password_hash", sa.String(length=255), nullable=False),
            sa.Column("code_hash", sa.String(length=64), nullable=False),
            sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        )
        op.create_index("ix_registration_otps_mobile_number", "registration_otps", ["mobile_number"], unique=False)


def downgrade():
    tables = _existing_tables()
    if "registration_otps" in tables:
        op.drop_index("ix_registration_otps_mobile_number", table_name="registration_otps")
        op.drop_table("registration_otps")

    if "blocked_phones" in tables:
        op.drop_index("ix_blocked_phones_user_id", table_name="blocked_phones")
        op.drop_index("ix_blocked_phones_mobile_number", table_name="blocked_phones")
        op.drop_table("blocked_phones")

    existing_user_cols = _existing_columns("users")
    to_drop = [
        name
        for name in (
            "mobile_verified",
            "payment_rejection_count",
            "blocked_by_id",
            "blocked_reason",
            "blocked_at",
            "is_blocked",
        )
        if name in existing_user_cols
    ]
    if to_drop:
        with op.batch_alter_table("users") as batch_op:
            if "blocked_by_id" in to_drop:
                try:
                    batch_op.drop_constraint("fk_users_blocked_by_id_users", type_="foreignkey")
                except Exception:
                    pass
            for name in to_drop:
                batch_op.drop_column(name)
