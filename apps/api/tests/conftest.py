from __future__ import annotations

from collections.abc import Generator
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
from typing import Any

import pytest
from fastapi import Header
from fastapi.testclient import TestClient

from api.core.database import get_db
from api.core.security import get_current_user
from api.main import app


class _MappingsResult:
    def __init__(self, rows: list[dict[str, Any]]):
        self._rows = rows

    def first(self) -> dict[str, Any] | None:
        return self._rows[0] if self._rows else None

    def all(self) -> list[dict[str, Any]]:
        return self._rows


class _ScalarResult:
    def __init__(self, values: list[Any]):
        self._values = values

    def all(self) -> list[Any]:
        return self._values


class FakeResult:
    def __init__(self, rows: list[dict[str, Any]] | None = None, scalar: Any | None = None):
        self._rows = rows or []
        self._scalar = scalar

    def mappings(self) -> _MappingsResult:
        return _MappingsResult(self._rows)

    def scalar_one(self) -> Any:
        return self._scalar

    def scalars(self) -> _ScalarResult:
        return _ScalarResult([r.get("rarity") for r in self._rows])


class FakeAsyncSession:
    """
    Minimal in-memory fake DB used by route integration tests.
    It only supports SQL patterns covered by tests in this folder.
    """

    def __init__(self) -> None:
        now = datetime.now(timezone.utc)
        self.users: dict[str, dict[str, Any]] = {
            "user-1": {
                "id": "user-1",
                "email": "user1@example.com",
                "password_hash": "$2b$12$J9A7g4gF1jXv6rJYzY4S9ORm3uW4zYh8YQKqM.9x9V9/3RzA0KfCG",  # "password123"
                "wallet_address": "0xabc",
            },
            "user-2": {
                "id": "user-2",
                "email": "user2@example.com",
                "password_hash": "$2b$12$J9A7g4gF1jXv6rJYzY4S9ORm3uW4zYh8YQKqM.9x9V9/3RzA0KfCG",
                "wallet_address": "0xdef",
            },
        }
        self.wallets: dict[str, dict[str, Any]] = {
            "user-1": {"id": "w1", "ftk_balance": 1200.0, "exp_points": 260, "level": 3},
            "user-2": {"id": "w2", "ftk_balance": 950.0, "exp_points": 180, "level": 2},
        }
        self.streaks: dict[str, dict[str, Any]] = {
            "user-1": {"current_streak": 2, "longest_streak": 5, "last_login_date": date.today() - timedelta(days=1)},
        }
        self.chickens: list[dict[str, Any]] = [
            {
                "id": "11111111-1111-1111-1111-111111111111",
                "user_id": "user-1",
                "nft_token_id": "nft-1",
                "name": "Coco",
                "health_score": 82,
                "weight_kg": 2.1,
                "age_days": 110,
                "zone": "zone2",
                "status": "active",
                "nft_tier": "Premium",
                "live_cam_url": "https://cam.local/1",
                "last_fed_at": now - timedelta(hours=4),
                "steps_today": 234,
                "owner_since": now - timedelta(days=100),
                "chip_id": "chip-1",
                "created_at": now - timedelta(days=100),
            },
            {
                "id": "22222222-2222-2222-2222-222222222222",
                "user_id": "user-2",
                "nft_token_id": "nft-2",
                "name": "Bibi",
                "health_score": 90,
                "weight_kg": 1.9,
                "age_days": 90,
                "zone": "zone3",
                "status": "public",
                "nft_tier": "Silver",
                "live_cam_url": "https://cam.local/2",
                "last_fed_at": now - timedelta(hours=8),
                "steps_today": 180,
                "owner_since": now - timedelta(days=90),
                "chip_id": "chip-2",
                "created_at": now - timedelta(days=90),
            },
        ]
        self.user_items: dict[tuple[str, str], int] = {("user-1", "item-1"): 3}
        self.ftk_transactions: list[dict[str, Any]] = [
            {
                "id": "tx-1",
                "user_id": "user-1",
                "amount": 50.0,
                "tx_type": "earn",
                "reference_id": None,
                "reference_type": "mission",
                "balance_before": 1150.0,
                "balance_after": 1200.0,
                "created_at": now - timedelta(hours=2),
                "notes": "test",
            }
        ]

    @contextmanager
    def begin(self) -> Generator[None, None, None]:
        yield

    async def execute(self, statement: Any, params: dict[str, Any] | None = None) -> FakeResult:
        params = params or {}
        sql = str(statement)
        sql_l = sql.lower()

        if "from farm.users" in sql_l and "where email" in sql_l:
            email = params.get("email")
            row = next((u for u in self.users.values() if u["email"] == email), None)
            return FakeResult([{"id": row["id"], "password_hash": row["password_hash"]}] if row else [])

        if "from farm.users" in sql_l and "where wallet_address" in sql_l:
            wa = params.get("wallet_address")
            row = next((u for u in self.users.values() if u["wallet_address"] == wa), None)
            return FakeResult([{"id": row["id"]}] if row else [])

        if "insert into farm.game_wallets" in sql_l:
            user_id = params["user_id"]
            self.wallets.setdefault(user_id, {"id": f"w-{user_id}", "ftk_balance": 0.0, "exp_points": 0, "level": 1})
            return FakeResult()

        if "from farm.game_wallets" in sql_l and "where user_id" in sql_l:
            user_id = params["user_id"]
            wallet = self.wallets.get(user_id)
            if not wallet:
                return FakeResult([])
            return FakeResult(
                [
                    {
                        "id": wallet["id"],
                        "ftk_balance": wallet["ftk_balance"],
                        "exp_points": wallet["exp_points"],
                        "level": wallet["level"],
                    }
                ]
            )

        if "from farm.user_streaks" in sql_l and "where user_id" in sql_l:
            user_id = params["user_id"]
            streak = self.streaks.get(user_id)
            return FakeResult([streak] if streak else [])

        if "insert into farm.user_streaks" in sql_l:
            user_id = params["user_id"]
            self.streaks[user_id] = {"current_streak": 0, "longest_streak": 0, "last_login_date": None, "streak_multiplier": 1.0}
            return FakeResult()

        if "update farm.user_streaks" in sql_l:
            user_id = params["user_id"]
            s = self.streaks.setdefault(user_id, {})
            s.update(
                {
                    "current_streak": params["current_streak"],
                    "longest_streak": params["longest_streak"],
                    "last_login_date": params["today"],
                    "streak_multiplier": params["multiplier"],
                }
            )
            return FakeResult()

        if "update farm.game_wallets set ftk_balance" in sql_l and "exp_points" not in sql_l:
            user_id = params["user_id"]
            self.wallets[user_id]["ftk_balance"] = float(params["new_balance"])
            return FakeResult()

        if "select count(*) from farm.chickens" in sql_l:
            user_id = params["user_id"]
            count = sum(1 for c in self.chickens if c["user_id"] == user_id)
            return FakeResult(scalar=count)

        if "sum(quantity)" in sql_l and "from farm.user_items" in sql_l:
            user_id = params["user_id"]
            qty = sum(v for (uid, _), v in self.user_items.items() if uid == user_id)
            return FakeResult(scalar=qty)

        if "from farm.ftk_transactions" in sql_l and "where user_id" in sql_l:
            user_id = params["user_id"]
            rows = [t for t in self.ftk_transactions if t["user_id"] == user_id]
            tx_type = params.get("tx_type")
            if tx_type:
                rows = [r for r in rows if r["tx_type"] == tx_type]
            rows.sort(key=lambda r: r["created_at"], reverse=True)
            return FakeResult(rows)

        if "insert into farm.ftk_transactions" in sql_l:
            self.ftk_transactions.append(
                {
                    "id": f"tx-{len(self.ftk_transactions) + 1}",
                    "user_id": params["user_id"],
                    "amount": float(params.get("amount", 0)),
                    "tx_type": "earn",
                    "reference_id": params.get("reference_id"),
                    "reference_type": "daily_checkin",
                    "balance_before": float(params.get("balance_before", 0)),
                    "balance_after": float(params.get("balance_after", 0)),
                    "created_at": params.get("created_at", datetime.now(timezone.utc)),
                    "notes": params.get("notes"),
                }
            )
            return FakeResult()

        if "from farm.chickens c" in sql_l and "order by c.created_at desc" in sql_l:
            user_id = params.get("user_id")
            chicken_id = params.get("chicken_id")
            rows = self.chickens
            if user_id:
                rows = [c for c in rows if c["user_id"] == user_id]
            if chicken_id:
                rows = [c for c in rows if c["id"] == chicken_id]
            return FakeResult(rows)

        if "from farm.chicken_logs" in sql_l:
            return FakeResult([])

        if "from farm.user_chicken_badges" in sql_l:
            return FakeResult([])

        if "from farm.feeding_schedule" in sql_l:
            return FakeResult([])

        if "select live_cam_url, blockchain_metadata_url" in sql_l:
            return FakeResult([{"live_cam_url": None, "blockchain_metadata_url": "ipfs://meta"}])

        if "where c.status = 'public'" in sql_l and "from farm.chickens c" in sql_l:
            rows = sorted([c for c in self.chickens if c["status"] == "public"], key=lambda r: r["health_score"], reverse=True)
            return FakeResult(rows[: params.get("limit", 20)])

        if "update farm.chickens" in sql_l and "set last_fed_at" in sql_l:
            for c in self.chickens:
                if c["id"] == params["chicken_id"] and c["user_id"] == params["user_id"]:
                    c["last_fed_at"] = params["now"]
                    c["steps_today"] = (c.get("steps_today") or 0) + 1
            return FakeResult()

        if "insert into farm.chicken_logs" in sql_l:
            return FakeResult()

        if "count(*) as cnt" in sql_l and "from farm.chicken_logs" in sql_l:
            return FakeResult([{"cnt": 0}])

        if "from farm.subscriptions" in sql_l:
            return FakeResult([])

        return FakeResult([])


@pytest.fixture
def fake_db() -> FakeAsyncSession:
    return FakeAsyncSession()


@pytest.fixture
def test_user() -> dict[str, Any]:
    return {"id": "user-1", "email": "user1@example.com", "password": "password123"}


@pytest.fixture
def test_chicken() -> dict[str, Any]:
    return {"id": "11111111-1111-1111-1111-111111111111", "user_id": "user-1"}


@pytest.fixture
def auth_headers() -> dict[str, str]:
    return {"Authorization": "Bearer test-token"}


@pytest.fixture
def client(fake_db: FakeAsyncSession, monkeypatch: pytest.MonkeyPatch) -> Generator[TestClient, None, None]:
    async def _get_db_override() -> Generator[FakeAsyncSession, None, None]:
        yield fake_db

    async def _current_user_override(x_test_user: str | None = Header(default=None)) -> dict[str, Any]:
        uid = x_test_user or "user-1"
        return {"id": uid, "claims": {"sub": uid}}

    async def _noop_rate_limit(_: str) -> None:
        return None

    async def _noop_mqtt(**_: Any) -> None:
        return None

    # Disable external side effects for tests.
    import api.routers.auth as auth_router
    import api.routers.game_wallet as wallet_router
    import api.routers.chickens as chickens_router
    import api.routers.gacha as gacha_router
    import api.routers.market as market_router
    import api.routers.missions as missions_router

    monkeypatch.setattr(auth_router, "enforce_user_rate_limit", _noop_rate_limit)
    monkeypatch.setattr(wallet_router, "enforce_user_rate_limit", _noop_rate_limit)
    monkeypatch.setattr(chickens_router, "enforce_user_rate_limit", _noop_rate_limit)
    monkeypatch.setattr(gacha_router, "enforce_user_rate_limit", _noop_rate_limit)
    monkeypatch.setattr(market_router, "enforce_user_rate_limit", _noop_rate_limit)
    monkeypatch.setattr(missions_router, "enforce_user_rate_limit", _noop_rate_limit)
    monkeypatch.setattr(chickens_router, "mqtt_publish", _noop_mqtt)

    app.dependency_overrides[get_db] = _get_db_override
    app.dependency_overrides[get_current_user] = _current_user_override

    with TestClient(app) as tc:
        yield tc

    app.dependency_overrides.clear()


def assert_envelope(response_json: dict[str, Any]) -> None:
    assert "success" in response_json
    assert "data" in response_json
    assert "error" in response_json
    assert "timestamp" in response_json

