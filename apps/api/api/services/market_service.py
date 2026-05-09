from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from api.core.config import settings
from api.core.realtime import manager
from api.schemas.game import (
    BuyListingResponse,
    CancelListingResponse,
    CreateListingRequest,
    CreateListingResponse,
    MarketListingDetail,
    MarketListingSummary,
    MarketSellerInfo,
)


ALLOWED_CATEGORIES = {"item", "nft", "food"}
ALLOWED_SORTS = {"price_asc", "price_desc", "newest", "expiring"}
ALLOWED_RARITIES = {"common", "rare", "legendary"}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _serialize_dt(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


class MarketService:
    async def expire_listings(self, db: AsyncSession) -> int:
        """
        Auto-expire listings and return escrow items to inventory.
        Best-effort: called opportunistically by market endpoints.
        """
        now = _now()
        async with db.begin():
            rows = (
                await db.execute(
                    text(
                        """
                        SELECT id::text AS id, seller_user_id::text AS seller_user_id,
                               item_def_id::text AS item_def_id, quantity
                        FROM farm.market_listings
                        WHERE status = 'active'
                          AND expires_at IS NOT NULL
                          AND expires_at <= :now
                        FOR UPDATE
                        """
                    ),
                    {"now": now},
                )
            ).mappings().all()
            if not rows:
                return 0

            for row in rows:
                await self._return_escrow_item(
                    db,
                    user_id=row["seller_user_id"],
                    item_def_id=row["item_def_id"],
                    quantity=int(row["quantity"]),
                    source_type="market_expire",
                )
                await db.execute(
                    text("UPDATE farm.market_listings SET status='expired' WHERE id=:id::uuid"),
                    {"id": row["id"]},
                )
        return len(rows)

    async def list_listings(
        self,
        db: AsyncSession,
        *,
        category: str | None,
        sort: str | None,
        rarity: str | None,
        page: int,
        limit: int,
    ) -> list[MarketListingSummary]:
        await self.expire_listings(db)

        filters: list[str] = ["ml.status = 'active'"]
        params: dict[str, object] = {"limit": limit, "offset": (page - 1) * limit}

        if category:
            if category not in ALLOWED_CATEGORIES:
                raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid category")
            filters.append("LOWER(it.category) = LOWER(:category)")
            params["category"] = category

        if rarity:
            if rarity not in ALLOWED_RARITIES:
                raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid rarity")
            filters.append("LOWER(it.rarity) = LOWER(:rarity)")
            params["rarity"] = rarity

        order_by = "ml.created_at DESC"
        if sort:
            if sort not in ALLOWED_SORTS:
                raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid sort")
            if sort == "price_asc":
                order_by = "ml.price_ftk ASC, ml.created_at DESC"
            elif sort == "price_desc":
                order_by = "ml.price_ftk DESC, ml.created_at DESC"
            elif sort == "newest":
                order_by = "ml.created_at DESC"
            elif sort == "expiring":
                order_by = "ml.expires_at ASC NULLS LAST, ml.created_at DESC"

        where_sql = " AND ".join(filters)
        rows = (
            await db.execute(
                text(
                    f"""
                    SELECT
                        ml.id::text AS id,
                        ml.item_def_id::text AS item_def_id,
                        it.name AS item_name,
                        it.category,
                        it.rarity,
                        ml.listing_type,
                        ml.price_ftk,
                        ml.quantity,
                        ml.status,
                        ml.created_at,
                        ml.expires_at,
                        ml.seller_user_id::text AS seller_user_id
                    FROM farm.market_listings ml
                    JOIN farm.item_definitions it ON it.id = ml.item_def_id
                    WHERE {where_sql}
                    ORDER BY {order_by}
                    LIMIT :limit OFFSET :offset
                    """
                ),
                params,
            )
        ).mappings().all()

        return [
            MarketListingSummary(
                id=r["id"],
                item_def_id=r["item_def_id"],
                item_name=r["item_name"],
                category=r["category"],
                rarity=r["rarity"],
                listing_type=r["listing_type"],
                price_ftk=float(r["price_ftk"]),
                quantity=int(r["quantity"]),
                status=r["status"],
                created_at=_serialize_dt(r["created_at"]) or "",
                expires_at=_serialize_dt(r["expires_at"]),
                seller=MarketSellerInfo(user_id=r["seller_user_id"] if settings.market_seller_public else None),
            )
            for r in rows
        ]

    async def get_listing_detail(self, db: AsyncSession, *, listing_id: str) -> MarketListingDetail:
        await self.expire_listings(db)

        row = (
            await db.execute(
                text(
                    """
                    SELECT
                        ml.id::text AS id,
                        ml.item_def_id::text AS item_def_id,
                        it.name AS item_name,
                        it.category,
                        it.rarity,
                        ml.listing_type,
                        ml.price_ftk,
                        ml.quantity,
                        ml.status,
                        ml.created_at,
                        ml.expires_at,
                        ml.seller_user_id::text AS seller_user_id
                    FROM farm.market_listings ml
                    JOIN farm.item_definitions it ON it.id = ml.item_def_id
                    WHERE ml.id = :listing_id::uuid
                    LIMIT 1
                    """
                ),
                {"listing_id": listing_id},
            )
        ).mappings().first()
        if not row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Listing not found")

        listing = MarketListingSummary(
            id=row["id"],
            item_def_id=row["item_def_id"],
            item_name=row["item_name"],
            category=row["category"],
            rarity=row["rarity"],
            listing_type=row["listing_type"],
            price_ftk=float(row["price_ftk"]),
            quantity=int(row["quantity"]),
            status=row["status"],
            created_at=_serialize_dt(row["created_at"]) or "",
            expires_at=_serialize_dt(row["expires_at"]),
            seller=MarketSellerInfo(user_id=row["seller_user_id"] if settings.market_seller_public else None),
        )

        since = _now() - timedelta(days=30)
        history_rows = (
            await db.execute(
                text(
                    """
                    SELECT
                        mt.completed_at,
                        mt.price_ftk,
                        mt.fee_ftk,
                        mt.burned_ftk
                    FROM farm.market_transactions mt
                    JOIN farm.market_listings ml ON ml.id = mt.listing_id
                    WHERE ml.item_def_id = :item_def_id::uuid
                      AND mt.completed_at >= :since
                    ORDER BY mt.completed_at ASC
                    """
                ),
                {"item_def_id": row["item_def_id"], "since": since},
            )
        ).mappings().all()

        price_history_30d = [
            {
                "completed_at": _serialize_dt(h["completed_at"]),
                "price_ftk": float(h["price_ftk"]),
                "fee_ftk": float(h["fee_ftk"]),
                "burned_ftk": float(h["burned_ftk"]),
            }
            for h in history_rows
        ]

        return MarketListingDetail(listing=listing, price_history_30d=price_history_30d)

    async def create_listing(self, db: AsyncSession, *, seller_user_id: str, payload: CreateListingRequest) -> CreateListingResponse:
        await self.expire_listings(db)

        if payload.quantity <= 0:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="quantity must be > 0")
        if payload.listing_type not in {"fixed", "auction"}:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid listing_type")
        if payload.duration_hours <= 0 or payload.duration_hours > 24 * 30:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid duration_hours")
        if payload.price_ftk < settings.market_price_min_ftk or payload.price_ftk > settings.market_price_max_ftk:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="price_ftk out of range")

        now = _now()
        expires_at = now + timedelta(hours=payload.duration_hours)

        async with db.begin():
            active_count = (
                await db.execute(
                    text(
                        """
                        SELECT COUNT(*) AS cnt
                        FROM farm.market_listings
                        WHERE seller_user_id = :seller_user_id::uuid
                          AND status = 'active'
                        """
                    ),
                    {"seller_user_id": seller_user_id},
                )
            ).mappings().first()
            if int(active_count["cnt"] or 0) >= settings.market_max_active_listings_per_user:
                raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Too many active listings")

            inv = (
                await db.execute(
                    text(
                        """
                        SELECT id::text AS id, quantity
                        FROM farm.user_items
                        WHERE user_id = :user_id::uuid
                          AND item_def_id = :item_def_id::uuid
                        FOR UPDATE
                        LIMIT 1
                        """
                    ),
                    {"user_id": seller_user_id, "item_def_id": payload.item_def_id},
                )
            ).mappings().first()
            if not inv or int(inv["quantity"]) < payload.quantity:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Insufficient item quantity")

            new_qty = int(inv["quantity"]) - payload.quantity
            if new_qty == 0:
                await db.execute(text("DELETE FROM farm.user_items WHERE id=:id::uuid"), {"id": inv["id"]})
            else:
                await db.execute(
                    text("UPDATE farm.user_items SET quantity=:q WHERE id=:id::uuid"),
                    {"q": new_qty, "id": inv["id"]},
                )

            listing_row = (
                await db.execute(
                    text(
                        """
                        INSERT INTO farm.market_listings (
                            id, seller_user_id, item_def_id, nft_token_id,
                            listing_type, price_ftk, quantity, status, created_at, expires_at
                        )
                        VALUES (
                            gen_random_uuid(), :seller_user_id::uuid, :item_def_id::uuid, NULL,
                            :listing_type, :price_ftk, :quantity, 'active', :created_at, :expires_at
                        )
                        RETURNING id::text AS id
                        """
                    ),
                    {
                        "seller_user_id": seller_user_id,
                        "item_def_id": payload.item_def_id,
                        "listing_type": payload.listing_type,
                        "price_ftk": payload.price_ftk,
                        "quantity": payload.quantity,
                        "created_at": now,
                        "expires_at": expires_at,
                    },
                )
            ).mappings().first()
            listing_id = listing_row["id"]

        return CreateListingResponse(listing_id=listing_id, expires_at=_serialize_dt(expires_at) or "", escrow_confirmed=True)

    async def buy_listing(self, db: AsyncSession, *, buyer_user_id: str, listing_id: str) -> BuyListingResponse:
        await self.expire_listings(db)

        now = _now()
        async with db.begin():
            listing = (
                await db.execute(
                    text(
                        """
                        SELECT
                            id::text AS id,
                            seller_user_id::text AS seller_user_id,
                            item_def_id::text AS item_def_id,
                            listing_type,
                            price_ftk,
                            quantity,
                            status
                        FROM farm.market_listings
                        WHERE id = :listing_id::uuid
                        FOR UPDATE
                        """
                    ),
                    {"listing_id": listing_id},
                )
            ).mappings().first()
            if not listing:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Listing not found")
            if listing["status"] != "active":
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Listing not active")
            if listing["listing_type"] != "fixed":
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only fixed listings can be bought")

            seller_user_id = listing["seller_user_id"]
            if seller_user_id == buyer_user_id:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot buy your own listing")

            unit_price = float(listing["price_ftk"])
            qty = int(listing["quantity"])
            if qty <= 0:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Listing has no quantity")

            price = unit_price * qty
            fee_total = price * (settings.market_fee_percent_total / 100.0)
            burned = price * (settings.market_fee_percent_burn / 100.0)
            dev_fund = price * (settings.market_fee_percent_dev / 100.0)
            seller_net = price - fee_total

            buyer_wallet = (
                await db.execute(
                    text(
                        """
                        SELECT ftk_balance
                        FROM farm.game_wallets
                        WHERE user_id = :user_id::uuid
                        FOR UPDATE
                        """
                    ),
                    {"user_id": buyer_user_id},
                )
            ).mappings().first()
            if not buyer_wallet:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Buyer wallet not found")
            buyer_before = float(buyer_wallet["ftk_balance"])
            if buyer_before < price:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Insufficient FTK balance")

            seller_wallet = (
                await db.execute(
                    text(
                        """
                        SELECT ftk_balance
                        FROM farm.game_wallets
                        WHERE user_id = :user_id::uuid
                        FOR UPDATE
                        """
                    ),
                    {"user_id": seller_user_id},
                )
            ).mappings().first()
            if not seller_wallet:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Seller wallet not found")
            seller_before = float(seller_wallet["ftk_balance"])

            # Transfer balances
            buyer_after = buyer_before - price
            seller_after = seller_before + seller_net

            await db.execute(
                text("UPDATE farm.game_wallets SET ftk_balance=:b WHERE user_id=:u::uuid"),
                {"b": buyer_after, "u": buyer_user_id},
            )
            await db.execute(
                text("UPDATE farm.game_wallets SET ftk_balance=:b WHERE user_id=:u::uuid"),
                {"b": seller_after, "u": seller_user_id},
            )

            # Optional dev fund
            if settings.dev_fund_user_id:
                dev_row = (
                    await db.execute(
                        text(
                            """
                            SELECT ftk_balance
                            FROM farm.game_wallets
                            WHERE user_id = :user_id::uuid
                            FOR UPDATE
                            """
                        ),
                        {"user_id": settings.dev_fund_user_id},
                    )
                ).mappings().first()
                if dev_row:
                    dev_before = float(dev_row["ftk_balance"])
                    await db.execute(
                        text("UPDATE farm.game_wallets SET ftk_balance=:b WHERE user_id=:u::uuid"),
                        {"b": dev_before + dev_fund, "u": settings.dev_fund_user_id},
                    )

            # Move item to buyer inventory (listing quantity assumed 1 in this MVP)
            await self._return_escrow_item(
                db,
                user_id=buyer_user_id,
                item_def_id=listing["item_def_id"],
                quantity=qty,
                source_type="market_buy",
            )

            await db.execute(
                text("UPDATE farm.market_listings SET status='sold', quantity=0 WHERE id=:id::uuid"),
                {"id": listing_id},
            )

            tx_row = (
                await db.execute(
                    text(
                        """
                        INSERT INTO farm.market_transactions (
                            id, listing_id, buyer_user_id, seller_user_id, price_ftk,
                            fee_ftk, burned_ftk, completed_at, tx_hash
                        )
                        VALUES (
                            gen_random_uuid(), :listing_id::uuid, :buyer_user_id::uuid, :seller_user_id::uuid,
                            :price_ftk, :fee_ftk, :burned_ftk, :completed_at, :tx_hash
                        )
                        RETURNING id::text AS id
                        """
                    ),
                    {
                        "listing_id": listing_id,
                        "buyer_user_id": buyer_user_id,
                        "seller_user_id": seller_user_id,
                        "price_ftk": price,
                        "fee_ftk": fee_total,
                        "burned_ftk": burned,
                        "completed_at": now,
                        "tx_hash": f"market:{listing_id}:{int(now.timestamp())}",
                    },
                )
            ).mappings().first()
            tx_id = tx_row["id"]

            # FTK audit trail
            await db.execute(
                text(
                    """
                    INSERT INTO farm.ftk_transactions (
                        id, user_id, amount, tx_type, reference_id, reference_type,
                        balance_before, balance_after, created_at, notes
                    )
                    VALUES
                        (gen_random_uuid(), :buyer::uuid, :buyer_amount, 'spend', :ref::uuid, 'market_buy',
                         :buyer_before, :buyer_after, :now, :buyer_notes),
                        (gen_random_uuid(), :seller::uuid, :seller_amount, 'earn', :ref::uuid, 'market_sell',
                         :seller_before, :seller_after, :now, :seller_notes)
                    """
                ),
                {
                    "buyer": buyer_user_id,
                    "seller": seller_user_id,
                    "ref": tx_id,
                    "buyer_amount": -price,
                    "seller_amount": seller_net,
                    "buyer_before": buyer_before,
                    "buyer_after": buyer_after,
                    "seller_before": seller_before,
                    "seller_after": seller_after,
                    "now": now,
                    "buyer_notes": json.dumps(
                        {"listing_id": listing_id, "fee_ftk": fee_total, "burned_ftk": burned, "dev_fund_ftk": dev_fund},
                        separators=(",", ":"),
                    ),
                    "seller_notes": json.dumps(
                        {"listing_id": listing_id, "fee_ftk": fee_total, "burned_ftk": burned, "dev_fund_ftk": dev_fund},
                        separators=(",", ":"),
                    ),
                },
            )

        # Emit WebSocket event
        await manager.emit_to_user(
            buyer_user_id,
            {
                "type": "market.buy.completed",
                "listing_id": listing_id,
                "tx_id": tx_id,
                "quantity": qty,
                "total_price_ftk": price,
                "at": now.isoformat(),
            },
        )
        await manager.emit_to_user(
            seller_user_id,
            {
                "type": "market.sell.completed",
                "listing_id": listing_id,
                "tx_id": tx_id,
                "quantity": qty,
                "total_price_ftk": price,
                "at": now.isoformat(),
            },
        )

        return BuyListingResponse(
            transaction_id=tx_id,
            listing_id=listing_id,
            price_ftk=price,
            fee_ftk=fee_total,
            burned_ftk=burned,
            dev_fund_ftk=dev_fund,
        )

    async def cancel_listing(self, db: AsyncSession, *, seller_user_id: str, listing_id: str) -> CancelListingResponse:
        await self.expire_listings(db)
        async with db.begin():
            listing = (
                await db.execute(
                    text(
                        """
                        SELECT id::text AS id, item_def_id::text AS item_def_id, quantity, status
                        FROM farm.market_listings
                        WHERE id = :listing_id::uuid
                          AND seller_user_id = :seller_user_id::uuid
                        FOR UPDATE
                        """
                    ),
                    {"listing_id": listing_id, "seller_user_id": seller_user_id},
                )
            ).mappings().first()
            if not listing:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Listing not found")
            if listing["status"] != "active":
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Listing not active")

            qty = int(listing["quantity"])
            await self._return_escrow_item(
                db,
                user_id=seller_user_id,
                item_def_id=listing["item_def_id"],
                quantity=qty,
                source_type="market_cancel",
            )
            await db.execute(
                text("UPDATE farm.market_listings SET status='cancelled' WHERE id=:id::uuid"),
                {"id": listing_id},
            )
        return CancelListingResponse(listing_id=listing_id, returned_quantity=qty)

    async def my_listings(self, db: AsyncSession, *, user_id: str) -> list[MarketListingSummary]:
        await self.expire_listings(db)
        rows = (
            await db.execute(
                text(
                    """
                    SELECT
                        ml.id::text AS id,
                        ml.item_def_id::text AS item_def_id,
                        it.name AS item_name,
                        it.category,
                        it.rarity,
                        ml.listing_type,
                        ml.price_ftk,
                        ml.quantity,
                        ml.status,
                        ml.created_at,
                        ml.expires_at,
                        ml.seller_user_id::text AS seller_user_id
                    FROM farm.market_listings ml
                    JOIN farm.item_definitions it ON it.id = ml.item_def_id
                    WHERE ml.seller_user_id = :user_id::uuid
                      AND ml.status = 'active'
                    ORDER BY ml.created_at DESC
                    """
                ),
                {"user_id": user_id},
            )
        ).mappings().all()
        return [
            MarketListingSummary(
                id=r["id"],
                item_def_id=r["item_def_id"],
                item_name=r["item_name"],
                category=r["category"],
                rarity=r["rarity"],
                listing_type=r["listing_type"],
                price_ftk=float(r["price_ftk"]),
                quantity=int(r["quantity"]),
                status=r["status"],
                created_at=_serialize_dt(r["created_at"]) or "",
                expires_at=_serialize_dt(r["expires_at"]),
                seller=MarketSellerInfo(user_id=r["seller_user_id"] if settings.market_seller_public else None),
            )
            for r in rows
        ]

    async def price_history(self, db: AsyncSession, *, item_def_id: str, days: int = 30) -> list[dict]:
        since = _now() - timedelta(days=days)
        rows = (
            await db.execute(
                text(
                    """
                    SELECT
                        mt.completed_at,
                        mt.price_ftk,
                        mt.fee_ftk,
                        mt.burned_ftk
                    FROM farm.market_transactions mt
                    JOIN farm.market_listings ml ON ml.id = mt.listing_id
                    WHERE ml.item_def_id = :item_def_id::uuid
                      AND mt.completed_at >= :since
                    ORDER BY mt.completed_at ASC
                    """
                ),
                {"item_def_id": item_def_id, "since": since},
            )
        ).mappings().all()
        return [
            {
                "completed_at": _serialize_dt(r["completed_at"]),
                "price_ftk": float(r["price_ftk"]),
                "fee_ftk": float(r["fee_ftk"]),
                "burned_ftk": float(r["burned_ftk"]),
            }
            for r in rows
        ]

    async def _return_escrow_item(self, db: AsyncSession, *, user_id: str, item_def_id: str, quantity: int, source_type: str) -> None:
        existing = (
            await db.execute(
                text(
                    """
                    SELECT id::text AS id, quantity
                    FROM farm.user_items
                    WHERE user_id = :user_id::uuid
                      AND item_def_id = :item_def_id::uuid
                    FOR UPDATE
                    LIMIT 1
                    """
                ),
                {"user_id": user_id, "item_def_id": item_def_id},
            )
        ).mappings().first()
        if not existing:
            await db.execute(
                text(
                    """
                    INSERT INTO farm.user_items (
                        id, user_id, item_def_id, quantity, acquired_at, source_type, is_listed_market
                    ) VALUES (
                        gen_random_uuid(), :user_id::uuid, :item_def_id::uuid, :quantity, now(), :source_type, false
                    )
                    """
                ),
                {"user_id": user_id, "item_def_id": item_def_id, "quantity": quantity, "source_type": source_type},
            )
        else:
            await db.execute(
                text("UPDATE farm.user_items SET quantity = :q WHERE id = :id::uuid"),
                {"q": int(existing["quantity"]) + quantity, "id": existing["id"]},
            )

