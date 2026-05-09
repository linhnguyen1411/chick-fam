import Phaser from "phaser";
import { ChickenScene } from "./scenes/ChickenScene";
import { GachaScene } from "./scenes/GachaScene";
import { MainScene } from "./scenes/MainScene";
import { MarketScene } from "./scenes/MarketScene";
import { PreloadScene } from "./scenes/PreloadScene";

export function createGameConfig(parent: string | HTMLElement): Phaser.Types.Core.GameConfig {
  return {
    type: Phaser.AUTO,
    parent,
    backgroundColor: 0x0d0d1a,
    pixelArt: true,
    roundPixels: true,
    scene: [PreloadScene, MainScene, ChickenScene, MarketScene, GachaScene],
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: 1280,
      height: 720,
    },
    physics: {
      default: "arcade",
      arcade: {
        gravity: { y: 0, x: 0 },
        debug: false,
      },
    },
  };
}

