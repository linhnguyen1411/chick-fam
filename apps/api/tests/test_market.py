from __future__ import annotations

import threading
from concurrent.futures import ThreadPoolExecutor

from fastapi import HTTPException, status

from api.schemas.game import (
    BuyListingResponse,
    CancelListingResponse,
    CreateListingResponse,
    MarketListingDetail,
    MarketListingSummary,
    MarketSellerInfo,
)
import api.routers.market as market_router
from tests.conftest import assert_envelope


def test_market_list_create_buy_cancel_flow(client, auth_headers, monkeypatch) -> None:
    async def _list(_db, **_kwargs):
        return [
            MarketListingSummary(
                id="listing-1",
                item_def_id="item-1",
                item_name="Starter Feed",
                category="food",
                rarity="common",
                listing_type="fixed",
                price_ftk=100,
                quantity=1,
                status="active",
                created_at="2026-01-01T00:00:00Z",
                expires_at="2026-01-02T00:00:00Z",
                seller=MarketSellerInfo(user_id=None),
            )
        ]

    async def _detail(_db, listing_id):
        listing = (await _list(_db))[0]
        return MarketListingDetail(listing=listing, price_history_30d=[{"price_ftk": 98.0}])

    async def _create(_db, seller_user_id, payload):
        return CreateListingResponse(listing_id="listing-created", expires_at="2026-01-08T00:00:00Z", escrow_confirmed=True)

    async def _buy(_db, buyer_user_id, listing_id):
        return BuyListingResponse(
            transaction_id="tx-1",
            listing_id=listing_id,
            price_ftk=100,
            fee_ftk=2.5,
            burned_ftk=1.5,
            dev_fund_ftk=1.0,
        )

    async def _cancel(_db, seller_user_id, listing_id):
        return CancelListingResponse(listing_id=listing_id, returned_quantity=1)

    async def _my(_db, user_id):
        return await _list(_db)

    async def _history(_db, item_def_id):
        return [{"completed_at": "2026-01-01T00:00:00Z", "price_ftk": 100, "fee_ftk": 2.5, "burned_ftk": 1.5}]

    monkeypatch.setattr(market_router.market_service, "list_listings", _list)
    monkeypatch.setattr(market_router.market_service, "get_listing_detail", _detail)
    monkeypatch.setattr(market_router.market_service, "create_listing", _create)
    monkeypatch.setattr(market_router.market_service, "buy_listing", _buy)
    monkeypatch.setattr(market_router.market_service, "cancel_listing", _cancel)
    monkeypatch.setattr(market_router.market_service, "my_listings", _my)
    monkeypatch.setattr(market_router.market_service, "price_history", _history)

    assert client.get("/api/v1/game/market/listings").status_code == 200
    assert client.get("/api/v1/game/market/listings/listing-1").status_code == 200
    assert client.post(
        "/api/v1/game/market/listings",
        headers=auth_headers,
        json={"item_def_id": "item-1", "quantity": 1, "price_ftk": 100, "listing_type": "fixed", "duration_hours": 24},
    ).status_code == 200
    buy_res = client.post("/api/v1/game/market/listings/listing-1/buy", headers=auth_headers)
    assert buy_res.status_code == 200
    assert buy_res.json()["data"]["fee_ftk"] == 2.5
    assert client.delete("/api/v1/game/market/listings/listing-1", headers=auth_headers).status_code == 200


def test_market_race_condition_two_users_buy_same_listing(client, monkeypatch) -> None:
    sold = {"done": False}
    lock = threading.Lock()

    async def _buy_once(_db, buyer_user_id, listing_id):
        with lock:
            if sold["done"]:
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Already sold")
            sold["done"] = True
        return BuyListingResponse(
            transaction_id=f"tx-{buyer_user_id}",
            listing_id=listing_id,
            price_ftk=100,
            fee_ftk=2.5,
            burned_ftk=1.5,
            dev_fund_ftk=1.0,
        )

    monkeypatch.setattr(market_router.market_service, "buy_listing", _buy_once)

    def _buy(user_id: str):
        return client.post(
            "/api/v1/game/market/listings/listing-race/buy",
            headers={"Authorization": "Bearer t", "x-test-user": user_id},
        )

    with ThreadPoolExecutor(max_workers=2) as ex:
        r1 = ex.submit(_buy, "user-1").result()
        r2 = ex.submit(_buy, "user-2").result()

    statuses = sorted([r1.status_code, r2.status_code])
    assert statuses == [200, 409]
