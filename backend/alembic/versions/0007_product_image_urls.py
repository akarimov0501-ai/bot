"""add image_urls jsonb to shop_products

Revision ID: 0007_product_image_urls
Revises: 0006_subscription_joined_at
Create Date: 2026-12-13
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0007_product_image_urls"
down_revision = "0006_subscription_joined_at"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "shop_products",
        sa.Column(
            "image_urls",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=True,
        ),
    )


def downgrade() -> None:
    op.drop_column("shop_products", "image_urls")
