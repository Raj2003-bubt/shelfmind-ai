"""inventory plans and plan items

Revision ID: dad821118125
Revises: 59c837e21ed6
Create Date: 2026-12-06 19:02:21.609301

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'dad821118125'
down_revision: Union[str, Sequence[str], None] = '59c837e21ed6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Additive: two new tables, no change to existing data.
    op.create_table('inventory_plans',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('forecast_run_id', sa.Integer(), nullable=False),
    sa.Column('params', sa.JSON(), nullable=False),
    sa.Column('as_of', sa.Date(), nullable=False),
    sa.Column('snapshot_date_min', sa.Date(), nullable=True),
    sa.Column('snapshot_date_max', sa.Date(), nullable=True),
    sa.Column('data_source', sa.String(length=16), nullable=False),
    sa.Column('inventory_data_source', sa.String(length=16), nullable=False),
    sa.Column('item_count', sa.Integer(), nullable=False),
    sa.Column('status_counts', sa.JSON(), nullable=False),
    sa.Column('inventory_value', sa.Float(), nullable=True),
    sa.Column('recommended_order_units', sa.Integer(), nullable=False),
    sa.Column('recommended_order_value', sa.Float(), nullable=True),
    sa.Column('excess_value', sa.Float(), nullable=True),
    sa.Column('message', sa.Text(), nullable=True),
    sa.ForeignKeyConstraint(['forecast_run_id'], ['forecast_runs.id'], name=op.f('fk_inventory_plans_forecast_run_id_forecast_runs'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_inventory_plans'))
    )
    op.create_index(op.f('ix_inventory_plans_forecast_run_id'), 'inventory_plans', ['forecast_run_id'], unique=False)
    op.create_table('inventory_plan_items',
    sa.Column('id', sa.BigInteger().with_variant(sa.Integer(), 'sqlite'), autoincrement=True, nullable=False),
    sa.Column('plan_id', sa.Integer(), nullable=False),
    sa.Column('store_id', sa.Integer(), nullable=False),
    sa.Column('product_id', sa.Integer(), nullable=False),
    sa.Column('forecast_series_id', sa.BigInteger().with_variant(sa.Integer(), 'sqlite'), nullable=True),
    sa.Column('status', sa.String(length=32), nullable=False),
    sa.Column('flags', sa.JSON(), nullable=False),
    sa.Column('abc_class', sa.String(length=1), nullable=False),
    sa.Column('service_level', sa.Float(), nullable=False),
    sa.Column('z', sa.Float(), nullable=False),
    sa.Column('lead_time_days', sa.Float(), nullable=False),
    sa.Column('lead_time_std_days', sa.Float(), nullable=False),
    sa.Column('review_period_days', sa.Integer(), nullable=False),
    sa.Column('avg_daily_forecast', sa.Float(), nullable=False),
    sa.Column('error_std', sa.Float(), nullable=False),
    sa.Column('snapshot_date', sa.Date(), nullable=True),
    sa.Column('snapshot_on_hand', sa.Integer(), nullable=True),
    sa.Column('sales_since_snapshot', sa.Integer(), nullable=True),
    sa.Column('on_hand', sa.Float(), nullable=True),
    sa.Column('on_order', sa.Integer(), nullable=False),
    sa.Column('unit_cost', sa.Float(), nullable=True),
    sa.Column('demand_lead_time', sa.Float(), nullable=False),
    sa.Column('demand_protection', sa.Float(), nullable=False),
    sa.Column('safety_stock_lead_time', sa.Float(), nullable=False),
    sa.Column('safety_stock', sa.Float(), nullable=False),
    sa.Column('reorder_point', sa.Float(), nullable=False),
    sa.Column('order_up_to', sa.Float(), nullable=False),
    sa.Column('inventory_position', sa.Float(), nullable=True),
    sa.Column('days_of_cover', sa.Float(), nullable=True),
    sa.Column('recommended_order_qty', sa.Integer(), nullable=False),
    sa.Column('recommended_order_value', sa.Float(), nullable=True),
    sa.Column('excess_units', sa.Float(), nullable=False),
    sa.Column('excess_value', sa.Float(), nullable=True),
    sa.Column('inventory_value', sa.Float(), nullable=True),
    sa.ForeignKeyConstraint(['forecast_series_id'], ['forecast_series.id'], name=op.f('fk_inventory_plan_items_forecast_series_id_forecast_series'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['plan_id'], ['inventory_plans.id'], name=op.f('fk_inventory_plan_items_plan_id_inventory_plans'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['product_id'], ['products.id'], name=op.f('fk_inventory_plan_items_product_id_products'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['store_id'], ['stores.id'], name=op.f('fk_inventory_plan_items_store_id_stores'), ondelete='RESTRICT'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_inventory_plan_items')),
    sa.UniqueConstraint('plan_id', 'store_id', 'product_id', name=op.f('uq_inventory_plan_items_plan_id_store_id_product_id'))
    )
    op.create_index(op.f('ix_inventory_plan_items_plan_id'), 'inventory_plan_items', ['plan_id'], unique=False)
    op.create_index(op.f('ix_inventory_plan_items_status'), 'inventory_plan_items', ['status'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    # Additive: two new tables, no change to existing data.
    op.drop_index(op.f('ix_inventory_plan_items_status'), table_name='inventory_plan_items')
    op.drop_index(op.f('ix_inventory_plan_items_plan_id'), table_name='inventory_plan_items')
    op.drop_table('inventory_plan_items')
    op.drop_index(op.f('ix_inventory_plans_forecast_run_id'), table_name='inventory_plans')
    op.drop_table('inventory_plans')
