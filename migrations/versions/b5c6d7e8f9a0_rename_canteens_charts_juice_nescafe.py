# Alembic database migration script: b5c6d7e8f9a0 rename canteens charts juice nescafe.
"""Rename default canteens to Charts and Juice and Nescafe

Revision ID: b5c6d7e8f9a0
Revises: a4b5c6d7e8f9
Create Date: 2026-12-10 13:30:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "b5c6d7e8f9a0"
down_revision = "a4b5c6d7e8f9"
branch_labels = None
depends_on = None


def upgrade():
    conn = op.get_bind()
    conn.execute(
        sa.text(
            "UPDATE canteen_settings SET canteen_name = 'Charts and Juice' "
            "WHERE canteen_name IN ('TrayUP Canteen', 'TrayUP Canteen 1', 'Main Canteen', 'Canteen 1')"
        )
    )
    conn.execute(
        sa.text(
            "UPDATE canteen_settings SET merchant_display_name = 'Charts and Juice' "
            "WHERE merchant_display_name IN ('TrayUP Canteen', 'TrayUP Canteen 1', 'Main Canteen', 'Canteen 1')"
        )
    )
    conn.execute(
        sa.text(
            "UPDATE canteen_settings SET second_canteen_name = 'Nescafe' "
            "WHERE second_canteen_name IN ('TrayUP Canteen 2', 'Canteen 2')"
        )
    )
    conn.execute(
        sa.text(
            "UPDATE canteen_settings SET second_merchant_display_name = 'Nescafe' "
            "WHERE second_merchant_display_name IN ('TrayUP Canteen 2', 'Canteen 2')"
        )
    )


def downgrade():
    conn = op.get_bind()
    conn.execute(
        sa.text(
            "UPDATE canteen_settings SET canteen_name = 'TrayUP Canteen', "
            "merchant_display_name = 'TrayUP Canteen' "
            "WHERE canteen_name = 'Charts and Juice'"
        )
    )
    conn.execute(
        sa.text(
            "UPDATE canteen_settings SET second_canteen_name = 'TrayUP Canteen 2', "
            "second_merchant_display_name = 'TrayUP Canteen 2' "
            "WHERE second_canteen_name = 'Nescafe'"
        )
    )
