# Alembic database migration script: d4e5f6a7b8c9 add pickup sessions.
"""add pickup sessions: per-item places per pickup time, and the pickup time on each order

Revision ID: d4e5f6a7b8c9
Revises: c8d9e0f1a2b3
Create Date: 2026-12-01 10:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'd4e5f6a7b8c9'
down_revision = 'c8d9e0f1a2b3'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('orders', schema=None) as batch_op:
        batch_op.add_column(sa.Column('pickup_session_at', sa.DateTime(timezone=True), nullable=True))
        batch_op.create_index(batch_op.f('ix_orders_pickup_session_at'), ['pickup_session_at'], unique=False)

    op.create_table('pickup_capacity',
    sa.Column('session_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('menu_item_id', sa.Integer(), nullable=False),
    sa.Column('reserved', sa.Integer(), server_default='0', nullable=False),
    sa.CheckConstraint('reserved >= 0', name='ck_pickup_capacity_reserved_non_negative'),
    sa.ForeignKeyConstraint(['menu_item_id'], ['menu_items.id'], ),
    sa.PrimaryKeyConstraint('session_at', 'menu_item_id')
    )

    op.create_table('pickup_reservations',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('order_id', sa.Integer(), nullable=False),
    sa.Column('menu_item_id', sa.Integer(), nullable=False),
    sa.Column('session_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('quantity', sa.Integer(), nullable=False),
    sa.Column('status', sa.String(length=20), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.CheckConstraint('quantity > 0', name='ck_pickup_reservations_quantity_positive'),
    sa.ForeignKeyConstraint(['menu_item_id'], ['menu_items.id'], ),
    sa.ForeignKeyConstraint(['order_id'], ['orders.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('order_id', 'menu_item_id', name='uq_pickup_reservations_order_item')
    )
    with op.batch_alter_table('pickup_reservations', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_pickup_reservations_menu_item_id'), ['menu_item_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_pickup_reservations_order_id'), ['order_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_pickup_reservations_session_at'), ['session_at'], unique=False)
        batch_op.create_index(batch_op.f('ix_pickup_reservations_status'), ['status'], unique=False)


def downgrade():
    with op.batch_alter_table('pickup_reservations', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_pickup_reservations_status'))
        batch_op.drop_index(batch_op.f('ix_pickup_reservations_session_at'))
        batch_op.drop_index(batch_op.f('ix_pickup_reservations_order_id'))
        batch_op.drop_index(batch_op.f('ix_pickup_reservations_menu_item_id'))

    op.drop_table('pickup_reservations')
    op.drop_table('pickup_capacity')

    with op.batch_alter_table('orders', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_orders_pickup_session_at'))
        batch_op.drop_column('pickup_session_at')
