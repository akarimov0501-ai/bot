"""Drop unused legacy tables (ERP, Edu, Liga) from 0001_initial.

Revision ID: 0005_drop_legacy_unused_tables
Revises: 0004_stage3_marketing_tools
Create Date: 2026-12-11
"""
from typing import Sequence, Union

from alembic import op

revision: str = "0005_drop_legacy_unused_tables"
down_revision: Union[str, None] = "0004_stage3_marketing_tools"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

LEGACY_TABLES = (
    # Liga
    "league_matches",
    "league_players",
    "league_teams",
    "leagues",
    # Edu
    "live_rooms",
    "questions",
    "quizzes",
    # ERP
    "warehouse_items",
    "advances",
    "work_logs",
    "models_catalog",
    "production_stages",
    "production_templates",
    "company_members",
    "companies",
)


def upgrade() -> None:
    bind = op.get_bind()
    dialect = bind.dialect.name
    for table in LEGACY_TABLES:
        if dialect == "postgresql":
            op.execute(f'DROP TABLE IF EXISTS "{table}" CASCADE')
        else:
            op.execute(f'DROP TABLE IF EXISTS "{table}"')


def downgrade() -> None:
    # Legacy ERP/Edu/Liga jadvallari 0001_initial migratsiyasida arxivlangan.
    pass
