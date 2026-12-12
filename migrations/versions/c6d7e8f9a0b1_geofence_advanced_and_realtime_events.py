# Alembic database migration script: c6d7e8f9a0b1 geofence advanced and realtime events.
"""Add advanced geofence controls, audit log, and durable realtime order events

Revision ID: c6d7e8f9a0b1
Revises: b5c6d7e8f9a0
Create Date: 2026-12-10 20:40:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "c6d7e8f9a0b1"
down_revision = "b5c6d7e8f9a0"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("canteen_settings") as batch_op:
        batch_op.add_column(sa.Column("geofence_max_accuracy_m", sa.Integer(), nullable=False, server_default="30"))
        batch_op.add_column(sa.Column("geofence_version", sa.Integer(), nullable=False, server_default="1"))
        batch_op.add_column(sa.Column("geofence_updated_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("geofence_updated_by_id", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("geofence_override_until", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("geofence_override_reason", sa.String(length=200), nullable=True))

    op.execute(
        sa.text(
            "UPDATE canteen_settings SET geofence_radius_m = 60 "
            "WHERE id = 1 AND geofence_enabled = false AND geofence_radius_m = 200"
        )
    )

    op.create_table(
        "geofence_audit_logs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("admin_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("action", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="success"),
        sa.Column("previous_radius_m", sa.Integer(), nullable=True),
        sa.Column("new_radius_m", sa.Integer(), nullable=True),
        sa.Column("previous_lat", sa.Float(), nullable=True),
        sa.Column("previous_lng", sa.Float(), nullable=True),
        sa.Column("new_lat", sa.Float(), nullable=True),
        sa.Column("new_lng", sa.Float(), nullable=True),
        sa.Column("previous_enabled", sa.Boolean(), nullable=True),
        sa.Column("new_enabled", sa.Boolean(), nullable=True),
        sa.Column("metadata_json", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_geofence_audit_logs_admin_id", "geofence_audit_logs", ["admin_id"])
    op.create_index("ix_geofence_audit_logs_action", "geofence_audit_logs", ["action"])
    op.create_index("ix_geofence_audit_logs_created_at", "geofence_audit_logs", ["created_at"])

    op.create_table(
        "order_notification_events",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("event_id", sa.String(length=64), nullable=False, unique=True),
        sa.Column("order_id", sa.Integer(), sa.ForeignKey("orders.id", ondelete="CASCADE"), nullable=False),
        sa.Column("event_type", sa.String(length=48), nullable=False),
        sa.Column("target_role", sa.String(length=24), nullable=False),
        sa.Column("target_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=True),
        sa.Column("payload_json", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_order_notification_events_event_id", "order_notification_events", ["event_id"], unique=True)
    op.create_index("ix_order_notification_events_order_id", "order_notification_events", ["order_id"])
    op.create_index("ix_order_notification_events_event_type", "order_notification_events", ["event_type"])
    op.create_index("ix_order_notification_events_target_role", "order_notification_events", ["target_role"])
    op.create_index("ix_order_notification_events_target_user_id", "order_notification_events", ["target_user_id"])
    op.create_index("ix_order_notification_events_created_at", "order_notification_events", ["created_at"])


def downgrade():
    op.drop_table("order_notification_events")
    op.drop_table("geofence_audit_logs")
    with op.batch_alter_table("canteen_settings") as batch_op:
        batch_op.drop_column("geofence_override_reason")
        batch_op.drop_column("geofence_override_until")
        batch_op.drop_column("geofence_updated_by_id")
        batch_op.drop_column("geofence_updated_at")
        batch_op.drop_column("geofence_version")
        batch_op.drop_column("geofence_max_accuracy_m")
