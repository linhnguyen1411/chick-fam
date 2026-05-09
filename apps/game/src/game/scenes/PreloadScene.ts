import Phaser from "phaser";
import { PixelTheme } from "../PixelTheme";

export class PreloadScene extends Phaser.Scene {
  static KEY = "PreloadScene";

  constructor() {
    super({ key: PreloadScene.KEY });
  }

  preload(): void {
    const W = this.scale.width;
    const H = this.scale.height;

    this.cameras.main.setBackgroundColor(PixelTheme.colors.bgDeep);

    this.add
      .text(W / 2, H / 2 - 80, "FARM NFT", {
        ...PixelTheme.textStyle("xl", PixelTheme.colors.ftkGold),
        align: "center",
      })
      .setOrigin(0.5);

    const barW = 400;
    const barH = 20;
    const barX = W / 2 - barW / 2;
    const barY = H / 2;

    const border = this.add.graphics();
    border.lineStyle(2, PixelTheme.colors.borderBright, 1);
    border.strokeRect(barX - 2, barY - 2, barW + 4, barH + 4);

    const bar = this.add.graphics();

    const loadText = this.add
      .text(W / 2, barY + 36, "LOADING...", PixelTheme.textStyle("xs", PixelTheme.colors.textGray))
      .setOrigin(0.5);

    this.load.on("progress", (value: number) => {
      bar.clear();
      bar.fillStyle(PixelTheme.colors.borderBright, 1);
      bar.fillRect(barX, barY, barW * value, barH);
      loadText.setText(`LOADING... ${Math.floor(value * 100)}%`);
    });

    this.load.on("complete", () => {
      this.createAnimations();
      this.scene.start("MainScene");
    });

    this.load.image("tileset", "/assets/tileset.png");
    this.load.spritesheet("chickens", "/assets/chicken-spritesheet.png", {
      frameWidth: 16,
      frameHeight: 16,
    });
    this.load.spritesheet("clouds", "/assets/cloud-sheet.png", {
      frameWidth: 32,
      frameHeight: 32,
    });
    this.load.image("ui-sheet", "/assets/ui-sheet.png");
    this.load.spritesheet("player", "/assets/player.png", {
      frameWidth: 16,
      frameHeight: 16,
    });
    this.load.spritesheet("pickups", "/assets/pickup-sheet.png", {
      frameWidth: 16,
      frameHeight: 16,
    });
    this.load.spritesheet("crops", "/assets/crop-sheet.png", {
      frameWidth: 16,
      frameHeight: 16,
    });
    this.load.spritesheet("portal", "/assets/portal-sheet.png", {
      frameWidth: 32,
      frameHeight: 32,
    });
    this.load.image("rain-drop", "/assets/rain-drop.png");
  }

  // Tạo walk animation cho chicken + player.
  private createAnimations(): void {
    // Chicken: 4 tier × 4 frame walk, sheet 64x64, 16 frames.
    const tiers = ["bronze", "silver", "gold", "diamond"] as const;
    tiers.forEach((tier, rowIdx) => {
      const startFrame = rowIdx * 4;
      const walkKey = `chicken-${tier}-walk`;
      if (!this.anims.exists(walkKey)) {
        this.anims.create({
          key: walkKey,
          frames: this.anims.generateFrameNumbers("chickens", {
            start: startFrame,
            end: startFrame + 3,
          }),
          frameRate: 6,
          repeat: -1,
        });
      }
      const idleKey = `chicken-${tier}-idle`;
      if (!this.anims.exists(idleKey)) {
        this.anims.create({
          key: idleKey,
          frames: [{ key: "chickens", frame: startFrame }],
          frameRate: 1,
          repeat: -1,
        });
      }
    });

    // Player: 4 hướng × 4 frame, sheet 64x64, 16 frames.
    // Row 0: down (0..3), Row 1: up (4..7), Row 2: left (8..11), Row 3: right (12..15).
    const dirs = [
      { name: "down", start: 0 },
      { name: "up", start: 4 },
      { name: "left", start: 8 },
      { name: "right", start: 12 },
    ];
    dirs.forEach((d) => {
      const walkKey = `player-walk-${d.name}`;
      if (!this.anims.exists(walkKey)) {
        this.anims.create({
          key: walkKey,
          frames: this.anims.generateFrameNumbers("player", {
            start: d.start,
            end: d.start + 3,
          }),
          frameRate: 8,
          repeat: -1,
        });
      }
      const idleKey = `player-idle-${d.name}`;
      if (!this.anims.exists(idleKey)) {
        this.anims.create({
          key: idleKey,
          frames: [{ key: "player", frame: d.start }],
          frameRate: 1,
          repeat: -1,
        });
      }
    });

    // Portal swirl: 4 frames, loop chậm.
    if (!this.anims.exists("portal-swirl")) {
      this.anims.create({
        key: "portal-swirl",
        frames: this.anims.generateFrameNumbers("portal", { start: 0, end: 3 }),
        frameRate: 6,
        repeat: -1,
      });
    }
  }
}
