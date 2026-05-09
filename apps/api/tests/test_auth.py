from __future__ import annotations

from typing import Any

import api.routers.auth as auth_router
from tests.conftest import assert_envelope


def test_login_with_email_password(client, monkeypatch) -> None:
    monkeypatch.setattr(auth_router.pwd_context, "verify", lambda password, _: password == "password123")

    res = client.post(
        "/api/v1/game/auth/login",
        json={"email": "user1@example.com", "password": "password123"},
    )
    payload = res.json()
    assert res.status_code == 200
    assert_envelope(payload)
    assert payload["success"] is True
    assert "access_token" in payload["data"]
    assert "refresh_token" in payload["data"]


def test_login_with_wallet_signature(client) -> None:
    res = client.post(
        "/api/v1/game/auth/login",
        json={"wallet_address": "0xabc", "signature": "signed:0xabc"},
    )
    payload = res.json()
    assert res.status_code == 200
    assert payload["success"] is True
    assert "access_token" in payload["data"]


def test_refresh_token_flow(client, monkeypatch) -> None:
    monkeypatch.setattr(auth_router, "verify_jwt_token", lambda *_args, **_kwargs: {"sub": "123e4567-e89b-12d3-a456-426614174000"})
    monkeypatch.setattr(auth_router, "create_access_token", lambda _uid: "new-access-token")

    res = client.post("/api/v1/game/auth/refresh", json={"refresh_token": "refresh-token"})
    payload = res.json()
    assert res.status_code == 200
    assert payload["success"] is True
    assert payload["data"]["access_token"] == "new-access-token"


def test_login_validation_error_when_missing_credentials(client) -> None:
    res = client.post("/api/v1/game/auth/login", json={})
    payload = res.json()
    assert res.status_code == 422
    assert payload["success"] is False
    assert payload["error"]["code"] == "HTTP_422"
