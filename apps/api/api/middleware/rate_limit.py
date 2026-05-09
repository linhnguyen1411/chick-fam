from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

from api.core.config import settings
from api.core.redis import check_rate_limit
from api.schemas.common import fail


class RateLimitMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        client_ip = request.client.host if request.client else "unknown"
        key = f"rate_limit:{client_ip}"
        allowed = await check_rate_limit(
            key=key,
            max_requests=settings.rate_limit_requests,
            window_seconds=settings.rate_limit_window_seconds,
        )
        if not allowed:
            payload = fail("RATE_LIMITED", "Too many requests")
            return JSONResponse(status_code=429, content=payload.model_dump(mode="json"))
        return await call_next(request)

