"""create feature_flags table

Revision ID: 0008_feature_flags
Revises: 0007_product_image_urls
Create Date: 2026-12-22
"""

from alembic import op
import sqlalchemy as sa


revision = "0008_feature_flags"
down_revision = "0007_product_image_urls"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "feature_flags",
        sa.Column("key", sa.String(64), primary_key=True),
        sa.Column("mode", sa.String(16), nullable=False),
        sa.Column("updated_by", sa.BigInteger(), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("feature_flags")
