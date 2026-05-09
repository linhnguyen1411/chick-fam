from __future__ import annotations

from tests.conftest import assert_envelope


def test_wallet_me_returns_overview(client, auth_headers) -> None:
    res = client.get("/api/v1/game/wallet/me", headers=auth_headers)
    payload = res.json()
    assert res.status_code == 200
    assert_envelope(payload)
    assert payload["success"] is True
    data = payload["data"]
    assert {"ftk_balance", "exp_points", "level", "streak", "chickens_owned", "items_count"} <= set(data.keys())


def test_wallet_transactions_filter_by_type(client, auth_headers) -> None:
    res = client.get("/api/v1/game/wallet/transactions?type=earn&page=1&limit=20", headers=auth_headers)
    payload = res.json()
    assert res.status_code == 200
    assert payload["success"] is True
    txs = payload["data"]
    assert isinstance(txs, list)
    assert all(tx["tx_type"] == "earn" for tx in txs)


def test_wallet_transactions_invalid_type(client, auth_headers) -> None:
    res = client.get("/api/v1/game/wallet/transactions?type=invalid", headers=auth_headers)
    payload = res.json()
    assert res.status_code == 422
    assert payload["success"] is False


def test_daily_checkin_idempotent(client, auth_headers) -> None:
    first = client.post("/api/v1/game/wallet/daily-checkin", headers=auth_headers)
    first_payload = first.json()
    assert first.status_code == 200
    assert first_payload["success"] is True

    second = client.post("/api/v1/game/wallet/daily-checkin", headers=auth_headers)
    second_payload = second.json()
    assert second.status_code == 200
    assert second_payload["success"] is True
    assert second_payload["data"]["ftk_earned"] in (0.0, first_payload["data"]["ftk_earned"])
