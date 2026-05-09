import asyncio
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.responses import JSONResponse

from api.core.config import settings
from api.core.database import AsyncSessionLocal
from api.core.redis import redis_client
from api.middleware.cors import setup_cors
from api.middleware.rate_limit import RateLimitMiddleware
from api.routers import api_router, websocket
from api.schemas.common import APIResponse, ErrorPayload, ok, fail
from api.services.mission_service import MissionService


@asynccontextmanager
async def lifespan(_: FastAPI):
    mission_service = MissionService()
    mission_worker = None
    ws_broker_worker = None
    try:
        mission_worker = asyncio.create_task(mission_service.run_progress_subscriber(AsyncSessionLocal))
    except Exception:
        mission_worker = None
    try:
        ws_broker_worker = asyncio.create_task(websocket.run_ws_broker_subscriber())
    except Exception:
        ws_broker_worker = None
    yield
    if mission_worker is not None:
        mission_worker.cancel()
        try:
            await mission_worker
        except BaseException:
            pass
    if ws_broker_worker is not None:
        ws_broker_worker.cancel()
        try:
            await ws_broker_worker
        except BaseException:
            pass
    await redis_client.aclose()


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    lifespan=lifespan,
)

setup_cors(app)
app.add_middleware(RateLimitMiddleware)
app.include_router(api_router, prefix=settings.api_prefix)


@app.exception_handler(HTTPException)
async def http_exception_handler(_: Request, exc: HTTPException) -> JSONResponse:
    payload = APIResponse[None](
        success=False,
        data=None,
        error=ErrorPayload(code=f"HTTP_{exc.status_code}", message=exc.detail),
        timestamp=datetime.now(timezone.utc),
    )
    return JSONResponse(status_code=exc.status_code, content=payload.model_dump(mode="json"))


@app.exception_handler(Exception)
async def unhandled_exception_handler(_: Request, exc: Exception) -> JSONResponse:
    # Avoid leaking internals/credentials in production.
    payload = fail("INTERNAL_ERROR", "Internal server error")
    return JSONResponse(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, content=payload.model_dump(mode="json"))


@app.get("/health", response_model=APIResponse[dict[str, str]])
async def health_check() -> APIResponse[dict[str, str]]:
    return ok({"status": "ok"})

