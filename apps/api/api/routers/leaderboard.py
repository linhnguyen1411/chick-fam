from fastapi import APIRouter

from api.schemas.common import APIResponse, ok


router = APIRouter(prefix="/leaderboard", tags=["leaderboard"])


@router.get("", response_model=APIResponse[list[dict[str, str | int]]])
async def leaderboard() -> APIResponse[list[dict[str, str | int]]]:
    return ok([{"user_id": "demo-user", "level": 10, "exp_points": 10000}])

