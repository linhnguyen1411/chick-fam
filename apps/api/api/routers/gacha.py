from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from api.core.database import get_db
from api.core.redis import enforce_user_rate_limit
from api.core.security import get_current_user
from api.schemas.common import APIResponse, ok
from api.schemas.game import (
    GachaHistoryItem,
    GachaPullRequest,
    GachaPullResultItem,
    GachaTypeInfo,
    PityCounterData,
)
from api.services.gacha_service import GachaService


router = APIRouter(prefix="/gacha", tags=["gacha"])
gacha_service = GachaService()


@router.get("/types", response_model=APIResponse[list[GachaTypeInfo]])
async def gacha_types(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> APIResponse[list[GachaTypeInfo]]:
    user_id = current_user["id"]
    await enforce_user_rate_limit(user_id)
    return ok(await gacha_service.list_types(db, user_id))


@router.post("/pull", response_model=APIResponse[list[GachaPullResultItem]])
async def pull_gacha(
    payload: GachaPullRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> APIResponse[list[GachaPullResultItem]]:
    user_id = current_user["id"]
    await enforce_user_rate_limit(user_id)
    results = await gacha_service.pull(
        db,
        user_id=user_id,
        gacha_type=payload.gacha_type,
        quantity=payload.quantity,
    )
    return ok(results)


@router.get("/history", response_model=APIResponse[list[GachaHistoryItem]])
async def gacha_history(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
) -> APIResponse[list[GachaHistoryItem]]:
    user_id = current_user["id"]
    await enforce_user_rate_limit(user_id)
    return ok(await gacha_service.history(db, user_id, page=page, limit=limit))


@router.get("/pity-counter", response_model=APIResponse[PityCounterData])
async def pity_counter(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> APIResponse[PityCounterData]:
    user_id = current_user["id"]
    await enforce_user_rate_limit(user_id)
    return ok(await gacha_service.pity_counter(db, user_id))

