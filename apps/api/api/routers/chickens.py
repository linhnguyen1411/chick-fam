import json
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Path, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from api.core.config import settings
from api.core.database import get_db
from api.core.mqtt import mqtt_publish
from api.core.redis import enforce_user_rate_limit, redis_client
from api.core.security import create_token, get_current_user
from api.schemas.common import APIResponse, ok
from api.schemas.game import (
    ChickenDetail,
    ChickenLeaderboardItem,
    ChickenSummary,
    FeedResponse,
    LivestreamTokenData,
)


router = APIRouter(prefix="/chickens", tags=["chickens"])

TX_FTK_EARN = 15.0
EXP_EARN = 10

TIER_ORDER = ["Bronze", "Silver", "Gold", "Platinum", "Diamond", "Legend"]  # adjust if your tier names differ


def _tier_allows_feed(nft_tier: Any) -> bool:
    if nft_tier is None:
        return False
    if isinstance(nft_tier, str):
        normalized = nft_tier.strip().title()
        if normalized not in TIER_ORDER:
            return False
        return TIER_ORDER.index(normalized) >= TIER_ORDER.index("Silver")
    if isinstance(nft_tier, int):
        # Best-effort: treat 0=Bronze, 1=Silver, ...
        return nft_tier >= 1
    return False


def _serialize_db_value(value: Any) -> Any:
    # Make sure output is JSON-serializable for APIResponse.
    if value is None:
        return None
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.isoformat()
    return value


async def _is_owner(db: AsyncSession, user_id: str, chicken_id: str) -> bool:
    row = (
        await db.execute(
            text(
                """
                SELECT 1
                FROM farm.chickens
                WHERE id = :chicken_id::uuid
                  AND user_id = :user_id::uuid
                LIMIT 1
                """
            ),
            {"user_id": user_id, "chicken_id": chicken_id},
        )
    ).mappings().first()
    return row is not None


async def _get_customer_subscription_exists(db: AsyncSession, user_id: str) -> bool:
    # Optional feature: subscription table may vary; keep as best-effort query.
    row = (
        await db.execute(
            text(
                """
                SELECT 1
                FROM farm.subscriptions
                WHERE user_id = :user_id::uuid
                  AND status = 'active'
                LIMIT 1
                """
            ),
            {"user_id": user_id},
        )
    ).mappings().first()
    return row is not None


async def _fetch_chicken_summary(db: AsyncSession, user_id: str, chicken_id: str | None = None) -> list[dict[str, Any]]:
    where = "AND c.user_id = :user_id::uuid"
    params: dict[str, Any] = {"user_id": user_id}
    if chicken_id is not None:
        where += " AND c.id = :chicken_id::uuid"
        params["chicken_id"] = chicken_id

    rows = (
        await db.execute(
            text(
                f"""
                SELECT
                    c.id::text AS id,
                    c.nft_token_id,
                    c.name,
                    c.health_score,
                    c.weight_kg,
                    c.age_days,
                    c.zone,
                    c.status,
                    c.nft_tier,
                    c.live_cam_url,
                    c.last_fed_at,
                    c.steps_today,
                    c.owner_since
                FROM farm.chickens c
                WHERE 1=1
                    {where}
                ORDER BY c.created_at DESC NULLS LAST
                """
            ),
            params,
        )
    ).mappings().all()
    return [dict(r) for r in rows]


async def _fetch_chicken_detail(db: AsyncSession, user_id: str, chicken_id: str) -> ChickenDetail:
    # 1) summary
    summary_rows = await _fetch_chicken_summary(db, user_id=user_id, chicken_id=chicken_id)
    if not summary_rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chicken not found")

    summary_row = summary_rows[0]
    summary = ChickenSummary(**{k: _serialize_db_value(v) for k, v in summary_row.items()})

    # 2) history 30 days
    since = datetime.now(timezone.utc) - timedelta(days=30)
    history_rows = (
        await db.execute(
            text(
                """
                SELECT
                    id::text AS id,
                    chicken_id::text AS chicken_id,
                    action_type,
                    fed_at,
                    amount_ftk,
                    exp_points,
                    meta_json,
                    created_at
                FROM farm.chicken_logs
                WHERE chicken_id = :chicken_id::uuid
                  AND created_at >= :since
                ORDER BY created_at DESC
                """
            ),
            {"chicken_id": chicken_id, "since": since},
        )
    ).mappings().all()

    history_30d = [
        {
            **{k: _serialize_db_value(v) for k, v in row.items()},
        }
        for row in history_rows
    ]

    # 3) badges (best-effort)
    badges_rows = (
        await db.execute(
            text(
                """
                SELECT
                    badge_code,
                    earned_at
                FROM farm.user_chicken_badges
                WHERE user_id = :user_id::uuid
                  AND chicken_id = :chicken_id::uuid
                ORDER BY earned_at DESC
                """
            ),
            {"user_id": user_id, "chicken_id": chicken_id},
        )
    ).mappings().all()
    achievement_badges = [dict(r) for r in badges_rows]

    # 4) feeding schedule (best-effort)
    schedule_row = (
        await db.execute(
            text(
                """
                SELECT *
                FROM farm.feeding_schedule
                WHERE chicken_id = :chicken_id::uuid
                LIMIT 1
                """
            ),
            {"chicken_id": chicken_id},
        )
    ).mappings().first()
    feeding_schedule = dict(schedule_row) if schedule_row else None
    if feeding_schedule is not None:
        feeding_schedule = {k: _serialize_db_value(v) for k, v in feeding_schedule.items()}

    # 5) blockchain metadata url (best-effort)
    blockchain_metadata_url = None
    meta_row = (
        await db.execute(
            text(
                """
                SELECT live_cam_url, blockchain_metadata_url
                FROM farm.chickens
                WHERE id = :chicken_id::uuid
                LIMIT 1
                """
            ),
            {"chicken_id": chicken_id},
        )
    ).mappings().first()
    if meta_row:
        blockchain_metadata_url = meta_row.get("blockchain_metadata_url")

    return ChickenDetail(
        summary=summary,
        history_30d=history_30d,
        achievement_badges=achievement_badges,
        feeding_schedule=feeding_schedule,
        blockchain_metadata_url=blockchain_metadata_url,
    )


@router.get("", response_model=APIResponse[list[ChickenSummary]])
async def list_chickens(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> APIResponse[list[ChickenSummary]]:
    user_id = current_user["id"]
    await enforce_user_rate_limit(user_id)

    rows = await _fetch_chicken_summary(db, user_id=user_id)
    data = [ChickenSummary(**{k: _serialize_db_value(v) for k, v in row.items()}) for row in rows]
    return ok(data)


@router.get(
    "/{chicken_id}",
    response_model=APIResponse[ChickenDetail],
)
async def chicken_detail(
    chicken_id: str = Path(...),
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> APIResponse[ChickenDetail]:
    user_id = current_user["id"]
    await enforce_user_rate_limit(user_id)

    UUID(chicken_id)  # validate uuid shape early
    detail = await _fetch_chicken_detail(db, user_id=user_id, chicken_id=chicken_id)
    return ok(detail)


@router.post(
    "/{chicken_id}/feed",
    response_model=APIResponse[FeedResponse],
)
async def feed_chicken(
    chicken_id: str = Path(...),
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> APIResponse[FeedResponse]:
    user_id = current_user["id"]
    await enforce_user_rate_limit(user_id)
    UUID(chicken_id)

    now = datetime.now(timezone.utc)
    today = now.date()

    async with db.begin():
        # Lock chicken + wallet to avoid race in quotas and rewards.
        chicken_row = (
            await db.execute(
                text(
                    """
                    SELECT *
                    FROM farm.chickens
                    WHERE id = :chicken_id::uuid
                      AND user_id = :user_id::uuid
                    FOR UPDATE
                    """
                ),
                {"chicken_id": chicken_id, "user_id": user_id},
            )
        ).mappings().first()
        if not chicken_row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chicken not found or not owned")

        nft_tier = chicken_row.get("nft_tier")
        if not _tier_allows_feed(nft_tier):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Chicken tier too low to feed")

        # Daily quota check
        daily_quota_row = (
            await db.execute(
                text(
                    """
                    SELECT
                        COALESCE(fs.daily_quota, fs.max_feeds_per_day, 3) AS daily_quota
                    FROM farm.feeding_schedule fs
                    WHERE fs.chicken_id = :chicken_id::uuid
                    LIMIT 1
                    """
                ),
                {"chicken_id": chicken_id},
            )
        ).mappings().first()
        daily_quota = int(daily_quota_row["daily_quota"]) if daily_quota_row and daily_quota_row.get("daily_quota") is not None else 3

        feed_count_today = (
            await db.execute(
                text(
                    """
                    SELECT COUNT(*) AS cnt
                    FROM farm.chicken_logs
                    WHERE chicken_id = :chicken_id::uuid
                      AND action_type = 'feed'
                      AND created_at >= date_trunc('day', :now)
                      AND created_at < (date_trunc('day', :now) + interval '1 day')
                    """
                ),
                {"chicken_id": chicken_id, "now": now},
            )
        ).mappings().first()
        feed_count_today_int = int(feed_count_today["cnt"] or 0)

        if feed_count_today_int >= daily_quota:
            raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Daily feed quota reached")

        # Also respect "still in the day": ensure last_fed_at is today or interval allows (best-effort).
        last_fed_at = chicken_row.get("last_fed_at")
        if isinstance(last_fed_at, datetime) and last_fed_at.date() == today:
            min_interval_seconds_row = (
                await db.execute(
                    text(
                        """
                        SELECT COALESCE(fs.min_interval_seconds, 0) AS min_interval_seconds
                        FROM farm.feeding_schedule fs
                        WHERE fs.chicken_id = :chicken_id::uuid
                        LIMIT 1
                        """
                    ),
                    {"chicken_id": chicken_id},
                )
            ).mappings().first()
            min_interval_seconds = int(min_interval_seconds_row["min_interval_seconds"] or 0) if min_interval_seconds_row else 0
            if min_interval_seconds > 0 and now < last_fed_at + timedelta(seconds=min_interval_seconds):
                next_feed_at = (last_fed_at + timedelta(seconds=min_interval_seconds)).isoformat()
                return ok(
                    FeedResponse(
                        ftk_earned=0.0,
                        next_feed_available_at=next_feed_at,
                    )
                )

        # Lock wallet row
        wallet_row = (
            await db.execute(
                text(
                    """
                    SELECT *
                    FROM farm.game_wallets
                    WHERE user_id = :user_id::uuid
                    FOR UPDATE
                    """
                ),
                {"user_id": user_id},
            )
        ).mappings().first()
        if not wallet_row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wallet not found")

        balance_before = float(wallet_row.get("ftk_balance") or 0)
        exp_before = int(wallet_row.get("exp_points") or 0)

        balance_after = balance_before + TX_FTK_EARN
        exp_after = exp_before + EXP_EARN

        # Update wallet + chicken + logs + audit FTK transaction.
        await db.execute(
            text(
                """
                UPDATE farm.game_wallets
                SET ftk_balance = :balance_after,
                    exp_points = :exp_after
                WHERE user_id = :user_id::uuid
                """
            ),
            {"balance_after": balance_after, "exp_after": exp_after, "user_id": user_id},
        )

        await db.execute(
            text(
                """
                UPDATE farm.chickens
                SET last_fed_at = :now,
                    steps_today = COALESCE(steps_today, 0) + 1
                WHERE id = :chicken_id::uuid
                  AND user_id = :user_id::uuid
                """
            ),
            {"now": now, "chicken_id": chicken_id, "user_id": user_id},
        )

        feed_log_id = None
        try:
            feed_log_id = str(chicken_row.get("feed_log_id"))  # best-effort, likely not present
        except Exception:
            feed_log_id = None
        if not feed_log_id:
            # Use gen_random_uuid() to keep SQL-only.
            pass

        await db.execute(
            text(
                """
                INSERT INTO farm.chicken_logs (
                    id, chicken_id, user_id, action_type, created_at, amount_ftk, exp_points
                )
                VALUES (
                    gen_random_uuid(),
                    :chicken_id::uuid,
                    :user_id::uuid,
                    'feed',
                    :now,
                    :ftk,
                    :exp
                )
                """
            ),
            {"chicken_id": chicken_id, "user_id": user_id, "now": now, "ftk": TX_FTK_EARN, "exp": EXP_EARN},
        )

        # Audit trail for FTK changes
        await db.execute(
            text(
                """
                INSERT INTO farm.ftk_transactions (
                    id, user_id, amount, tx_type, reference_id, reference_type,
                    balance_before, balance_after, created_at, notes
                )
                VALUES (
                    gen_random_uuid(),
                    :user_id::uuid,
                    :amount,
                    'earn',
                    :reference_id::uuid,
                    :reference_type,
                    :balance_before,
                    :balance_after,
                    :now,
                    :notes
                )
                """
            ),
            {
                "user_id": user_id,
                "amount": TX_FTK_EARN,
                "reference_id": chicken_id,
                "reference_type": "chicken_feed",
                "balance_before": balance_before,
                "balance_after": balance_after,
                "now": now,
                "notes": f"Feed chicken {chicken_id}",
            },
        )

        # Next feed availability (best-effort)
        next_feed_available_at = now
        next_feed_interval_row = (
            await db.execute(
                text(
                    """
                    SELECT COALESCE(fs.feed_cooldown_seconds, fs.min_interval_seconds, 0) AS cooldown
                    FROM farm.feeding_schedule fs
                    WHERE fs.chicken_id = :chicken_id::uuid
                    LIMIT 1
                    """
                ),
                {"chicken_id": chicken_id},
            )
        ).mappings().first()
        cooldown = int(next_feed_interval_row["cooldown"] or 0) if next_feed_interval_row else 0
        if cooldown > 0:
            next_feed_available_at = now + timedelta(seconds=cooldown)

    # MQTT publish outside transaction so DB lock is released quickly.
    chip_id = chicken_row.get("chip_id") or str(chicken_row.get("id"))
    await mqtt_publish(
        topic=f"{settings.mqtt_feed_base_topic}/{chip_id}/feed",
        payload={
            "chicken_id": chicken_id,
            "user_id": user_id,
            "feed_at": now.isoformat(),
            "ftk_reward": TX_FTK_EARN,
        },
    )

    return ok(
        FeedResponse(
            ftk_earned=TX_FTK_EARN,
            next_feed_available_at=next_feed_available_at.isoformat(),
        )
    )


@router.get(
    "/{chicken_id}/livestream-token",
    response_model=APIResponse[LivestreamTokenData],
)
async def livestream_token(
    chicken_id: str = Path(...),
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> APIResponse[LivestreamTokenData]:
    # Auth required by requirement: owner OR has subscription.
    user_id = current_user["id"]
    await enforce_user_rate_limit(user_id)
    UUID(chicken_id)

    is_owner = await _is_owner(db, user_id=user_id, chicken_id=chicken_id)
    if not is_owner:
        has_sub = await _get_customer_subscription_exists(db, user_id=user_id)
        if not has_sub:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not allowed to view livestream")

    # Token expires in 1 hour
    token = create_token(
        subject=user_id,
        token_type="stream",
        expires_delta=timedelta(hours=1),
    )
    return ok(LivestreamTokenData(token=token, expires_in_seconds=3600))


@router.get("/public/leaderboard", response_model=APIResponse[list[ChickenLeaderboardItem]])
async def chickens_public_leaderboard(
    limit: int = Query(default=20, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
) -> APIResponse[list[ChickenLeaderboardItem]]:
    # Cache for 5 minutes
    cache_key = f"leaderboard:chickens_health:v1:{limit}"
    cached = await redis_client.get(cache_key)
    if cached:
        try:
            raw = json.loads(cached)
            return ok([ChickenLeaderboardItem(**item) for item in raw])
        except Exception:
            pass

    # Public query (no auth)
    # Note: adjust WHERE condition if your public visibility flag differs.
    rows = (
        await db.execute(
            text(
                """
                SELECT
                    c.id::text AS id,
                    c.nft_token_id,
                    c.name,
                    c.health_score
                FROM farm.chickens c
                WHERE c.status = 'public'
                ORDER BY c.health_score DESC NULLS LAST
                LIMIT :limit
                """
            ),
            {"limit": limit},
        )
    ).mappings().all()

    data = [
        ChickenLeaderboardItem(**{k: _serialize_db_value(v) for k, v in row.items()})
        for row in rows
    ]
    await redis_client.setex(cache_key, 300, json.dumps([item.model_dump() for item in data]))
    return ok(data)

