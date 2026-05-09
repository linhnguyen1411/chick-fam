import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuthStore } from "../stores/authStore";
import { useChickenStore } from "../stores/chickenStore";
import { useMarketStore } from "../stores/marketStore";
import { useMissionStore } from "../stores/missionStore";
import { useWalletStore } from "../stores/walletStore";

type WsIncomingEvent = {
  type?: string;
  data?: Record<string, unknown>;
};

type UseWebSocketResult = {
  isConnected: boolean;
  lastEvent: WsIncomingEvent | null;
  sendMessage: (payload: Record<string, unknown>) => void;
};

const HEARTBEAT_MS = 30_000;
const BACKOFF_START_MS = 1_000;
const BACKOFF_MAX_MS = 30_000;

export function useWebSocket(): UseWebSocketResult {
  const accessToken = useAuthStore((s) => s.accessToken);
  const [isConnected, setIsConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<WsIncomingEvent | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const reconnectDelayRef = useRef(BACKOFF_START_MS);
  const shouldReconnectRef = useRef(false);

  const socketUrl = useMemo(() => {
    if (!accessToken) return null;
    const base = (import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000").replace(/^http/, "ws");
    return `${base}/api/v1/game/ws?token=${encodeURIComponent(accessToken)}`;
  }, [accessToken]);

  const clearTimers = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (pingTimerRef.current !== null) {
      window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
  }, []);

  const sendMessage = useCallback((payload: Record<string, unknown>) => {
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify(payload));
  }, []);

  const dispatchEvent = useCallback((event: WsIncomingEvent) => {
    const data = event.data ?? {};
    switch (event.type) {
      case "ftk_update": {
        const reason = typeof data["reason"] === "string" ? data["reason"] : null;
        useWalletStore.getState().updateBalance({
          newBalance: Number(data["new_balance"] ?? 0),
          change: Number(data["change"] ?? 0),
          ...(reason ? { reason } : {}),
        });
        break;
      }
      case "health_score_update": {
        const chickenId = String(data["chicken_id"] ?? "");
        if (!chickenId) break;
        useChickenStore.getState().updateScore({
          chickenId,
          score: Number(data["score"] ?? 0),
          trend: String(data["trend"] ?? "stable"),
        });
        break;
      }
      case "mission_progress": {
        const missionId = String(data["mission_id"] ?? "");
        if (!missionId) break;
        useMissionStore.getState().updateProgress({
          missionId,
          progress: Number(data["progress"] ?? 0),
          completed: Boolean(data["completed"]),
        });
        break;
      }
      case "achievement_unlocked": {
        const reward = Number(data["reward_ftk"] ?? 0);
        const store = useWalletStore.getState();
        store.updateBalance({
          newBalance: store.ftkBalance + reward,
          change: reward,
          reason: "achievement_unlocked",
        });
        useMarketStore.getState().pushToast(`Achievement unlocked: ${String(data["name"] ?? "Unknown")}`);
        break;
      }
      case "market_sold": {
        useMarketStore.getState().pushToast("Market sold successfully");
        break;
      }
      case "chicken_alert": {
        const chickenId = String(data["chicken_id"] ?? "");
        if (!chickenId) break;
        useChickenStore.getState().pushAlert({
          chickenId,
          alertType: String(data["alert_type"] ?? "warning"),
          message: String(data["message"] ?? "Chicken alert"),
        });
        break;
      }
      default:
        break;
    }
  }, []);

  useEffect(() => {
    if (!socketUrl) {
      shouldReconnectRef.current = false;
      setIsConnected(false);
      clearTimers();
      wsRef.current?.close();
      wsRef.current = null;
      return;
    }

    shouldReconnectRef.current = true;

    const scheduleReconnect = (): void => {
      if (!shouldReconnectRef.current) return;
      const delay = reconnectDelayRef.current;
      reconnectTimerRef.current = window.setTimeout(() => {
        connect();
      }, delay);
      reconnectDelayRef.current = Math.min(delay * 2, BACKOFF_MAX_MS);
    };

    const connect = (): void => {
      clearTimers();
      const ws = new WebSocket(socketUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        reconnectDelayRef.current = BACKOFF_START_MS;
        setIsConnected(true);
        pingTimerRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" }));
          }
        }, HEARTBEAT_MS);
      };

      ws.onmessage = (event) => {
        let payload: WsIncomingEvent;
        try {
          payload = JSON.parse(event.data) as WsIncomingEvent;
        } catch {
          return;
        }
        setLastEvent(payload);
        dispatchEvent(payload);
        window.dispatchEvent(new CustomEvent("ws:event", { detail: payload }));
      };

      ws.onclose = () => {
        setIsConnected(false);
        clearTimers();
        scheduleReconnect();
      };

      ws.onerror = () => {
        setIsConnected(false);
      };
    };

    connect();

    return () => {
      shouldReconnectRef.current = false;
      setIsConnected(false);
      clearTimers();
      const currentSocket = wsRef.current;
      wsRef.current = null;
      if (currentSocket) {
        currentSocket.onopen = null;
        currentSocket.onmessage = null;
        currentSocket.onclose = null;
        currentSocket.onerror = null;
        currentSocket.close();
      }
    };
  }, [socketUrl, clearTimers, dispatchEvent]);

  return { isConnected, lastEvent, sendMessage };
}

