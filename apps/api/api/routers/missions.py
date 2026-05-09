from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from api.core.config import settings
from api.core.database import get_db
from api.core.redis import enforce_user_rate_limit
from api.core.security import get_current_user
from api.schemas.common import APIResponse, ok
from api.schemas.game import AchievementView, MissionClaimResponse, MissionProgressUpdateRequest, MissionView
from api.services.mission_service import MissionService


router = APIRouter(prefix="/missions", tags=["missions"])
achievements_router = APIRouter(prefix="/achievements", tags=["achievements"])
mission_service = MissionService()


@router.get("/daily", response_model=APIResponse[list[MissionView]])
async def daily_missions(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> APIResponse[list[MissionView]]:
    user_id = current_user["id"]
    await enforce_user_rate_limit(user_id)
    return ok(await mission_service.list_daily(db, user_id))


@router.get("/weekly", response_model=APIResponse[list[MissionView]])
async def weekly_missions(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> APIResponse[list[MissionView]]:
    user_id = current_user["id"]
    await enforce_user_rate_limit(user_id)
    return ok(await mission_service.list_weekly(db, user_id))


@router.post("/{mission_id}/claim", response_model=APIResponse[MissionClaimResponse])
async def claim_mission(
    mission_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> APIResponse[MissionClaimResponse]:
    user_id = current_user["id"]
    await enforce_user_rate_limit(user_id)
    return ok(await mission_service.claim(db, user_id, mission_id))


@achievements_router.get("", response_model=APIResponse[list[AchievementView]])
async def achievements(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> APIResponse[list[AchievementView]]:
    user_id = current_user["id"]
    await enforce_user_rate_limit(user_id)
    return ok(await mission_service.achievements(db, user_id))


@router.post("/progress/update", include_in_schema=False, response_model=APIResponse[dict[str, str]])
async def progress_update_internal(
    payload: MissionProgressUpdateRequest,
    db: AsyncSession = Depends(get_db),
    x_internal_api_key: str | None = Header(default=None),
) -> APIResponse[dict[str, str]]:
    if x_internal_api_key != settings.internal_api_key:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")

    # Realtime trigger via Redis pub/sub; subscriber applies DB update.
    await mission_service.publish_progress_update(
        user_id=payload.user_id,
        event_type=payload.event_type,
        value=payload.value,
    )
    # Best-effort direct apply to reduce latency.
    await mission_service.apply_progress_update(
        db,
        user_id=payload.user_id,
        event_type=payload.event_type,
        value=payload.value,
    )
    return ok({"status": "queued"})

