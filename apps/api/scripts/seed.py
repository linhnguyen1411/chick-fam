from __future__ import annotations

import asyncio
from datetime import datetime, timezone

from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from api.core.config import settings


async def main() -> None:
    engine = create_async_engine(settings.database_url, future=True)
    async with engine.begin() as conn:
        now = datetime.now(timezone.utc)
        await conn.execute(
            text(
                """
                INSERT INTO farm.item_definitions (
                    id, name, rarity, category, effect_type, effect_value,
                    max_supply, current_supply, price_ftk, image_url, metadata_json
                )
                VALUES
                    (gen_random_uuid(), 'Starter Feed', 'common', 'food', 'stamina', 5, NULL, 1000, 25, NULL, '{}'::jsonb),
                    (gen_random_uuid(), 'Premium Coop Skin', 'legendary', 'item', 'cosmetic', 1, NULL, 10, 500, NULL, '{}'::jsonb)
                ON CONFLICT DO NOTHING
                """
            )
        )
        await conn.execute(
            text(
                """
                INSERT INTO farm.mission_definitions (
                    id, name, description, mission_type, target_value,
                    reward_ftk, reward_exp, reward_item_id, reset_type, level_required
                )
                VALUES
                    (gen_random_uuid(), 'Feed chickens', 'Feed 3 chickens today', 'chicken_fed', 3, 20, 10, NULL, 'daily', 1),
                    (gen_random_uuid(), 'Sell in market', 'Sell 2 items this week', 'market_sold', 2, 80, 30, NULL, 'weekly', 1)
                ON CONFLICT DO NOTHING
                """
            )
        )
        print(f"[seed] done at {now.isoformat()}")
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())

