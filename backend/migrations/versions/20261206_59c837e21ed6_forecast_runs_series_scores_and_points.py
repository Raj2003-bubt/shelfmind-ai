"""forecast runs, series, scores and points

Revision ID: 59c837e21ed6
Revises: b7b4640876dc
Create Date: 2026-12-06 14:19:05.849026

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '59c837e21ed6'
down_revision: Union[str, Sequence[str], None] = 'b7b4640876dc'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Additive: four new tables, no change to existing data.
    op.create_table('forecast_runs',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('status', sa.String(length=16), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('finished_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('duration_ms', sa.Integer(), nullable=True),
    sa.Column('horizon_days', sa.Integer(), nullable=False),
    sa.Column('backtest_folds_requested', sa.Integer(), nullable=False),
    sa.Column('models', sa.JSON(), nullable=False),
    sa.Column('filters', sa.JSON(), nullable=False),
    sa.Column('history_start', sa.Date(), nullable=True),
    sa.Column('history_end', sa.Date(), nullable=True),
    sa.Column('forecast_start', sa.Date(), nullable=True),
    sa.Column('forecast_end', sa.Date(), nullable=True),
    sa.Column('records', sa.Integer(), nullable=False),
    sa.Column('synthetic_records', sa.Integer(), nullable=False),
    sa.Column('real_records', sa.Integer(), nullable=False),
    sa.Column('unknown_source_records', sa.Integer(), nullable=False),
    sa.Column('data_source', sa.String(length=16), nullable=False),
    sa.Column('series_count', sa.Integer(), nullable=False),
    sa.Column('backtest_folds', sa.Integer(), nullable=False),
    sa.Column('interval_level', sa.Float(), nullable=True),
    sa.Column('interval_coverage', sa.Float(), nullable=True),
    sa.Column('gbm_trained', sa.Boolean(), nullable=True),
    sa.Column('message', sa.Text(), nullable=True),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_forecast_runs'))
    )
    op.create_index(op.f('ix_forecast_runs_status'), 'forecast_runs', ['status'], unique=False)
    op.create_table('forecast_series',
    sa.Column('id', sa.BigInteger().with_variant(sa.Integer(), 'sqlite'), autoincrement=True, nullable=False),
    sa.Column('run_id', sa.Integer(), nullable=False),
    sa.Column('store_id', sa.Integer(), nullable=False),
    sa.Column('product_id', sa.Integer(), nullable=False),
    sa.Column('selected_model', sa.String(length=32), nullable=False),
    sa.Column('selection_reason', sa.String(length=32), nullable=False),
    sa.Column('observed_days', sa.Integer(), nullable=False),
    sa.Column('intermittent', sa.Boolean(), nullable=False),
    sa.Column('history_mean_28', sa.Float(), nullable=True),
    sa.Column('forecast_total', sa.Float(), nullable=False),
    sa.Column('has_interval', sa.Boolean(), nullable=False),
    sa.Column('mae', sa.Float(), nullable=True),
    sa.Column('wape', sa.Float(), nullable=True),
    sa.Column('bias', sa.Float(), nullable=True),
    sa.Column('mase', sa.Float(), nullable=True),
    sa.ForeignKeyConstraint(['product_id'], ['products.id'], name=op.f('fk_forecast_series_product_id_products'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['run_id'], ['forecast_runs.id'], name=op.f('fk_forecast_series_run_id_forecast_runs'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['store_id'], ['stores.id'], name=op.f('fk_forecast_series_store_id_stores'), ondelete='RESTRICT'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_forecast_series')),
    sa.UniqueConstraint('run_id', 'store_id', 'product_id', name=op.f('uq_forecast_series_run_id_store_id_product_id'))
    )
    op.create_index(op.f('ix_forecast_series_run_id'), 'forecast_series', ['run_id'], unique=False)
    op.create_table('forecast_model_scores',
    sa.Column('id', sa.BigInteger().with_variant(sa.Integer(), 'sqlite'), autoincrement=True, nullable=False),
    sa.Column('series_id', sa.BigInteger().with_variant(sa.Integer(), 'sqlite'), nullable=False),
    sa.Column('model', sa.String(length=32), nullable=False),
    sa.Column('n_points', sa.Integer(), nullable=False),
    sa.Column('abs_error', sa.Float(), nullable=False),
    sa.Column('sq_error', sa.Float(), nullable=False),
    sa.Column('error', sa.Float(), nullable=False),
    sa.Column('actual', sa.Float(), nullable=False),
    sa.Column('mae', sa.Float(), nullable=True),
    sa.Column('rmse', sa.Float(), nullable=True),
    sa.Column('wape', sa.Float(), nullable=True),
    sa.Column('bias', sa.Float(), nullable=True),
    sa.Column('mase', sa.Float(), nullable=True),
    sa.ForeignKeyConstraint(['series_id'], ['forecast_series.id'], name=op.f('fk_forecast_model_scores_series_id_forecast_series'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_forecast_model_scores')),
    sa.UniqueConstraint('series_id', 'model', name=op.f('uq_forecast_model_scores_series_id_model'))
    )
    op.create_index(op.f('ix_forecast_model_scores_series_id'), 'forecast_model_scores', ['series_id'], unique=False)
    op.create_table('forecast_points',
    sa.Column('id', sa.BigInteger().with_variant(sa.Integer(), 'sqlite'), autoincrement=True, nullable=False),
    sa.Column('series_id', sa.BigInteger().with_variant(sa.Integer(), 'sqlite'), nullable=False),
    sa.Column('forecast_date', sa.Date(), nullable=False),
    sa.Column('forecast', sa.Float(), nullable=False),
    sa.Column('lower', sa.Float(), nullable=True),
    sa.Column('upper', sa.Float(), nullable=True),
    sa.ForeignKeyConstraint(['series_id'], ['forecast_series.id'], name=op.f('fk_forecast_points_series_id_forecast_series'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_forecast_points')),
    sa.UniqueConstraint('series_id', 'forecast_date', name=op.f('uq_forecast_points_series_id_forecast_date'))
    )
    op.create_index(op.f('ix_forecast_points_series_id'), 'forecast_points', ['series_id'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    # Additive: four new tables, no change to existing data.
    op.drop_index(op.f('ix_forecast_points_series_id'), table_name='forecast_points')
    op.drop_table('forecast_points')
    op.drop_index(op.f('ix_forecast_model_scores_series_id'), table_name='forecast_model_scores')
    op.drop_table('forecast_model_scores')
    op.drop_index(op.f('ix_forecast_series_run_id'), table_name='forecast_series')
    op.drop_table('forecast_series')
    op.drop_index(op.f('ix_forecast_runs_status'), table_name='forecast_runs')
    op.drop_table('forecast_runs')
