from fastapi import HTTPException, status
from redis.asyncio import Redis
import json

from api.core.config import settings


redis_client = Redis.from_url(settings.redis_url, decode_responses=True)


async def check_rate_limit(key: str, max_requests: int, window_seconds: int) -> bool:
    current = await redis_client.incr(key)
    if current == 1:
        await redis_client.expire(key, window_seconds)
    return current <= max_requests


async def enforce_user_rate_limit(user_id: str) -> None:
    allowed = await check_rate_limit(
        key=f"user_rate_limit:{user_id}",
        max_requests=settings.user_rate_limit_requests,
        window_seconds=settings.user_rate_limit_window_seconds,
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests for this user",
        )


MISSION_PROGRESS_CHANNEL = "mission.progress.events"
WS_EVENTS_CHANNEL = "ws.events"


async def publish_mission_progress_event(user_id: str, event_type: str, value: int) -> None:
    payload = {"user_id": user_id, "event_type": event_type, "value": value}
    await redis_client.publish(MISSION_PROGRESS_CHANNEL, json.dumps(payload, separators=(",", ":")))


async def publish_ws_event(*, room: str, event: dict) -> None:
    payload = {"room": room, "event": event}
    await redis_client.publish(WS_EVENTS_CHANNEL, json.dumps(payload, separators=(",", ":")))

