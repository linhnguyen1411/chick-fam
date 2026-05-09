from datetime import date, datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from api.core.database import get_db
from api.core.redis import enforce_user_rate_limit
from api.core.security import get_current_user
from api.schemas.common import APIResponse, ok
from api.schemas.game import DailyCheckinData, WalletOverview, WalletTransactionData


router = APIRouter(prefix="/wallet", tags=["game_wallet"])
ALLOWED_TX_TYPES = {"earn", "spend", "burn", "transfer"}


@router.get("/me", response_model=APIResponse[WalletOverview])
async def my_wallet(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> APIResponse[WalletOverview]:
    user_id = current_user["id"]
    await enforce_user_rate_limit(user_id)

    wallet_row = (
        await db.execute(
            text(
                """
                SELECT ftk_balance, exp_points, level
                FROM farm.game_wallets
                WHERE user_id = :user_id::uuid
                LIMIT 1
                """
            ),
            {"user_id": user_id},
        )
    ).mappings().first()
    if wallet_row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wallet not found")

    streak_row = (
        await db.execute(
            text(
                """
                SELECT current_streak
                FROM farm.user_streaks
                WHERE user_id = :user_id::uuid
                LIMIT 1
                """
            ),
            {"user_id": user_id},
        )
    ).mappings().first()
    chickens_owned = (
        await db.execute(
            text("SELECT COUNT(*) FROM farm.chickens WHERE user_id = :user_id::uuid"),
            {"user_id": user_id},
        )
    ).scalar_one()
    items_count = (
        await db.execute(
            text("SELECT COALESCE(SUM(quantity), 0) FROM farm.user_items WHERE user_id = :user_id::uuid"),
            {"user_id": user_id},
        )
    ).scalar_one()

    return ok(
        WalletOverview(
            ftk_balance=float(wallet_row["ftk_balance"]),
            exp_points=int(wallet_row["exp_points"]),
            level=int(wallet_row["level"]),
            streak=int(streak_row["current_streak"]) if streak_row else 0,
            chickens_owned=int(chickens_owned or 0),
            items_count=int(items_count or 0),
        )
    )


@router.get("/transactions", response_model=APIResponse[list[WalletTransactionData]])
async def wallet_transactions(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    type: str | None = Query(default=None),
) -> APIResponse[list[WalletTransactionData]]:
    user_id = current_user["id"]
    await enforce_user_rate_limit(user_id)

    tx_type = type.lower() if type else None
    if tx_type and tx_type not in ALLOWED_TX_TYPES:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid transaction type")

    params: dict[str, object] = {"user_id": user_id, "limit": limit, "offset": (page - 1) * limit}
    where_type_sql = ""
    if tx_type:
        where_type_sql = "AND tx_type = :tx_type"
        params["tx_type"] = tx_type

    rows = (
        await db.execute(
            text(
                f"""
                SELECT
                    id::text AS id,
                    amount,
                    tx_type,
                    reference_id::text AS reference_id,
                    reference_type,
                    balance_before,
                    balance_after,
                    created_at,
                    notes
                FROM farm.ftk_transactions
                WHERE user_id = :user_id::uuid
                {where_type_sql}
                ORDER BY created_at DESC
                LIMIT :limit OFFSET :offset
                """
            ),
            params,
        )
    ).mappings().all()

    data = [
        WalletTransactionData(
            id=row["id"],
            amount=float(row["amount"]),
            tx_type=row["tx_type"],
            reference_id=row["reference_id"],
            reference_type=row["reference_type"],
            balance_before=float(row["balance_before"]),
            balance_after=float(row["balance_after"]),
            created_at=row["created_at"].isoformat(),
            notes=row["notes"],
        )
        for row in rows
    ]
    return ok(data)


@router.post("/daily-checkin", response_model=APIResponse[DailyCheckinData])
async def daily_checkin(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> APIResponse[DailyCheckinData]:
    user_id = current_user["id"]
    await enforce_user_rate_limit(user_id)

    today = date.today()
    now = datetime.now(timezone.utc)
    base_reward = 10.0

    async with db.begin():
        wallet = (
            await db.execute(
                text(
                    """
                    SELECT id::text AS id, ftk_balance
                    FROM farm.game_wallets
                    WHERE user_id = :user_id::uuid
                    FOR UPDATE
                    """
                ),
                {"user_id": user_id},
            )
        ).mappings().first()
        if wallet is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wallet not found")

        streak = (
            await db.execute(
                text(
                    """
                    SELECT current_streak, longest_streak, last_login_date, streak_multiplier
                    FROM farm.user_streaks
                    WHERE user_id = :user_id::uuid
                    FOR UPDATE
                    """
                ),
                {"user_id": user_id},
            )
        ).mappings().first()
        if streak is None:
            await db.execute(
                text(
                    """
                    INSERT INTO farm.user_streaks (
                        user_id, current_streak, longest_streak, last_login_date, streak_multiplier
                    ) VALUES (:user_id::uuid, 0, 0, NULL, 1.0)
                    """
                ),
                {"user_id": user_id},
            )
            streak = {"current_streak": 0, "longest_streak": 0, "last_login_date": None, "streak_multiplier": 1.0}

        last_login = streak["last_login_date"]
        current_streak = int(streak["current_streak"])
        longest_streak = int(streak["longest_streak"])

        # Idempotent daily check-in: same day does not mint FTK again.
        if last_login == today:
            multiplier = 2.0 if current_streak >= 7 else 1.0
            return ok(
                DailyCheckinData(
                    ftk_earned=0.0,
                    streak_day=current_streak,
                    bonus_multiplier=multiplier,
                    streak_reward_if_any="already_checked_in",
                )
            )

        if last_login and (today - last_login).days == 1:
            current_streak += 1
        else:
            current_streak = 1

        multiplier = 2.0 if current_streak >= 7 else 1.0
        reward = base_reward * multiplier
        new_balance = float(wallet["ftk_balance"]) + reward
        longest_streak = max(longest_streak, current_streak)

        await db.execute(
            text(
                """
                UPDATE farm.user_streaks
                SET current_streak = :current_streak,
                    longest_streak = :longest_streak,
                    last_login_date = :today,
                    streak_multiplier = :multiplier
                WHERE user_id = :user_id::uuid
                """
            ),
            {
                "user_id": user_id,
                "current_streak": current_streak,
                "longest_streak": longest_streak,
                "today": today,
                "multiplier": multiplier,
            },
        )
        await db.execute(
            text("UPDATE farm.game_wallets SET ftk_balance = :new_balance WHERE user_id = :user_id::uuid"),
            {"user_id": user_id, "new_balance": new_balance},
        )
        await db.execute(
            text(
                """
                INSERT INTO farm.ftk_transactions (
                    id, user_id, amount, tx_type, reference_id, reference_type,
                    balance_before, balance_after, created_at, notes
                ) VALUES (
                    :id::uuid, :user_id::uuid, :amount, 'earn', NULL, 'daily_checkin',
                    :balance_before, :balance_after, :created_at, :notes
                )
                """
            ),
            {
                "id": str(uuid4()),
                "user_id": user_id,
                "amount": reward,
                "balance_before": float(wallet["ftk_balance"]),
                "balance_after": new_balance,
                "created_at": now,
                "notes": f"Daily check-in streak day {current_streak}",
            },
        )

    streak_reward_if_any = "7_day_bonus" if current_streak >= 7 else None
    return ok(
        DailyCheckinData(
            ftk_earned=reward,
            streak_day=current_streak,
            bonus_multiplier=multiplier,
            streak_reward_if_any=streak_reward_if_any,
        )
    )

