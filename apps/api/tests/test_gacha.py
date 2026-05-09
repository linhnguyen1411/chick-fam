from __future__ import annotations

from api.schemas.game import GachaHistoryItem, GachaPullResultItem, GachaTypeInfo, PityCounterData
import api.routers.gacha as gacha_router
from tests.conftest import assert_envelope


def test_gacha_types(client, auth_headers, monkeypatch) -> None:
    async def _fake_list_types(_db, _user_id):
        return [
            GachaTypeInfo(
                type="common",
                name="Common",
                cost_ftk=10,
                level_required=1,
                pull_limit_per_month=100,
                pulls_this_month=4,
                rarity_preview={"common": 60},
            )
        ]

    monkeypatch.setattr(gacha_router.gacha_service, "list_types", _fake_list_types)

    res = client.get("/api/v1/game/gacha/types", headers=auth_headers)
    payload = res.json()
    assert res.status_code == 200
    assert_envelope(payload)
    assert payload["data"][0]["type"] == "common"


def test_gacha_pull_common_premium_legendary(client, auth_headers, monkeypatch) -> None:
    async def _fake_pull(_db, user_id, gacha_type, quantity):
        return [
            GachaPullResultItem(
                item_name=f"{gacha_type}-item",
                rarity="rare" if gacha_type != "common" else "common",
                quantity=1,
                is_new_item=True,
                item_image_url=None,
                effect_description="bonus",
            )
            for _ in range(quantity)
        ]

    monkeypatch.setattr(gacha_router.gacha_service, "pull", _fake_pull)

    for gtype in ("common", "premium", "legendary"):
        res = client.post("/api/v1/game/gacha/pull", headers=auth_headers, json={"gacha_type": gtype, "quantity": 1})
        payload = res.json()
        assert res.status_code == 200
        assert payload["success"] is True
        assert payload["data"][0]["item_name"].startswith(gtype)


def test_gacha_history(client, auth_headers, monkeypatch) -> None:
    async def _fake_history(_db, _user_id, page, limit):
        return [
            GachaHistoryItem(
                id="h1",
                gacha_type="common",
                cost_ftk=10,
                item_received_id="it1",
                item_name="Corn Pack",
                rarity="common",
                pulled_at="2026-01-01T00:00:00Z",
                tx_hash="tx",
            )
        ]

    monkeypatch.setattr(gacha_router.gacha_service, "history", _fake_history)

    res = client.get("/api/v1/game/gacha/history?page=1&limit=20", headers=auth_headers)
    payload = res.json()
    assert res.status_code == 200
    assert payload["data"][0]["id"] == "h1"


def test_gacha_pity_counter(client, auth_headers, monkeypatch) -> None:
    async def _fake_pity(_db, _user_id):
        return PityCounterData(pulls_since_last_rare=49, pulls_since_last_legendary=120)

    monkeypatch.setattr(gacha_router.gacha_service, "pity_counter", _fake_pity)

    res = client.get("/api/v1/game/gacha/pity-counter", headers=auth_headers)
    payload = res.json()
    assert res.status_code == 200
    assert payload["data"]["pulls_since_last_rare"] == 49
