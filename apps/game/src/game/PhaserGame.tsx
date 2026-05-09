import Phaser from "phaser";
import type { CSSProperties, ReactElement } from "react";
import { useEffect, useRef, useState } from "react";
import { useChickens } from "../hooks/useChickens";
import { useMarket } from "../hooks/useMarket";
import { useWebSocket } from "../hooks/useWebSocket";
import { HUD } from "../ui/HUD";
import { Inventory } from "../ui/Inventory";
import { MissionPanel } from "../ui/MissionPanel";
import { MarketScene } from "../ui/MarketScene";
import { NotificationToast } from "../ui/NotificationToast";
import { GachaUI } from "../ui/GachaUI";
import { createGameConfig } from "./config";
import { EventBus } from "./EventBus";

export function PhaserGame(): ReactElement {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<Phaser.Game | null>(null);
  const [inventoryOpen, setInventoryOpen] = useState(false);

  useWebSocket();
  useChickens();
  useMarket();

  useEffect(() => {
    if (!containerRef.current) return;
    const game = new Phaser.Game(createGameConfig(containerRef.current));
    gameRef.current = game;
    return () => {
      game.destroy(true);
      gameRef.current = null;
    };
  }, []);

  // HMR: khi bất kỳ module nào trong src/game/** thay đổi → reload trang.
  // Phaser không hỗ trợ hot-replace scene; cách an toàn nhất là full reload.
  useEffect(() => {
    if (!import.meta.hot) return;
    const handler = (): void => {
      window.location.reload();
    };
    import.meta.hot.on("vite:afterUpdate", handler);
    return () => {
      import.meta.hot?.off("vite:afterUpdate", handler);
    };
  }, []);

  useEffect(() => {
    const offOpen = EventBus.on("open-inventory", () => setInventoryOpen(true));
    const offClose = EventBus.on("close-inventory", () => setInventoryOpen(false));
    return () => {
      offOpen();
      offClose();
    };
  }, []);

  const closeInventory = (): void => {
    setInventoryOpen(false);
    EventBus.emit("close-inventory");
  };

  return (
    <div style={rootStyle}>
      <div id="game-container" ref={containerRef} />
      <HUD />
      <MissionPanel />
      <GachaUI />
      <MarketScene />
      <NotificationToast />
      {inventoryOpen && <Inventory onClose={closeInventory} />}
    </div>
  );
}

const rootStyle: CSSProperties = {
  width: "100%",
  height: "100%",
  position: "relative",
  overflow: "hidden",
};
