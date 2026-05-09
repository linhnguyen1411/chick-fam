from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from passlib.context import CryptContext
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from api.core.config import settings
from api.core.database import get_db
from api.core.redis import enforce_user_rate_limit
from api.core.security import (
    create_access_token,
    create_refresh_token,
    verify_jwt_token,
)
from api.schemas.common import APIResponse, ok
from api.schemas.game import LoginPayload, RefreshPayload, TokenData


pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=APIResponse[TokenData])
async def login(payload: LoginPayload, db: AsyncSession = Depends(get_db)) -> APIResponse[TokenData]:
    has_email_flow = bool(payload.email and payload.password)
    has_wallet_flow = bool(payload.wallet_address and payload.signature)
    if not has_email_flow and not has_wallet_flow:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Provide either (email,password) or (wallet_address,signature)",
        )

    if has_email_flow:
        user_query = text(
            """
            SELECT id::text AS id, password_hash
            FROM farm.users
            WHERE email = :email
            LIMIT 1
            """
        )
        user_row = (await db.execute(user_query, {"email": payload.email})).mappings().first()
        if not user_row:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")

        password_hash = user_row["password_hash"] or ""
        try:
            valid_password = pwd_context.verify(payload.password or "", password_hash)
        except ValueError:
            valid_password = False
        if not valid_password:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    else:
        # Placeholder signature validation for wallet login.
        if payload.signature != f"signed:{payload.wallet_address}":
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid wallet signature")
        user_query = text(
            """
            SELECT id::text AS id
            FROM farm.users
            WHERE wallet_address = :wallet_address
            LIMIT 1
            """
        )
        user_row = (await db.execute(user_query, {"wallet_address": payload.wallet_address})).mappings().first()
        if not user_row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wallet user not found")

    user_id = user_row["id"]

    async with db.begin():
        await db.execute(
            text(
                """
                INSERT INTO farm.game_wallets (id, user_id, ftk_balance, exp_points, level)
                VALUES (gen_random_uuid(), :user_id::uuid, 0, 0, 1)
                ON CONFLICT (user_id) DO NOTHING
                """
            ),
            {"user_id": user_id},
        )

    await enforce_user_rate_limit(user_id)
    access_token = create_access_token(user_id)
    refresh_token = create_refresh_token(user_id)
    return ok(
        TokenData(
            access_token=access_token,
            refresh_token=refresh_token,
            expires_in=settings.access_token_expire_minutes * 60,
        )
    )


@router.post("/refresh", response_model=APIResponse[TokenData])
async def refresh_token(payload: RefreshPayload) -> APIResponse[TokenData]:
    claims = verify_jwt_token(payload.refresh_token, expected_type="refresh")
    user_id = claims.get("sub")
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")

    # Validate shape to avoid malformed subject values.
    UUID(user_id)
    await enforce_user_rate_limit(user_id)
    access_token = create_access_token(user_id)
    return ok(TokenData(access_token=access_token, expires_in=settings.access_token_expire_minutes * 60))

