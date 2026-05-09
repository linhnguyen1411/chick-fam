from __future__ import annotations

import asyncio
import json
from collections import defaultdict
from typing import Any

from fastapi import WebSocket


class ConnectionManager:
    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self._connections: dict[str, set[WebSocket]] = defaultdict(set)
        self._subscriptions: dict[WebSocket, set[str]] = defaultdict(set)
        self.max_connections_per_user = 3

    async def connect(self, user_id: str, websocket: WebSocket) -> bool:
        await websocket.accept()
        async with self._lock:
            if len(self._connections[user_id]) >= self.max_connections_per_user:
                return False
            self._connections[user_id].add(websocket)
            self._subscriptions[websocket] = set()
        return True

    async def disconnect(self, user_id: str, websocket: WebSocket) -> None:
        async with self._lock:
            if user_id in self._connections:
                self._connections[user_id].discard(websocket)
                if not self._connections[user_id]:
                    del self._connections[user_id]
            if websocket in self._subscriptions:
                del self._subscriptions[websocket]

    async def subscribe_chicken(self, websocket: WebSocket, chicken_id: str) -> None:
        async with self._lock:
            self._subscriptions[websocket].add(chicken_id)

    async def unsubscribe_chicken(self, websocket: WebSocket, chicken_id: str) -> None:
        async with self._lock:
            if websocket in self._subscriptions:
                self._subscriptions[websocket].discard(chicken_id)

    async def emit_to_user(self, user_id: str, event: dict[str, Any]) -> None:
        message = json.dumps(event, separators=(",", ":"), ensure_ascii=False)
        async with self._lock:
            conns = list(self._connections.get(user_id, set()))
            subs_snapshot = {ws: set(self._subscriptions.get(ws, set())) for ws in conns}

        chicken_id = None
        payload = event.get("data")
        if isinstance(payload, dict):
            chicken_id = payload.get("chicken_id")

        for ws in conns:
            # If this event is chicken-specific, deliver only when subscribed.
            if chicken_id is not None:
                if chicken_id not in subs_snapshot.get(ws, set()):
                    continue
            try:
                await ws.send_text(message)
            except Exception:
                # Drop broken connections.
                await self.disconnect(user_id, ws)


manager = ConnectionManager()

