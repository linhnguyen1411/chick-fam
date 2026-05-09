from __future__ import annotations

import hashlib
import json
import secrets
from dataclasses import dataclass
from datetime import datetime, timezone
from random import Random

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from api.schemas.game import GachaHistoryItem, GachaPullResultItem, GachaTypeInfo, PityCounterData


RARITY_WEIGHTS: dict[str, dict[str, int]] = {
    "common": {"common": 60, "uncommon": 28, "rare": 10, "ultra": 2},
    "premium": {"common": 40, "rare": 35, "very_rare": 20, "legendary": 5},
    "legendary": {"rare": 50, "very_rare": 35, "legendary": 13, "unique": 2},
}

GACHA_META: dict[str, dict] = {
    "common": {
        "name": "Common Gacha",
        "cost_ftk": 10.0,
        "level_required": 1,
        "pull_limit_per_month": 300,
    },
    "premium": {
        "name": "Premium Gacha",
        "cost_ftk": 50.0,
        "level_required": 3,
        "pull_limit_per_month": 120,
    },
    "legendary": {
        "name": "Legendary Gacha",
        "cost_ftk": 200.0,
        "level_required": 7,
        "pull_limit_per_month": 30,
    },
}

RARE_OR_BETTER = {"rare", "ultra", "very_rare", "legendary", "unique"}
LEGENDARY_OR_BETTER = {"legendary", "unique"}


@dataclass(frozen=True)
class _ItemDef:
    id: str
    name: str
    rarity: str
    category: str | None
    effect_type: str | None
    effect_value: float | None
    image_url: str | None


def _weighted_choice(rng: Random, weights: dict[str, int]) -> str:
    total = sum(weights.values())
    if total <= 0:
        raise ValueError("Invalid weights")
    pick = rng.randint(1, total)
    running = 0
    for rarity, w in weights.items():
        running += w
        if pick <= running:
            return rarity
    return next(iter(weights.keys()))


def _is_physical_item(item: _ItemDef) -> bool:
    if not item.category and not item.effect_type:
        return False
    physical_markers = {"physical", "livestock", "chicken", "vegetable", "bundle", "pack"}
    if item.category and item.category.lower() in physical_markers:
        return True
    if item.effect_type and item.effect_type.lower() in physical_markers:
        return True
    return False


def _effect_description(item: _ItemDef) -> str | None:
    if not item.effect_type:
        return None
    if item.effect_value is None:
        return item.effect_type
    return f"{item.effect_type} +{item.effect_value}"


class GachaService:
    async def list_types(self, db: AsyncSession, user_id: str) -> list[GachaTypeInfo]:
        level = await self._get_user_level(db, user_id)
        types = []
        for gacha_type, meta in GACHA_META.items():
            pulls_this_month = await self._count_pulls_this_month(db, user_id, gacha_type)
            types.append(
                GachaTypeInfo(
                    type=gacha_type,
                    name=meta["name"],
                    cost_ftk=float(meta["cost_ftk"]),
                    level_required=int(meta["level_required"]),
                    pull_limit_per_month=int(meta["pull_limit_per_month"]),
                    pulls_this_month=int(pulls_this_month),
                    rarity_preview=RARITY_WEIGHTS[gacha_type],
                )
            )
        # Keep open types first (based on level), but return all for UI display.
        types.sort(key=lambda t: (t.level_required > level, t.level_required))
        return types

    async def history(self, db: AsyncSession, user_id: str, page: int, limit: int) -> list[GachaHistoryItem]:
        rows = (
            await db.execute(
                text(
                    """
                    SELECT
                        gp.id::text AS id,
                        gp.gacha_type,
                        gp.cost_ftk,
                        gp.item_received_id::text AS item_received_id,
                        it.name AS item_name,
                        it.rarity AS rarity,
                        gp.pulled_at,
                        gp.tx_hash
                    FROM farm.gacha_pulls gp
                    LEFT JOIN farm.item_definitions it ON it.id = gp.item_received_id
                    WHERE gp.user_id = :user_id::uuid
                    ORDER BY gp.pulled_at DESC
                    LIMIT :limit OFFSET :offset
                    """
                ),
                {"user_id": user_id, "limit": limit, "offset": (page - 1) * limit},
            )
        ).mappings().all()

        return [
            GachaHistoryItem(
                id=row["id"],
                gacha_type=row["gacha_type"],
                cost_ftk=float(row["cost_ftk"]),
                item_received_id=row["item_received_id"],
                item_name=row["item_name"],
                rarity=row["rarity"],
                pulled_at=row["pulled_at"].isoformat(),
                tx_hash=row["tx_hash"],
            )
            for row in rows
        ]

    async def pity_counter(self, db: AsyncSession, user_id: str) -> PityCounterData:
        rows = (
            await db.execute(
                text(
                    """
                    SELECT it.rarity
                    FROM farm.gacha_pulls gp
                    LEFT JOIN farm.item_definitions it ON it.id = gp.item_received_id
                    WHERE gp.user_id = :user_id::uuid
                    ORDER BY gp.pulled_at DESC
                    LIMIT 200
                    """
                ),
                {"user_id": user_id},
            )
        ).scalars().all()

        pulls_since_rare = 0
        pulls_since_legendary = 0
        for rarity in rows:
            r = (rarity or "").lower()
            if r in RARE_OR_BETTER:
                break
            pulls_since_rare += 1
        for rarity in rows:
            r = (rarity or "").lower()
            if r in LEGENDARY_OR_BETTER:
                break
            pulls_since_legendary += 1

        return PityCounterData(
            pulls_since_last_rare=pulls_since_rare,
            pulls_since_last_legendary=pulls_since_legendary,
        )

    async def pull(
        self,
        db: AsyncSession,
        *,
        user_id: str,
        gacha_type: str,
        quantity: int,
    ) -> list[GachaPullResultItem]:
        gacha_type = gacha_type.lower()
        if gacha_type not in GACHA_META:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid gacha_type")
        if quantity not in (1, 10):
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="quantity must be 1 or 10")

        meta = GACHA_META[gacha_type]
        cost_per_pull = float(meta["cost_ftk"])
        total_cost = cost_per_pull * quantity

        now = datetime.now(timezone.utc)
        seed = secrets.token_bytes(32)
        seed_hash = hashlib.sha256(seed).hexdigest()
        rng = Random(int.from_bytes(seed, "big"))

        async with db.begin():
            wallet = (
                await db.execute(
                    text(
                        """
                        SELECT ftk_balance, exp_points, level
                        FROM farm.game_wallets
                        WHERE user_id = :user_id::uuid
                        FOR UPDATE
                        """
                    ),
                    {"user_id": user_id},
                )
            ).mappings().first()
            if not wallet:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wallet not found")

            level = int(wallet["level"])
            if level < int(meta["level_required"]):
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Level too low for this gacha")

            pulls_this_month = await self._count_pulls_this_month(db, user_id, gacha_type)
            if pulls_this_month + quantity > int(meta["pull_limit_per_month"]):
                raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Monthly pull limit reached")

            balance_before = float(wallet["ftk_balance"])
            if balance_before < total_cost:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Insufficient FTK balance")

            pity = await self.pity_counter(db, user_id)
            pity_rare_counter = pity.pulls_since_last_rare

            batch_id = secrets.token_hex(16)
            results: list[GachaPullResultItem] = []
            audit_rolls: list[dict] = []

            balance_after = balance_before
            for _ in range(quantity):
                rarity = _weighted_choice(rng, RARITY_WEIGHTS[gacha_type])
                # Pity: after 50 pulls without rare-or-better, guarantee rare-or-better.
                if pity_rare_counter >= 50 and rarity not in RARE_OR_BETTER:
                    rarity = "rare"

                item = await self._pick_item_by_rarity(db, rarity)
                if not item:
                    raise HTTPException(
                        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                        detail=f"No items available for rarity '{rarity}'",
                    )

                had_item = await self._user_has_item(db, user_id, item.id, for_update=True)
                await self._add_user_item(db, user_id, item.id, source_type="gacha", quantity=1)

                # Per-pull record
                await db.execute(
                    text(
                        """
                        INSERT INTO farm.gacha_pulls (
                            id, user_id, gacha_type, cost_ftk, item_received_id, pulled_at, tx_hash
                        ) VALUES (
                            gen_random_uuid(), :user_id::uuid, :gacha_type, :cost_ftk,
                            :item_received_id::uuid, :pulled_at, :tx_hash
                        )
                        """
                    ),
                    {
                        "user_id": user_id,
                        "gacha_type": gacha_type,
                        "cost_ftk": cost_per_pull,
                        "item_received_id": item.id,
                        "pulled_at": now,
                        "tx_hash": batch_id,
                    },
                )

                # Physical fulfillment: create order pending if schema supports it.
                if _is_physical_item(item):
                    await self._create_pending_order_if_possible(
                        db,
                        user_id=user_id,
                        item_def_id=item.id,
                        quantity=1,
                        notes=f"Auto-created from gacha batch {batch_id}",
                    )

                results.append(
                    GachaPullResultItem(
                        item_name=item.name,
                        rarity=item.rarity,
                        quantity=1,
                        is_new_item=not had_item,
                        item_image_url=item.image_url,
                        effect_description=_effect_description(item),
                    )
                )

                audit_rolls.append({"rarity": rarity, "item_def_id": item.id})

                balance_after -= cost_per_pull
                if item.rarity.lower() in RARE_OR_BETTER:
                    pity_rare_counter = 0
                else:
                    pity_rare_counter += 1

            # Deduct FTK once for batch.
            await db.execute(
                text("UPDATE farm.game_wallets SET ftk_balance = :balance_after WHERE user_id = :user_id::uuid"),
                {"user_id": user_id, "balance_after": balance_after},
            )
            await db.execute(
                text(
                    """
                    INSERT INTO farm.ftk_transactions (
                        id, user_id, amount, tx_type, reference_id, reference_type,
                        balance_before, balance_after, created_at, notes
                    ) VALUES (
                        gen_random_uuid(), :user_id::uuid, :amount, 'spend',
                        gen_random_uuid(), 'gacha_pull',
                        :balance_before, :balance_after, :created_at, :notes
                    )
                    """
                ),
                {
                    "user_id": user_id,
                    "amount": -total_cost,
                    "balance_before": balance_before,
                    "balance_after": balance_after,
                    "created_at": now,
                    "notes": self._build_audit_notes(
                        gacha_type=gacha_type,
                        quantity=quantity,
                        seed_hash=seed_hash,
                        batch_id=batch_id,
                        rolls=audit_rolls,
                    ),
                },
            )

        return results

    async def _get_user_level(self, db: AsyncSession, user_id: str) -> int:
        row = (
            await db.execute(
                text("SELECT level FROM farm.game_wallets WHERE user_id = :user_id::uuid LIMIT 1"),
                {"user_id": user_id},
            )
        ).mappings().first()
        if not row:
            return 1
        return int(row["level"])

    async def _count_pulls_this_month(self, db: AsyncSession, user_id: str, gacha_type: str) -> int:
        row = (
            await db.execute(
                text(
                    f"""
                    SELECT COUNT(*) AS cnt
                    FROM farm.gacha_pulls
                    WHERE user_id = :user_id::uuid
                      AND gacha_type = :gacha_type
                      AND pulled_at >= date_trunc('month', now())
                      AND pulled_at < (date_trunc('month', now()) + interval '1 month')
                    """
                ),
                {"user_id": user_id, "gacha_type": gacha_type},
            )
        ).mappings().first()
        return int(row["cnt"] if row else 0)

    async def _pick_item_by_rarity(self, db: AsyncSession, rarity: str) -> _ItemDef | None:
        # If you want different pools per gacha_type, add a column (e.g. "gacha_pool") and filter here.
        rows = (
            await db.execute(
                text(
                    """
                    SELECT
                        id::text AS id,
                        name,
                        rarity,
                        category,
                        effect_type,
                        effect_value,
                        image_url
                    FROM farm.item_definitions
                    WHERE LOWER(rarity) = LOWER(:rarity)
                    ORDER BY random()
                    LIMIT 1
                    """
                ),
                {"rarity": rarity},
            )
        ).mappings().first()
        if not rows:
            return None
        return _ItemDef(
            id=rows["id"],
            name=rows["name"],
            rarity=rows["rarity"],
            category=rows.get("category"),
            effect_type=rows.get("effect_type"),
            effect_value=float(rows["effect_value"]) if rows.get("effect_value") is not None else None,
            image_url=rows.get("image_url"),
        )

    async def _user_has_item(self, db: AsyncSession, user_id: str, item_def_id: str, *, for_update: bool) -> bool:
        lock = " FOR UPDATE" if for_update else ""
        row = (
            await db.execute(
                text(
                    f"""
                    SELECT 1
                    FROM farm.user_items
                    WHERE user_id = :user_id::uuid
                      AND item_def_id = :item_def_id::uuid
                    LIMIT 1
                    {lock}
                    """
                ),
                {"user_id": user_id, "item_def_id": item_def_id},
            )
        ).mappings().first()
        return row is not None

    async def _add_user_item(self, db: AsyncSession, user_id: str, item_def_id: str, *, source_type: str, quantity: int) -> None:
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

    async def _create_pending_order_if_possible(
        self,
        db: AsyncSession,
        *,
        user_id: str,
        item_def_id: str,
        quantity: int,
        notes: str,
    ) -> None:
        # Best-effort: only insert if columns exist and required NOT NULL fields are covered.
        cols = (
            await db.execute(
                text(
                    """
                    SELECT column_name, is_nullable, column_default
                    FROM information_schema.columns
                    WHERE table_schema = 'farm'
                      AND table_name = 'orders'
                    """
                )
            )
        ).mappings().all()
        if not cols:
            return

        col_names = {c["column_name"] for c in cols}
        required = {c["column_name"] for c in cols if c["is_nullable"] == "NO" and c["column_default"] is None}

        # Try a conservative insert set.
        insert_data: dict[str, object] = {}
        if "id" in col_names:
            insert_data["id"] = None  # use gen_random_uuid()
        if "user_id" in col_names:
            insert_data["user_id"] = user_id
        if "status" in col_names:
            insert_data["status"] = "pending"
        if "created_at" in col_names:
            insert_data["created_at"] = None  # now()
        if "notes" in col_names:
            insert_data["notes"] = notes
        if "item_def_id" in col_names:
            insert_data["item_def_id"] = item_def_id
        if "quantity" in col_names:
            insert_data["quantity"] = quantity

        if not required.issubset(set(insert_data.keys())):
            return

        # Build SQL with server-side defaults for id/created_at when possible.
        columns: list[str] = []
        values: list[str] = []
        params: dict[str, object] = {}
        for k, v in insert_data.items():
            if k == "id":
                columns.append("id")
                values.append("gen_random_uuid()")
            elif k == "created_at":
                columns.append("created_at")
                values.append("now()")
            else:
                columns.append(k)
                values.append(f":{k}")
                params[k] = v

        sql = f"INSERT INTO farm.orders ({', '.join(columns)}) VALUES ({', '.join(values)})"
        await db.execute(text(sql), params)

    def _build_audit_notes(
        self,
        *,
        gacha_type: str,
        quantity: int,
        seed_hash: str,
        batch_id: str,
        rolls: list[dict],
    ) -> str:
        payload = {
            "event": "gacha_pull",
            "gacha_type": gacha_type,
            "quantity": quantity,
            "seed_sha256": seed_hash,
            "batch_id": batch_id,
            "rolls": rolls,
        }
        text_payload = json.dumps(payload, separators=(",", ":"), ensure_ascii=False)
        # Keep notes reasonably sized.
        if len(text_payload) > 1800:
            digest = hashlib.sha256(text_payload.encode("utf-8")).hexdigest()
            return json.dumps(
                {
                    "event": "gacha_pull",
                    "batch_id": batch_id,
                    "seed_sha256": seed_hash,
                    "rolls_sha256": digest,
                },
                separators=(",", ":"),
                ensure_ascii=False,
            )
        return text_payload

