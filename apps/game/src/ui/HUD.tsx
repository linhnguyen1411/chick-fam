import { useEffect } from "react";
import { EventBus } from "../game/EventBus";
import { useWalletStore } from "../stores/walletStore";

// HUD bar (40px) — Phaser MainScene đã vẽ trực tiếp.
// React HUD chỉ chịu trách nhiệm sync dynamic data sang Phaser qua EventBus.
export function HUD(): null {
  const ftkBalance = useWalletStore((s) => s.ftkBalance);
  const level = useWalletStore((s) => s.level);
  const streak = useWalletStore((s) => s.streak);

  useEffect(() => {
    EventBus.emit("hud-update", { ftkBalance, level, streak });
  }, [ftkBalance, level, streak]);

  return null;
}
