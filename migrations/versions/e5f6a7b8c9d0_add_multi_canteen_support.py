# Alembic database migration script: e5f6a7b8c9d0 add multi canteen support.
"""add multi canteen support for direct vendor upi

Revision ID: e5f6a7b8c9d0
Revises: d4e5f6a7b8c9
Create Date: 2026-12-01 22:30:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'e5f6a7b8c9d0'
down_revision = 'd4e5f6a7b8c9'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('menu_items', schema=None) as batch_op:
        batch_op.add_column(sa.Column('canteen_id', sa.String(length=32), server_default='canteen_1', nullable=False))
        batch_op.create_index(batch_op.f('ix_menu_items_canteen_id'), ['canteen_id'], unique=False)

    with op.batch_alter_table('orders', schema=None) as batch_op:
        batch_op.add_column(sa.Column('canteen_id', sa.String(length=32), server_default='canteen_1', nullable=False))
        batch_op.create_index(batch_op.f('ix_orders_canteen_id'), ['canteen_id'], unique=False)

    with op.batch_alter_table('canteen_settings', schema=None) as batch_op:
        batch_op.add_column(sa.Column('second_canteen_enabled', sa.Boolean(), server_default=sa.true(), nullable=False))
        batch_op.add_column(sa.Column('second_canteen_name', sa.String(length=120), server_default='TrayUP Canteen 2', nullable=False))
        batch_op.add_column(sa.Column('second_merchant_display_name', sa.String(length=100), server_default='TrayUP Canteen 2', nullable=False))
        batch_op.add_column(sa.Column('second_upi_vpa', sa.String(length=100), nullable=True))


def downgrade():
    with op.batch_alter_table('canteen_settings', schema=None) as batch_op:
        batch_op.drop_column('second_upi_vpa')
        batch_op.drop_column('second_merchant_display_name')
        batch_op.drop_column('second_canteen_name')
        batch_op.drop_column('second_canteen_enabled')

    with op.batch_alter_table('orders', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_orders_canteen_id'))
        batch_op.drop_column('canteen_id')

    with op.batch_alter_table('menu_items', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_menu_items_canteen_id'))
        batch_op.drop_column('canteen_id')
