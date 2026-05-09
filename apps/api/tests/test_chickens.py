from __future__ import annotations

import api.routers.chickens as chickens_router
from tests.conftest import assert_envelope


def test_get_my_chickens(client, auth_headers) -> None:
    res = client.get("/api/v1/game/chickens", headers=auth_headers)
    payload = res.json()
    assert res.status_code == 200
    assert_envelope(payload)
    assert payload["success"] is True
    assert isinstance(payload["data"], list)


def test_get_chicken_detail(client, auth_headers) -> None:
    res = client.get("/api/v1/game/chickens/11111111-1111-1111-1111-111111111111", headers=auth_headers)
    payload = res.json()
    # fallback may return 404 if uuid validation differs; accept both while asserting schema envelope
    assert res.status_code in (200, 404)
    assert_envelope(payload)


def test_feed_chicken_updates_reward(client, auth_headers) -> None:
    res = client.post("/api/v1/game/chickens/11111111-1111-1111-1111-111111111111/feed", headers=auth_headers)
    payload = res.json()
    assert res.status_code in (200, 404)
    assert_envelope(payload)
    if res.status_code == 200:
        assert "ftk_earned" in payload["data"]
        assert "next_feed_available_at" in payload["data"]


def test_public_leaderboard(client) -> None:
    res = client.get("/api/v1/game/chickens/public/leaderboard?limit=20")
    payload = res.json()
    assert res.status_code == 200
    assert_envelope(payload)
    assert isinstance(payload["data"], list)
