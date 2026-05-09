from __future__ import annotations

import asyncio
import json
from typing import Any

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect, status

from api.core.redis import WS_EVENTS_CHANNEL, redis_client
from api.core.realtime import manager
from api.core.security import verify_jwt_token


router = APIRouter(prefix="/ws", tags=["websocket"])


HEARTBEAT_SECONDS = 30
CLIENT_RECONNECT_AFTER_MS = 3000
SUPPORTED_SERVER_EVENTS = {
    "ftk_update",
    "health_score_update",
    "mission_progress",
    "market_sold",
    "market_bought",
    "achievement_unlocked",
    "chicken_alert",
    "leaderboard_update",
}


async def _heartbeat_loop(websocket: WebSocket) -> None:
    while True:
        await asyncio.sleep(HEARTBEAT_SECONDS)
        await websocket.send_text(json.dumps({"type": "ping"}))


async def _handle_client_message(user_id: str, websocket: WebSocket, message: dict[str, Any]) -> None:
    event_type = message.get("type")
    if event_type == "ping":
        await websocket.send_text(json.dumps({"type": "pong"}))
        return

    payload = message.get("data") if isinstance(message.get("data"), dict) else {}
    if event_type == "subscribe_chicken":
        chicken_id = payload.get("chicken_id")
        if chicken_id:
            await manager.subscribe_chicken(websocket, str(chicken_id))
            await websocket.send_text(
                json.dumps({"type": "subscribed_chicken", "data": {"chicken_id": str(chicken_id)}})
            )
        return

    if event_type == "unsubscribe_chicken":
        chicken_id = payload.get("chicken_id")
        if chicken_id:
            await manager.unsubscribe_chicken(websocket, str(chicken_id))
            await websocket.send_text(
                json.dumps({"type": "unsubscribed_chicken", "data": {"chicken_id": str(chicken_id)}})
            )
        return

    await websocket.send_text(json.dumps({"type": "error", "data": {"message": f"Unsupported event: {event_type}"}}))


@router.websocket("")
async def game_ws(websocket: WebSocket) -> None:
    token = websocket.query_params.get("token")
    if not token:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return
    try:
        claims = verify_jwt_token(token, expected_type="access")
    except HTTPException:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return
    user_id = claims.get("sub")
    if not user_id:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    connected = await manager.connect(user_id, websocket)
    if not connected:
        await websocket.send_text(
            json.dumps(
                {
                    "type": "error",
                    "data": {
                        "message": "Too many connections",
                        "max_connections_per_user": manager.max_connections_per_user,
                        "reconnect_after_ms": CLIENT_RECONNECT_AFTER_MS,
                    },
                }
            )
        )
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    heartbeat_task = asyncio.create_task(_heartbeat_loop(websocket))
    await websocket.send_text(
        json.dumps(
            {
                "type": "connected",
                "data": {
                    "room": user_id,
                    "reconnect_after_ms": CLIENT_RECONNECT_AFTER_MS,
                    "heartbeat_seconds": HEARTBEAT_SECONDS,
                },
            }
        )
    )
    try:
        while True:
            raw = await websocket.receive_text()
            try:
                payload = json.loads(raw)
            except json.JSONDecodeError:
                await websocket.send_text(json.dumps({"type": "error", "data": {"message": "Invalid JSON payload"}}))
                continue
            if not isinstance(payload, dict):
                await websocket.send_text(json.dumps({"type": "error", "data": {"message": "Payload must be object"}}))
                continue
            await _handle_client_message(user_id, websocket, payload)
    except WebSocketDisconnect:
        pass
    finally:
        heartbeat_task.cancel()
        try:
            await heartbeat_task
        except BaseException:
            pass
        await manager.disconnect(user_id, websocket)


async def run_ws_broker_subscriber() -> None:
    pubsub = redis_client.pubsub()
    await pubsub.subscribe(WS_EVENTS_CHANNEL)
    try:
        while True:
            message = await pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
            if not message:
                await asyncio.sleep(0.05)
                continue
            raw = message.get("data")
            if not raw:
                continue
            try:
                payload = json.loads(raw)
            except Exception:
                continue

            room = payload.get("room") or payload.get("user_id")
            event = payload.get("event") if isinstance(payload.get("event"), dict) else payload.get("data")
            if not room or not isinstance(event, dict):
                continue

            event_type = event.get("type")
            if not isinstance(event_type, str) or event_type not in SUPPORTED_SERVER_EVENTS:
                continue

            await manager.emit_to_user(str(room), event)
    finally:
        await pubsub.unsubscribe(WS_EVENTS_CHANNEL)
        await pubsub.aclose()

