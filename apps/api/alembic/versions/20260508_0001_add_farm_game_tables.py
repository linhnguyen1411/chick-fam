"""add farm game economy and progression tables

Revision ID: 20260508_0001
Revises:
Create Date: 2026-05-08
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "20260508_0001"
down_revision: str | None = None
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None

SCHEMA_NAME = "farm"


def upgrade() -> None:
    op.execute('CREATE EXTENSION IF NOT EXISTS "pgcrypto";')

    op.create_table(
        "game_wallets",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("ftk_balance", sa.Numeric(20, 4), nullable=False, server_default=sa.text("0")),
        sa.Column("exp_points", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("level", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["user_id"], [f"{SCHEMA_NAME}.users.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("user_id", name="uq_game_wallets_user_id"),
        schema=SCHEMA_NAME,
    )

    op.create_table(
        "item_definitions",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("rarity", sa.String(length=32), nullable=False),
        sa.Column("category", sa.String(length=64), nullable=False),
        sa.Column("effect_type", sa.String(length=64), nullable=False),
        sa.Column("effect_value", sa.Numeric(20, 4), nullable=False, server_default=sa.text("0")),
        sa.Column("max_supply", sa.BigInteger(), nullable=True),
        sa.Column("current_supply", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("price_ftk", sa.Numeric(20, 4), nullable=False, server_default=sa.text("0")),
        sa.Column("image_url", sa.Text(), nullable=True),
        sa.Column("metadata_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        schema=SCHEMA_NAME,
    )

    op.create_table(
        "user_items",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("item_def_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column("acquired_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("source_type", sa.String(length=48), nullable=False),
        sa.Column("is_listed_market", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.ForeignKeyConstraint(["user_id"], [f"{SCHEMA_NAME}.users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["item_def_id"], [f"{SCHEMA_NAME}.item_definitions.id"], ondelete="RESTRICT"),
        schema=SCHEMA_NAME,
    )

    op.create_table(
        "gacha_pulls",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("gacha_type", sa.String(length=48), nullable=False),
        sa.Column("cost_ftk", sa.Numeric(20, 4), nullable=False),
        sa.Column("item_received_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("pulled_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("tx_hash", sa.String(length=120), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], [f"{SCHEMA_NAME}.users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["item_received_id"],
            [f"{SCHEMA_NAME}.item_definitions.id"],
            ondelete="SET NULL",
        ),
        schema=SCHEMA_NAME,
    )

    op.create_table(
        "market_listings",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("seller_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("item_def_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("nft_token_id", sa.String(length=120), nullable=True),
        sa.Column("listing_type", sa.String(length=32), nullable=False),
        sa.Column("price_ftk", sa.Numeric(20, 4), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column("status", sa.String(length=32), nullable=False, server_default=sa.text("'active'")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["seller_user_id"], [f"{SCHEMA_NAME}.users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["item_def_id"], [f"{SCHEMA_NAME}.item_definitions.id"], ondelete="RESTRICT"),
        schema=SCHEMA_NAME,
    )

    op.create_table(
        "market_transactions",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("listing_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("buyer_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("seller_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("price_ftk", sa.Numeric(20, 4), nullable=False),
        sa.Column("fee_ftk", sa.Numeric(20, 4), nullable=False, server_default=sa.text("0")),
        sa.Column("burned_ftk", sa.Numeric(20, 4), nullable=False, server_default=sa.text("0")),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("tx_hash", sa.String(length=120), nullable=True),
        sa.ForeignKeyConstraint(["listing_id"], [f"{SCHEMA_NAME}.market_listings.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["buyer_user_id"], [f"{SCHEMA_NAME}.users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["seller_user_id"], [f"{SCHEMA_NAME}.users.id"], ondelete="CASCADE"),
        schema=SCHEMA_NAME,
    )

    op.create_table(
        "mission_definitions",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("mission_type", sa.String(length=48), nullable=False),
        sa.Column("target_value", sa.BigInteger(), nullable=False),
        sa.Column("reward_ftk", sa.Numeric(20, 4), nullable=False, server_default=sa.text("0")),
        sa.Column("reward_exp", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("reward_item_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("reset_type", sa.String(length=32), nullable=False),
        sa.Column("level_required", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.ForeignKeyConstraint(
            ["reward_item_id"],
            [f"{SCHEMA_NAME}.item_definitions.id"],
            ondelete="SET NULL",
        ),
        schema=SCHEMA_NAME,
    )

    op.create_table(
        "user_missions",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("mission_def_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("progress", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("is_completed", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reward_claimed", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.ForeignKeyConstraint(["user_id"], [f"{SCHEMA_NAME}.users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["mission_def_id"],
            [f"{SCHEMA_NAME}.mission_definitions.id"],
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint("user_id", "mission_def_id", name="uq_user_missions_user_mission"),
        schema=SCHEMA_NAME,
    )

    op.create_table(
        "achievement_definitions",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("condition_type", sa.String(length=64), nullable=False),
        sa.Column("condition_value", sa.BigInteger(), nullable=False),
        sa.Column("reward_ftk", sa.Numeric(20, 4), nullable=False, server_default=sa.text("0")),
        sa.Column("reward_exp", sa.BigInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("badge_image_url", sa.Text(), nullable=True),
        schema=SCHEMA_NAME,
    )

    op.create_table(
        "user_achievements",
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("achievement_def_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("earned_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("tx_hash", sa.String(length=120), nullable=True),
        sa.PrimaryKeyConstraint("user_id", "achievement_def_id", name="pk_user_achievements"),
        sa.ForeignKeyConstraint(["user_id"], [f"{SCHEMA_NAME}.users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["achievement_def_id"],
            [f"{SCHEMA_NAME}.achievement_definitions.id"],
            ondelete="CASCADE",
        ),
        schema=SCHEMA_NAME,
    )

    op.create_table(
        "user_streaks",
        sa.Column("user_id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("current_streak", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("longest_streak", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("last_login_date", sa.Date(), nullable=True),
        sa.Column("streak_multiplier", sa.Numeric(10, 4), nullable=False, server_default=sa.text("1.0000")),
        sa.ForeignKeyConstraint(["user_id"], [f"{SCHEMA_NAME}.users.id"], ondelete="CASCADE"),
        schema=SCHEMA_NAME,
    )

    op.create_table(
        "ftk_transactions",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("amount", sa.Numeric(20, 4), nullable=False),
        sa.Column("tx_type", sa.String(length=48), nullable=False),
        sa.Column("reference_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("reference_type", sa.String(length=64), nullable=True),
        sa.Column("balance_before", sa.Numeric(20, 4), nullable=False),
        sa.Column("balance_after", sa.Numeric(20, 4), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], [f"{SCHEMA_NAME}.users.id"], ondelete="CASCADE"),
        schema=SCHEMA_NAME,
    )

    # User-centric lookup indexes
    op.create_index("ix_game_wallets_user_id", "game_wallets", ["user_id"], schema=SCHEMA_NAME)
    op.create_index("ix_user_items_user_id", "user_items", ["user_id"], schema=SCHEMA_NAME)
    op.create_index("ix_gacha_pulls_user_id", "gacha_pulls", ["user_id"], schema=SCHEMA_NAME)
    op.create_index("ix_user_missions_user_id", "user_missions", ["user_id"], schema=SCHEMA_NAME)
    op.create_index("ix_ftk_transactions_user_id", "ftk_transactions", ["user_id"], schema=SCHEMA_NAME)
    op.create_index(
        "ix_ftk_transactions_user_created_at",
        "ftk_transactions",
        ["user_id", "created_at"],
        schema=SCHEMA_NAME,
    )

    # Marketplace query indexes
    op.create_index(
        "ix_market_listings_status_price_created",
        "market_listings",
        ["status", "price_ftk", "created_at"],
        schema=SCHEMA_NAME,
    )
    op.create_index(
        "ix_market_listings_item_status",
        "market_listings",
        ["item_def_id", "status"],
        schema=SCHEMA_NAME,
    )
    op.create_index(
        "ix_market_listings_seller_status",
        "market_listings",
        ["seller_user_id", "status"],
        schema=SCHEMA_NAME,
    )
    op.create_index(
        "ix_market_transactions_listing_id",
        "market_transactions",
        ["listing_id"],
        schema=SCHEMA_NAME,
    )
    op.create_index(
        "ix_market_transactions_buyer_user_id",
        "market_transactions",
        ["buyer_user_id"],
        schema=SCHEMA_NAME,
    )
    op.create_index(
        "ix_market_transactions_seller_user_id",
        "market_transactions",
        ["seller_user_id"],
        schema=SCHEMA_NAME,
    )

    # Leaderboard-oriented indexes
    op.create_index(
        "ix_game_wallets_level_exp_balance",
        "game_wallets",
        ["level", "exp_points", "ftk_balance"],
        schema=SCHEMA_NAME,
    )
    op.create_index(
        "ix_user_streaks_longest_current",
        "user_streaks",
        ["longest_streak", "current_streak"],
        schema=SCHEMA_NAME,
    )


def downgrade() -> None:
    op.drop_index("ix_user_streaks_longest_current", table_name="user_streaks", schema=SCHEMA_NAME)
    op.drop_index("ix_game_wallets_level_exp_balance", table_name="game_wallets", schema=SCHEMA_NAME)

    op.drop_index(
        "ix_market_transactions_seller_user_id",
        table_name="market_transactions",
        schema=SCHEMA_NAME,
    )
    op.drop_index(
        "ix_market_transactions_buyer_user_id",
        table_name="market_transactions",
        schema=SCHEMA_NAME,
    )
    op.drop_index("ix_market_transactions_listing_id", table_name="market_transactions", schema=SCHEMA_NAME)
    op.drop_index("ix_market_listings_seller_status", table_name="market_listings", schema=SCHEMA_NAME)
    op.drop_index("ix_market_listings_item_status", table_name="market_listings", schema=SCHEMA_NAME)
    op.drop_index(
        "ix_market_listings_status_price_created",
        table_name="market_listings",
        schema=SCHEMA_NAME,
    )

    op.drop_index(
        "ix_ftk_transactions_user_created_at",
        table_name="ftk_transactions",
        schema=SCHEMA_NAME,
    )
    op.drop_index("ix_ftk_transactions_user_id", table_name="ftk_transactions", schema=SCHEMA_NAME)
    op.drop_index("ix_user_missions_user_id", table_name="user_missions", schema=SCHEMA_NAME)
    op.drop_index("ix_gacha_pulls_user_id", table_name="gacha_pulls", schema=SCHEMA_NAME)
    op.drop_index("ix_user_items_user_id", table_name="user_items", schema=SCHEMA_NAME)
    op.drop_index("ix_game_wallets_user_id", table_name="game_wallets", schema=SCHEMA_NAME)

    op.drop_table("ftk_transactions", schema=SCHEMA_NAME)
    op.drop_table("user_streaks", schema=SCHEMA_NAME)
    op.drop_table("user_achievements", schema=SCHEMA_NAME)
    op.drop_table("achievement_definitions", schema=SCHEMA_NAME)
    op.drop_table("user_missions", schema=SCHEMA_NAME)
    op.drop_table("mission_definitions", schema=SCHEMA_NAME)
    op.drop_table("market_transactions", schema=SCHEMA_NAME)
    op.drop_table("market_listings", schema=SCHEMA_NAME)
    op.drop_table("gacha_pulls", schema=SCHEMA_NAME)
    op.drop_table("user_items", schema=SCHEMA_NAME)
    op.drop_table("item_definitions", schema=SCHEMA_NAME)
    op.drop_table("game_wallets", schema=SCHEMA_NAME)
