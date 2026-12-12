# Alembic database migration script: e2f3a4b5c6d7 add geofence settings.
"""Add campus geofence columns to canteen_settings (disabled by default)."""

from alembic import op
import sqlalchemy as sa

revision = "e2f3a4b5c6d7"
down_revision = "d1e2f3a4b5c6"
branch_labels = None
depends_on = None


def _existing_columns(table_name):
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    return {col["name"] for col in inspector.get_columns(table_name)}


def upgrade():
    existing = _existing_columns("canteen_settings")
    columns_to_add = [
        (
            "geofence_enabled",
            sa.Column("geofence_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        ),
        (
            "geofence_name",
            sa.Column(
                "geofence_name",
                sa.String(length=120),
                nullable=False,
                server_default="CMR University SOET Building",
            ),
        ),
        (
            "geofence_lat",
            sa.Column("geofence_lat", sa.Float(), nullable=False, server_default="13.11805"),
        ),
        (
            "geofence_lng",
            sa.Column("geofence_lng", sa.Float(), nullable=False, server_default="77.66155"),
        ),
        (
            "geofence_radius_m",
            sa.Column("geofence_radius_m", sa.Integer(), nullable=False, server_default="200"),
        ),
    ]
    missing = [col for name, col in columns_to_add if name not in existing]
    if missing:
        with op.batch_alter_table("canteen_settings") as batch_op:
            for col in missing:
                batch_op.add_column(col)


def downgrade():
    existing = _existing_columns("canteen_settings")
    to_drop = [
        name
        for name in (
            "geofence_radius_m",
            "geofence_lng",
            "geofence_lat",
            "geofence_name",
            "geofence_enabled",
        )
        if name in existing
    ]
    if to_drop:
        with op.batch_alter_table("canteen_settings") as batch_op:
            for name in to_drop:
                batch_op.drop_column(name)
