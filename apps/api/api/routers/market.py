from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from api.core.database import get_db
from api.core.redis import enforce_user_rate_limit
from api.core.security import get_current_user
from api.schemas.common import APIResponse, ok
from api.schemas.game import (
    BuyListingResponse,
    CancelListingResponse,
    CreateListingRequest,
    CreateListingResponse,
    MarketListingDetail,
    MarketListingSummary,
)
from api.services.market_service import MarketService


router = APIRouter(prefix="/market", tags=["market"])
market_service = MarketService()


@router.get("/listings", response_model=APIResponse[list[MarketListingSummary]])
async def list_listings(
    db: AsyncSession = Depends(get_db),
    category: str | None = Query(default=None),
    sort: str | None = Query(default=None),
    rarity: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
) -> APIResponse[list[MarketListingSummary]]:
    data = await market_service.list_listings(
        db,
        category=category,
        sort=sort,
        rarity=rarity,
        page=page,
        limit=limit,
    )
    return ok(data)


@router.get("/listings/{listing_id}", response_model=APIResponse[MarketListingDetail])
async def listing_detail(listing_id: str, db: AsyncSession = Depends(get_db)) -> APIResponse[MarketListingDetail]:
    return ok(await market_service.get_listing_detail(db, listing_id=listing_id))


@router.post("/listings", response_model=APIResponse[CreateListingResponse])
async def create_listing(
    payload: CreateListingRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> APIResponse[CreateListingResponse]:
    user_id = current_user["id"]
    await enforce_user_rate_limit(user_id)
    return ok(await market_service.create_listing(db, seller_user_id=user_id, payload=payload))


@router.post("/listings/{listing_id}/buy", response_model=APIResponse[BuyListingResponse])
async def buy_listing(
    listing_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> APIResponse[BuyListingResponse]:
    user_id = current_user["id"]
    await enforce_user_rate_limit(user_id)
    return ok(await market_service.buy_listing(db, buyer_user_id=user_id, listing_id=listing_id))


@router.delete("/listings/{listing_id}", response_model=APIResponse[CancelListingResponse])
async def cancel_listing(
    listing_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> APIResponse[CancelListingResponse]:
    user_id = current_user["id"]
    await enforce_user_rate_limit(user_id)
    return ok(await market_service.cancel_listing(db, seller_user_id=user_id, listing_id=listing_id))


@router.get("/my-listings", response_model=APIResponse[list[MarketListingSummary]])
async def my_listings(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> APIResponse[list[MarketListingSummary]]:
    user_id = current_user["id"]
    await enforce_user_rate_limit(user_id)
    return ok(await market_service.my_listings(db, user_id=user_id))


@router.get("/price-history/{item_def_id}", response_model=APIResponse[list[dict]])
async def price_history(item_def_id: str, db: AsyncSession = Depends(get_db)) -> APIResponse[list[dict]]:
    return ok(await market_service.price_history(db, item_def_id=item_def_id))

