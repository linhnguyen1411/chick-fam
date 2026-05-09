from __future__ import annotations

from api.schemas.game import AchievementView, MissionClaimResponse, MissionView
import api.routers.missions as missions_router
from tests.conftest import assert_envelope


def test_daily_and_weekly_generation(client, auth_headers, monkeypatch) -> None:
    async def _daily(_db, _user_id):
        return [
            MissionView(
                mission_id="m1",
                name="Feed 3 chickens",
                description="daily test",
                target=3,
                current_progress=1,
                reward_ftk=20,
                reward_exp=10,
                is_completed=False,
                reward_claimed=False,
            )
        ]

    async def _weekly(_db, _user_id):
        return [
            MissionView(
                mission_id="w1",
                name="Sell 5 items",
                description="weekly test",
                target=5,
                current_progress=2,
                reward_ftk=100,
                reward_exp=40,
                is_completed=False,
                reward_claimed=False,
            )
        ]

    monkeypatch.setattr(missions_router.mission_service, "list_daily", _daily)
    monkeypatch.setattr(missions_router.mission_service, "list_weekly", _weekly)

    daily = client.get("/api/v1/game/missions/daily", headers=auth_headers)
    weekly = client.get("/api/v1/game/missions/weekly", headers=auth_headers)
    assert daily.status_code == 200
    assert weekly.status_code == 200
    assert daily.json()["data"][0]["mission_id"] == "m1"
    assert weekly.json()["data"][0]["mission_id"] == "w1"


def test_claim_and_achievements(client, auth_headers, monkeypatch) -> None:
    async def _claim(_db, _user_id, mission_id):
        return MissionClaimResponse(
            ftk_earned=50,
            exp_earned=20,
            item_earned_if_any=None,
            new_level_if_leveled_up=4,
        )

    async def _achievements(_db, _user_id):
        return [
            AchievementView(
                achievement_id="a1",
                name="First Feed",
                description="test",
                condition_type="chicken_fed",
                condition_value=1,
                reward_ftk=10,
                reward_exp=5,
                badge_image_url=None,
                is_earned=True,
                earned_at="2026-01-01T00:00:00Z",
            )
        ]

    monkeypatch.setattr(missions_router.mission_service, "claim", _claim)
    monkeypatch.setattr(missions_router.mission_service, "achievements", _achievements)

    claim = client.post("/api/v1/game/missions/m1/claim", headers=auth_headers)
    ach = client.get("/api/v1/game/achievements", headers=auth_headers)
    assert claim.status_code == 200
    assert ach.status_code == 200
    assert claim.json()["data"]["ftk_earned"] == 50
    assert ach.json()["data"][0]["is_earned"] is True


def test_internal_progress_update_requires_api_key(client, monkeypatch) -> None:
    async def _publish(**_kwargs):
        return None

    async def _apply(_db, **_kwargs):
        return None

    monkeypatch.setattr(missions_router.mission_service, "publish_progress_update", _publish)
    monkeypatch.setattr(missions_router.mission_service, "apply_progress_update", _apply)

    denied = client.post(
        "/api/v1/game/missions/progress/update",
        json={"user_id": "user-1", "event_type": "chicken_fed", "value": 1},
    )
    assert denied.status_code == 403

    allowed = client.post(
        "/api/v1/game/missions/progress/update",
        headers={"X-Internal-Api-Key": "change-me-internal-key"},
        json={"user_id": "user-1", "event_type": "chicken_fed", "value": 1},
    )
    assert allowed.status_code == 200
    assert allowed.json()["data"]["status"] == "queued"
