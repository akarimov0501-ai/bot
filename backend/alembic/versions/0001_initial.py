"""Initial schema: Core + Modul A (Shop) + Modul B (ERP) + Modul C (Edu) + Modul D (Liga).

Revision ID: 0001_initial
Revises:
Create Date: 2026-12-10
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

from app.db.base import JSONBType, PKBigInt

revision: str = "0001_initial"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Core
    op.create_table(
        "users",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("telegram_id", sa.BigInteger(), nullable=False),
        sa.Column("full_name", sa.String(255), nullable=False),
        sa.Column("username", sa.String(128), nullable=True),
        sa.Column("phone", sa.String(32), nullable=True),
        sa.Column("region", sa.String(128), nullable=True),
        sa.Column("district", sa.String(128), nullable=True),
        sa.Column("balance", sa.Numeric(15, 2), nullable=False, server_default="0.00"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_users_telegram_id", "users", ["telegram_id"], unique=True)

    op.create_table(
        "wallet_transactions",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("user_id", PKBigInt, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("amount", sa.Numeric(15, 2), nullable=False),
        sa.Column("tx_type", sa.String(32), nullable=False),
        sa.Column("description", sa.String(255), nullable=False, server_default=""),
        sa.Column("reference_id", sa.String(128), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_wallet_transactions_user_id", "wallet_transactions", ["user_id"])

    op.create_table(
        "custom_bots",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("owner_id", PKBigInt, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("bot_id", sa.BigInteger(), nullable=False),
        sa.Column("bot_username", sa.String(128), nullable=False),
        sa.Column("encrypted_token", sa.Text(), nullable=False),
        sa.Column("target_type", sa.String(32), nullable=False),
        sa.Column("target_id", sa.Integer(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_custom_bots_owner_id", "custom_bots", ["owner_id"])
    op.create_index("ix_custom_bots_bot_id", "custom_bots", ["bot_id"], unique=True)

    op.create_table(
        "subscriptions",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("owner_id", PKBigInt, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("module", sa.String(32), nullable=False),
        sa.Column("target_id", sa.Integer(), nullable=False),
        sa.Column("plan", sa.String(32), nullable=False, server_default="trial"),
        sa.Column("trial_ends_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("pro_ends_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("auto_renew", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("module", "target_id", name="uq_subscription_module_target"),
    )
    op.create_index("ix_subscriptions_owner_id", "subscriptions", ["owner_id"])
    op.create_index("ix_subscriptions_target_id", "subscriptions", ["target_id"])

    # Modul A: Shop
    op.create_table(
        "shops",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("owner_id", PKBigInt, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("slug", sa.String(128), nullable=False),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("is_public", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("region", sa.String(128), nullable=False),
        sa.Column("district", sa.String(128), nullable=False),
        sa.Column("category_type", sa.String(64), nullable=False),
        sa.Column("channel_id", sa.String(128), nullable=True),
        sa.Column("payment_cash_enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("payment_card_enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("payment_card_number", sa.String(32), nullable=True),
        sa.Column("payment_card_holder", sa.String(128), nullable=True),
        sa.Column("work_hours_json", JSONBType, nullable=True),
        sa.Column("min_prep_hours", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("theme_config", JSONBType, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_shops_owner_id", "shops", ["owner_id"])
    op.create_index("ix_shops_slug", "shops", ["slug"], unique=True)
    op.create_index("ix_shops_is_public", "shops", ["is_public"])
    op.create_index("ix_shops_region", "shops", ["region"])
    op.create_index("ix_shops_district", "shops", ["district"])
    op.create_index("ix_shops_category_type", "shops", ["category_type"])

    op.create_table(
        "shop_categories",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("shop_id", PKBigInt, sa.ForeignKey("shops.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(128), nullable=False),
        sa.Column("emoji", sa.String(16), nullable=True),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_index("ix_shop_categories_shop_id", "shop_categories", ["shop_id"])

    op.create_table(
        "shop_products",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("shop_id", PKBigInt, sa.ForeignKey("shops.id", ondelete="CASCADE"), nullable=False),
        sa.Column("category_id", PKBigInt, sa.ForeignKey("shop_categories.id", ondelete="SET NULL"), nullable=True),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("price", sa.Numeric(15, 2), nullable=False),
        sa.Column("unit", sa.String(64), nullable=True),
        sa.Column("image_url", sa.Text(), nullable=True),
        sa.Column("emoji", sa.String(16), nullable=True),
        sa.Column("is_available", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_shop_products_shop_id", "shop_products", ["shop_id"])
    op.create_index("ix_shop_products_category_id", "shop_products", ["category_id"])

    op.create_table(
        "shop_orders",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("shop_id", PKBigInt, sa.ForeignKey("shops.id", ondelete="CASCADE"), nullable=False),
        sa.Column("customer_id", PKBigInt, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("order_number", sa.Integer(), nullable=False),
        sa.Column("total_amount", sa.Numeric(15, 2), nullable=False),
        sa.Column("pickup_type", sa.String(16), nullable=False),
        sa.Column("address", sa.Text(), nullable=True),
        sa.Column("latitude", sa.Float(), nullable=True),
        sa.Column("longitude", sa.Float(), nullable=True),
        sa.Column("delivery_time", sa.String(128), nullable=True),
        sa.Column("payment_method", sa.String(16), nullable=False),
        sa.Column("customer_name", sa.String(255), nullable=False),
        sa.Column("customer_phone", sa.String(32), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("payment_receipt_url", sa.Text(), nullable=True),
        sa.Column("status", sa.String(32), nullable=False, server_default="new"),
        sa.Column("channel_message_id", sa.BigInteger(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_shop_orders_shop_id", "shop_orders", ["shop_id"])
    op.create_index("ix_shop_orders_customer_id", "shop_orders", ["customer_id"])
    op.create_index("ix_shop_orders_status", "shop_orders", ["status"])

    op.create_table(
        "shop_order_items",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("order_id", PKBigInt, sa.ForeignKey("shop_orders.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product_id", PKBigInt, sa.ForeignKey("shop_products.id", ondelete="SET NULL"), nullable=True),
        sa.Column("product_name", sa.String(255), nullable=False),
        sa.Column("unit", sa.String(64), nullable=True),
        sa.Column("unit_price", sa.Numeric(15, 2), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("line_total", sa.Numeric(15, 2), nullable=False),
    )
    op.create_index("ix_shop_order_items_order_id", "shop_order_items", ["order_id"])

    # Modul B: ERP
    op.create_table(
        "companies",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("owner_id", PKBigInt, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("industry_type", sa.String(32), nullable=False),
        sa.Column("channel_id", sa.String(128), nullable=True),
        sa.Column("daily_report_hour", sa.Integer(), nullable=False, server_default="21"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_companies_owner_id", "companies", ["owner_id"])

    op.create_table(
        "company_members",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("company_id", PKBigInt, sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", PKBigInt, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("telegram_id", sa.BigInteger(), nullable=True),
        sa.Column("full_name", sa.String(255), nullable=False),
        sa.Column("phone", sa.String(32), nullable=True),
        sa.Column("role", sa.String(32), nullable=False, server_default="usta"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_company_members_company_id", "company_members", ["company_id"])
    op.create_index("ix_company_members_user_id", "company_members", ["user_id"])
    op.create_index("ix_company_members_telegram_id", "company_members", ["telegram_id"])

    op.create_table(
        "production_templates",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("industry_type", sa.String(32), nullable=False, unique=True),
        sa.Column("name", sa.String(128), nullable=False),
        sa.Column("default_stages_json", JSONBType, nullable=False),
    )

    op.create_table(
        "production_stages",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("company_id", PKBigInt, sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(128), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("rate_per_unit", sa.Numeric(15, 2), nullable=False, server_default="0.00"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
    )
    op.create_index("ix_production_stages_company_id", "production_stages", ["company_id"])

    op.create_table(
        "models_catalog",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("company_id", PKBigInt, sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("sku", sa.String(64), nullable=True),
        sa.Column("sale_price", sa.Numeric(15, 2), nullable=False, server_default="0.00"),
        sa.Column("cost_price", sa.Numeric(15, 2), nullable=False, server_default="0.00"),
        sa.Column("image_url", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
    )
    op.create_index("ix_models_catalog_company_id", "models_catalog", ["company_id"])

    op.create_table(
        "work_logs",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("company_id", PKBigInt, sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("member_id", PKBigInt, sa.ForeignKey("company_members.id", ondelete="CASCADE"), nullable=False),
        sa.Column("model_id", PKBigInt, sa.ForeignKey("models_catalog.id", ondelete="SET NULL"), nullable=True),
        sa.Column("stage_id", PKBigInt, sa.ForeignKey("production_stages.id", ondelete="SET NULL"), nullable=True),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("unit_rate", sa.Numeric(15, 2), nullable=False, server_default="0.00"),
        sa.Column("total_pay", sa.Numeric(15, 2), nullable=False, server_default="0.00"),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("channel_message_id", sa.BigInteger(), nullable=True),
        sa.Column("editable_until", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_work_logs_company_id", "work_logs", ["company_id"])
    op.create_index("ix_work_logs_member_id", "work_logs", ["member_id"])

    op.create_table(
        "advances",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("company_id", PKBigInt, sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("member_id", PKBigInt, sa.ForeignKey("company_members.id", ondelete="CASCADE"), nullable=False),
        sa.Column("amount", sa.Numeric(15, 2), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("given_by_id", PKBigInt, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_advances_company_id", "advances", ["company_id"])
    op.create_index("ix_advances_member_id", "advances", ["member_id"])

    op.create_table(
        "warehouse_items",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("company_id", PKBigInt, sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("unit", sa.String(32), nullable=False, server_default="dona"),
        sa.Column("quantity", sa.Numeric(15, 2), nullable=False, server_default="0.00"),
        sa.Column("min_threshold", sa.Numeric(15, 2), nullable=False, server_default="0.00"),
        sa.Column("unit_cost", sa.Numeric(15, 2), nullable=False, server_default="0.00"),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_warehouse_items_company_id", "warehouse_items", ["company_id"])

    # Modul C: Edu
    op.create_table(
        "quizzes",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("creator_id", PKBigInt, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("subject", sa.String(128), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_public", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_quizzes_creator_id", "quizzes", ["creator_id"])
    op.create_index("ix_quizzes_subject", "quizzes", ["subject"])

    op.create_table(
        "questions",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("quiz_id", PKBigInt, sa.ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=True),
        sa.Column("creator_id", PKBigInt, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("subject", sa.String(128), nullable=False),
        sa.Column("topic", sa.String(128), nullable=True),
        sa.Column("question_text", sa.Text(), nullable=False),
        sa.Column("options_json", JSONBType, nullable=False),
        sa.Column("correct_answer", sa.String(255), nullable=False),
        sa.Column("is_public", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("text_hash", sa.String(64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_questions_quiz_id", "questions", ["quiz_id"])
    op.create_index("ix_questions_creator_id", "questions", ["creator_id"])
    op.create_index("ix_questions_subject", "questions", ["subject"])
    op.create_index("ix_questions_topic", "questions", ["topic"])
    op.create_index("ix_questions_text_hash", "questions", ["text_hash"])

    op.create_table(
        "live_rooms",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("quiz_id", PKBigInt, sa.ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=False),
        sa.Column("host_id", PKBigInt, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("room_code", sa.String(16), nullable=False, unique=True),
        sa.Column("status", sa.String(32), nullable=False, server_default="waiting"),
        sa.Column("participants_json", JSONBType, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_live_rooms_quiz_id", "live_rooms", ["quiz_id"])
    op.create_index("ix_live_rooms_host_id", "live_rooms", ["host_id"])
    op.create_index("ix_live_rooms_room_code", "live_rooms", ["room_code"], unique=True)

    # Modul D: Liga
    op.create_table(
        "leagues",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("owner_id", PKBigInt, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("season", sa.String(64), nullable=False, server_default="2026"),
        sa.Column("region", sa.String(128), nullable=True),
        sa.Column("channel_id", sa.String(128), nullable=True),
        sa.Column("status", sa.String(32), nullable=False, server_default="draft"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_leagues_owner_id", "leagues", ["owner_id"])

    op.create_table(
        "league_teams",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("league_id", PKBigInt, sa.ForeignKey("leagues.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(128), nullable=False),
        sa.Column("logo_url", sa.Text(), nullable=True),
        sa.Column("played", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("won", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("drawn", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("lost", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("goals_for", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("goals_against", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("points", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_index("ix_league_teams_league_id", "league_teams", ["league_id"])

    op.create_table(
        "league_players",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("team_id", PKBigInt, sa.ForeignKey("league_teams.id", ondelete="CASCADE"), nullable=False),
        sa.Column("full_name", sa.String(255), nullable=False),
        sa.Column("shirt_number", sa.Integer(), nullable=True),
        sa.Column("goals", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("assists", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("yellow_cards", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("red_cards", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_index("ix_league_players_team_id", "league_players", ["team_id"])

    op.create_table(
        "league_matches",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("league_id", PKBigInt, sa.ForeignKey("leagues.id", ondelete="CASCADE"), nullable=False),
        sa.Column("round_number", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("home_team_id", PKBigInt, sa.ForeignKey("league_teams.id", ondelete="CASCADE"), nullable=False),
        sa.Column("away_team_id", PKBigInt, sa.ForeignKey("league_teams.id", ondelete="CASCADE"), nullable=False),
        sa.Column("home_score", sa.Integer(), nullable=True),
        sa.Column("away_score", sa.Integer(), nullable=True),
        sa.Column("match_date", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(32), nullable=False, server_default="scheduled"),
        sa.Column("scorers_json", JSONBType, nullable=False),
    )
    op.create_index("ix_league_matches_league_id", "league_matches", ["league_id"])
    op.create_index("ix_league_matches_home_team_id", "league_matches", ["home_team_id"])
    op.create_index("ix_league_matches_away_team_id", "league_matches", ["away_team_id"])


def downgrade() -> None:
    for table in [
        "league_matches",
        "league_players",
        "league_teams",
        "leagues",
        "live_rooms",
        "questions",
        "quizzes",
        "warehouse_items",
        "advances",
        "work_logs",
        "models_catalog",
        "production_stages",
        "production_templates",
        "company_members",
        "companies",
        "shop_order_items",
        "shop_orders",
        "shop_products",
        "shop_categories",
        "shops",
        "subscriptions",
        "custom_bots",
        "wallet_transactions",
        "users",
    ]:
        op.drop_table(table)
