from __future__ import annotations

import asyncio
import json
from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from api.core.redis import MISSION_PROGRESS_CHANNEL, redis_client
from api.schemas.game import AchievementView, MissionClaimResponse, MissionView


DAILY_LIMIT = 5
WEEKLY_LIMIT = 3


def _today_key() -> str:
    return date.today().isoformat()


def _week_start(d: date) -> date:
    return d - timedelta(days=d.weekday())


class MissionService:
    async def list_daily(self, db: AsyncSession, user_id: str) -> list[MissionView]:
        await self._ensure_user_set(db, user_id=user_id, reset_type="daily", limit=DAILY_LIMIT)
        return await self._fetch_user_missions(db, user_id=user_id, reset_type="daily")

    async def list_weekly(self, db: AsyncSession, user_id: str) -> list[MissionView]:
        await self._ensure_user_set(db, user_id=user_id, reset_type="weekly", limit=WEEKLY_LIMIT)
        return await self._fetch_user_missions(db, user_id=user_id, reset_type="weekly")

    async def claim(self, db: AsyncSession, user_id: str, mission_id: str) -> MissionClaimResponse:
        now = datetime.now(timezone.utc)
        async with db.begin():
            row = (
                await db.execute(
                    text(
                        """
                        SELECT
                            um.id::text AS user_mission_id,
                            um.reward_claimed,
                            um.is_completed,
                            md.reward_ftk,
                            md.reward_exp,
                            md.reward_item_id::text AS reward_item_id
                        FROM farm.user_missions um
                        JOIN farm.mission_definitions md ON md.id = um.mission_def_id
                        WHERE um.user_id = :user_id::uuid
                          AND um.mission_def_id = :mission_id::uuid
                        FOR UPDATE
                        LIMIT 1
                        """
                    ),
                    {"user_id": user_id, "mission_id": mission_id},
                )
            ).mappings().first()
            if not row:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mission not found")
            if not bool(row["is_completed"]):
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Mission not completed")

            if bool(row["reward_claimed"]):
                # Idempotent behavior
                return MissionClaimResponse(
                    ftk_earned=0.0,
                    exp_earned=0,
                    item_earned_if_any=row["reward_item_id"],
                    new_level_if_leveled_up=None,
                )

            wallet = (
                await db.execute(
                    text(
                        """
                        SELECT ftk_balance, exp_points, level
                        FROM farm.game_wallets
                        WHERE user_id = :user_id::uuid
                        FOR UPDATE
                        LIMIT 1
                        """
                    ),
                    {"user_id": user_id},
                )
            ).mappings().first()
            if not wallet:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wallet not found")

            reward_ftk = float(row["reward_ftk"] or 0)
            reward_exp = int(row["reward_exp"] or 0)
            reward_item_id = row["reward_item_id"]

            old_balance = float(wallet["ftk_balance"])
            old_exp = int(wallet["exp_points"])
            old_level = int(wallet["level"])
            new_balance = old_balance + reward_ftk
            new_exp = old_exp + reward_exp
            # Simple leveling rule: every 100 exp = +1 level
            new_level = max(old_level, 1 + (new_exp // 100))

            await db.execute(
                text(
                    """
                    UPDATE farm.game_wallets
                    SET ftk_balance = :new_balance,
                        exp_points = :new_exp,
                        level = :new_level
                    WHERE user_id = :user_id::uuid
                    """
                ),
                {
                    "user_id": user_id,
                    "new_balance": new_balance,
                    "new_exp": new_exp,
                    "new_level": new_level,
                },
            )
            await db.execute(
                text(
                    """
                    UPDATE farm.user_missions
                    SET reward_claimed = true,
                        completed_at = COALESCE(completed_at, :now)
                    WHERE user_id = :user_id::uuid
                      AND mission_def_id = :mission_id::uuid
                    """
                ),
                {"user_id": user_id, "mission_id": mission_id, "now": now},
            )
            if reward_item_id:
                await self._add_user_item(db, user_id=user_id, item_def_id=reward_item_id, quantity=1, source_type="mission_reward")

            await db.execute(
                text(
                    """
                    INSERT INTO farm.ftk_transactions (
                        id, user_id, amount, tx_type, reference_id, reference_type,
                        balance_before, balance_after, created_at, notes
                    ) VALUES (
                        gen_random_uuid(), :user_id::uuid, :amount, 'earn',
                        :reference_id::uuid, 'mission_claim',
                        :before, :after, :created_at, :notes
                    )
                    """
                ),
                {
                    "user_id": user_id,
                    "amount": reward_ftk,
                    "reference_id": mission_id,
                    "before": old_balance,
                    "after": new_balance,
                    "created_at": now,
                    "notes": json.dumps({"reward_exp": reward_exp}, separators=(",", ":")),
                },
            )

        return MissionClaimResponse(
            ftk_earned=reward_ftk,
            exp_earned=reward_exp,
            item_earned_if_any=reward_item_id,
            new_level_if_leveled_up=new_level if new_level > old_level else None,
        )

    async def achievements(self, db: AsyncSession, user_id: str) -> list[AchievementView]:
        rows = (
            await db.execute(
                text(
                    """
                    SELECT
                        ad.id::text AS achievement_id,
                        ad.name,
                        ad.description,
                        ad.condition_type,
                        ad.condition_value,
                        ad.reward_ftk,
                        ad.reward_exp,
                        ad.badge_image_url,
                        ua.earned_at
                    FROM farm.achievement_definitions ad
                    LEFT JOIN farm.user_achievements ua
                      ON ua.achievement_def_id = ad.id
                     AND ua.user_id = :user_id::uuid
                    ORDER BY ad.name ASC
                    """
                ),
                {"user_id": user_id},
            )
        ).mappings().all()
        return [
            AchievementView(
                achievement_id=r["achievement_id"],
                name=r["name"],
                description=r["description"],
                condition_type=r["condition_type"],
                condition_value=int(r["condition_value"]),
                reward_ftk=float(r["reward_ftk"] or 0),
                reward_exp=int(r["reward_exp"] or 0),
                badge_image_url=r["badge_image_url"],
                is_earned=r["earned_at"] is not None,
                earned_at=r["earned_at"].isoformat() if r["earned_at"] else None,
            )
            for r in rows
        ]

    async def apply_progress_update(self, db: AsyncSession, user_id: str, event_type: str, value: int) -> None:
        if value <= 0:
            return
        now = datetime.now(timezone.utc)
        async with db.begin():
            # Progress all missions mapped by mission_type == event_type and not claimed.
            rows = (
                await db.execute(
                    text(
                        """
                        SELECT
                            um.id::text AS user_mission_id,
                            um.progress,
                            um.is_completed,
                            um.reward_claimed,
                            md.target_value
                        FROM farm.user_missions um
                        JOIN farm.mission_definitions md ON md.id = um.mission_def_id
                        WHERE um.user_id = :user_id::uuid
                          AND md.mission_type = :event_type
                          AND um.reward_claimed = false
                        FOR UPDATE
                        """
                    ),
                    {"user_id": user_id, "event_type": event_type},
                )
            ).mappings().all()

            for r in rows:
                if bool(r["reward_claimed"]):
                    continue
                current = int(r["progress"] or 0)
                target = int(r["target_value"])
                new_progress = min(target, current + value)
                is_completed = new_progress >= target
                await db.execute(
                    text(
                        """
                        UPDATE farm.user_missions
                        SET progress = :progress,
                            is_completed = :is_completed,
                            completed_at = CASE
                                WHEN :is_completed THEN COALESCE(completed_at, :now)
                                ELSE completed_at
                            END
                        WHERE id = :id::uuid
                        """
                    ),
                    {"progress": new_progress, "is_completed": is_completed, "now": now, "id": r["user_mission_id"]},
                )

    async def publish_progress_update(self, user_id: str, event_type: str, value: int) -> None:
        payload = {"user_id": user_id, "event_type": event_type, "value": value}
        await redis_client.publish(MISSION_PROGRESS_CHANNEL, json.dumps(payload, separators=(",", ":")))

    async def run_progress_subscriber(self, session_factory: async_sessionmaker[AsyncSession]) -> None:
        pubsub = redis_client.pubsub()
        await pubsub.subscribe(MISSION_PROGRESS_CHANNEL)
        try:
            while True:
                message = await pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
                if not message:
                    await asyncio.sleep(0.05)
                    continue
                data = message.get("data")
                if not data:
                    continue
                try:
                    payload = json.loads(data)
                    user_id = payload["user_id"]
                    event_type = payload["event_type"]
                    value = int(payload.get("value", 1))
                except Exception:
                    continue

                async with session_factory() as session:
                    try:
                        await self.apply_progress_update(session, user_id=user_id, event_type=event_type, value=value)
                    except Exception:
                        await session.rollback()
        finally:
            await pubsub.unsubscribe(MISSION_PROGRESS_CHANNEL)
            await pubsub.aclose()

    async def _ensure_user_set(self, db: AsyncSession, *, user_id: str, reset_type: str, limit: int) -> None:
        today = date.today()
        if reset_type == "daily":
            period_key = f"missions:period:{user_id}:daily:{today.isoformat()}"
            ttl = 60 * 60 * 24 * 2
        else:
            ws = _week_start(today)
            period_key = f"missions:period:{user_id}:weekly:{ws.isoformat()}"
            ttl = 60 * 60 * 24 * 10

        if await redis_client.exists(period_key):
            return

        async with db.begin():
            defs = (
                await db.execute(
                    text(
                        """
                        SELECT id::text AS id
                        FROM farm.mission_definitions
                        WHERE reset_type = :reset_type
                        ORDER BY random()
                        LIMIT :limit
                        """
                    ),
                    {"reset_type": reset_type, "limit": limit},
                )
            ).mappings().all()
            for d in defs:
                await db.execute(
                    text(
                        """
                        INSERT INTO farm.user_missions (
                            id, user_id, mission_def_id, progress,
                            is_completed, completed_at, reward_claimed
                        )
                        VALUES (
                            gen_random_uuid(), :user_id::uuid, :mission_def_id::uuid, 0, false, NULL, false
                        )
                        ON CONFLICT ON CONSTRAINT uq_user_missions_user_mission DO NOTHING
                        """
                    ),
                    {"user_id": user_id, "mission_def_id": d["id"]},
                )

        await redis_client.set(period_key, "1", ex=ttl)

    async def _fetch_user_missions(self, db: AsyncSession, *, user_id: str, reset_type: str) -> list[MissionView]:
        rows = (
            await db.execute(
                text(
                    """
                    SELECT
                        md.id::text AS mission_id,
                        md.name,
                        md.description,
                        md.target_value,
                        um.progress,
                        md.reward_ftk,
                        md.reward_exp,
                        um.is_completed,
                        um.reward_claimed
                    FROM farm.user_missions um
                    JOIN farm.mission_definitions md ON md.id = um.mission_def_id
                    WHERE um.user_id = :user_id::uuid
                      AND md.reset_type = :reset_type
                    ORDER BY md.level_required ASC, md.name ASC
                    """
                ),
                {"user_id": user_id, "reset_type": reset_type},
            )
        ).mappings().all()
        return [
            MissionView(
                mission_id=r["mission_id"],
                name=r["name"],
                description=r["description"],
                target=int(r["target_value"]),
                current_progress=int(r["progress"] or 0),
                reward_ftk=float(r["reward_ftk"] or 0),
                reward_exp=int(r["reward_exp"] or 0),
                is_completed=bool(r["is_completed"]),
                reward_claimed=bool(r["reward_claimed"]),
            )
            for r in rows
        ]

    async def _add_user_item(self, db: AsyncSession, *, user_id: str, item_def_id: str, quantity: int, source_type: str) -> None:
        row = (
            await db.execute(
                text(
                    """
                    SELECT id::text AS id, quantity
                    FROM farm.user_items
                    WHERE user_id = :user_id::uuid
                      AND item_def_id = :item_def_id::uuid
                    FOR UPDATE
                    LIMIT 1
                    """
                ),
                {"user_id": user_id, "item_def_id": item_def_id},
            )
        ).mappings().first()
        if row:
            await db.execute(
                text("UPDATE farm.user_items SET quantity = :q WHERE id = :id::uuid"),
                {"q": int(row["quantity"]) + quantity, "id": row["id"]},
            )
        else:
            await db.execute(
                text(
                    """
                    INSERT INTO farm.user_items (
                        id, user_id, item_def_id, quantity, acquired_at, source_type, is_listed_market
                    ) VALUES (
                        gen_random_uuid(), :user_id::uuid, :item_def_id::uuid, :quantity, now(), :source_type, false
                    )
                    """
                ),
                {"user_id": user_id, "item_def_id": item_def_id, "quantity": quantity, "source_type": source_type},
            )

