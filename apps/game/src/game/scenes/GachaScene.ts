import Phaser from "phaser";
import type { GachaPullResultItem } from "@farm-game/types";

export class GachaScene extends Phaser.Scene {
  static KEY = "GachaScene";
  private boxes: Array<{ type: GachaType; rect: Phaser.GameObjects.Rectangle; label: Phaser.GameObjects.Text }> = [];
  private glowParticles: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private onOpenFromUi: ((event: Event) => void) | null = null;

  constructor() {
    super(GachaScene.KEY);
  }

  create(): void {
    this.cameras.main.setBackgroundColor("#2d1d4f");
    this.drawBackground();
    this.drawGiftBoxes();
    this.setupEffects();

    this.add.text(24, 24, "Gacha Chamber", { color: "#ffe999", fontSize: "28px" });
    this.add.text(24, 58, "Click gift box or use overlay buttons", {
      color: "#e9d6ff",
      fontSize: "14px",
    });
    this.input.keyboard?.on("keydown-ESC", () => this.scene.start("MainScene"));

    window.dispatchEvent(new CustomEvent("scene:active", { detail: { key: GachaScene.KEY } }));
    this.onOpenFromUi = (event: Event) => {
      const custom = event as CustomEvent<{ gachaType: GachaType; items: GachaPullResultItem[] }>;
      if (!custom.detail) return;
      this.playOpenSequence(custom.detail.gachaType, custom.detail.items);
    };
    window.addEventListener("gacha:play-open", this.onOpenFromUi);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.cleanup();
      window.dispatchEvent(new CustomEvent("scene:active", { detail: { key: "MainScene" } }));
    });
  }

  private drawBackground(): void {
    const gradient = this.add.graphics();
    gradient.fillGradientStyle(0x2f1f56, 0x2f1f56, 0x59408a, 0x59408a, 1);
    gradient.fillRect(0, 0, 1280, 720);

    const accent = this.add.graphics();
    accent.fillStyle(0x8f6f2a, 0.22);
    accent.fillEllipse(640, 360, 980, 440);
  }

  private drawGiftBoxes(): void {
    const configs: Array<{ type: GachaType; x: number; color: number; label: string }> = [
      { type: "common", x: 360, color: 0x9d6cff, label: "Common Box" },
      { type: "premium", x: 640, color: 0xf1a72b, label: "Premium Box" },
      { type: "legendary", x: 920, color: 0xe046d2, label: "Legendary Box" },
    ];

    this.boxes = configs.map((cfg) => {
      // Fake 3D look by layering top/side/front faces.
      const top = this.add.polygon(cfg.x, 260, [0, 0, 56, -24, 112, 0, 56, 24], cfg.color, 0.95);
      const left = this.add.polygon(cfg.x - 28, 316, [0, 0, 56, -24, 56, 52, 0, 76], cfg.color * 0.7, 0.95);
      const right = this.add.polygon(cfg.x + 28, 316, [0, 0, 56, 24, 56, 100, 0, 76], cfg.color * 0.55, 0.95);
      const front = this.add.rectangle(cfg.x, 338, 112, 100, cfg.color, 0.95).setStrokeStyle(3, 0xffffff, 0.45);
      this.add.text(cfg.x - 42, 410, cfg.label, { color: "#fff7d9", fontSize: "14px" });

      const hitbox = this.add.rectangle(cfg.x, 338, 120, 140, 0x000000, 0.001).setInteractive({
        cursor: "pointer",
      });
      hitbox.on("pointerover", () => {
        this.tweens.add({
          targets: [top, left, right, front],
          y: "-=6",
          duration: 140,
          yoyo: true,
        });
      });
      hitbox.on("pointerdown", () => {
        this.playOpenSequence(cfg.type, this.fakeRoll(cfg.type, 10));
      });

      const label = this.add.text(cfg.x - 18, 333, "🎁", { fontSize: "24px" });
      return { type: cfg.type, rect: front, label };
    });
  }

  private setupEffects(): void {
    const texture = this.add.graphics();
    texture.fillStyle(0xffffff, 1);
    texture.fillCircle(4, 4, 4);
    texture.generateTexture("gacha-particle", 8, 8);
    texture.destroy();
    this.glowParticles = this.add.particles(0, 0, "gacha-particle", {
      speed: { min: 60, max: 220 },
      lifespan: 650,
      scale: { start: 0.9, end: 0.1 },
      quantity: 0,
      emitting: false,
      blendMode: "ADD",
    });
  }

  private playOpenSequence(gachaType: GachaType, items: GachaPullResultItem[]): void {
    const box = this.boxes.find((x) => x.type === gachaType);
    if (!box) return;

    this.tweens.add({
      targets: [box.rect, box.label],
      scaleX: 1.22,
      scaleY: 0.82,
      alpha: 0.65,
      duration: 220,
      yoyo: true,
      onComplete: () => {
        this.playResultAnimation(items);
      },
    });
  }

  private playResultAnimation(items: GachaPullResultItem[]): void {
    // 1) screen flash
    const flash = this.add.rectangle(640, 360, 1280, 720, 0xffffff, 0);
    this.tweens.add({
      targets: flash,
      alpha: 0.88,
      duration: 80,
      yoyo: true,
      onComplete: () => flash.destroy(),
    });

    const hasLegendary = items.some((item) => /legendary|unique/i.test(item.rarity));
    const hasRare = items.some((item) => /rare|ultra|very_rare/i.test(item.rarity));

    if (hasLegendary) {
      this.emitParticles("#c46bff", true);
    } else if (hasRare) {
      this.emitParticles("#ffd84f", false);
    }

    // 2 + 3) cards rise in stagger and flip-like tween.
    const startX = 240;
    const gap = 95;
    items.slice(0, 10).forEach((item, index) => {
      const x = startX + index * gap;
      const y = 590;
      const card = this.add.rectangle(x, y, 86, 118, 0x20162f, 0.95).setStrokeStyle(2, 0xffffff, 0.3);
      const text = this.add.text(x - 34, y - 14, item.item_name.slice(0, 10), {
        fontSize: "11px",
        color: "#f5f1ff",
      });
      const rarity = this.add.text(x - 28, y + 12, item.rarity, {
        fontSize: "10px",
        color: "#ffe28a",
      });

      this.tweens.add({
        targets: [card, text, rarity],
        y: y - 140,
        delay: index * 200,
        duration: 280,
        ease: "Back.easeOut",
      });
      this.tweens.add({
        targets: card,
        scaleX: { from: 0.02, to: 1 },
        delay: index * 200 + 80,
        duration: 260,
        ease: "Cubic.easeOut",
      });
    });

    // 4 + 5) legendary extra burst and action hints
    const actionText = this.add.text(460, 648, "Nhận tất cả | Kéo tiếp", {
      fontSize: "18px",
      color: "#fff2ba",
    });
    this.tweens.add({
      targets: actionText,
      alpha: { from: 0.2, to: 1 },
      duration: 700,
      yoyo: true,
      repeat: 1,
    });
  }

  private emitParticles(hexColor: string, massive: boolean): void {
    if (!this.glowParticles) return;
    const color = Number.parseInt(hexColor.replace("#", ""), 16);
    this.glowParticles.setParticleTint(color);
    this.glowParticles.emitParticleAt(640, 360, massive ? 220 : 120);
  }

  private fakeRoll(type: GachaType, quantity: number): GachaPullResultItem[] {
    const tables: Record<GachaType, Array<{ rarity: string; item: string }>> = {
      common: [
        { rarity: "common", item: "Corn Pack" },
        { rarity: "uncommon", item: "Feed Bundle" },
        { rarity: "rare", item: "Golden Egg" },
      ],
      premium: [
        { rarity: "rare", item: "Premium Feed" },
        { rarity: "very_rare", item: "Auto Water Kit" },
        { rarity: "legendary", item: "Royal Chicken Pass" },
      ],
      legendary: [
        { rarity: "very_rare", item: "Neon Coop Skin" },
        { rarity: "legendary", item: "Phoenix Rooster" },
        { rarity: "unique", item: "Genesis Hen #1" },
      ],
    };
    const pool = tables[type];
    const fallback = pool[0] ?? { rarity: "common", item: "Mystery Feed" };
    return Array.from({ length: quantity }).map(() => {
      const pick = pool[Phaser.Math.Between(0, pool.length - 1)] ?? fallback;
      return {
        item_name: pick.item,
        rarity: pick.rarity,
        quantity: 1,
        is_new_item: Math.random() > 0.5,
        item_image_url: null,
        effect_description: "Random reward",
      };
    });
  }

  private cleanup(): void {
    if (this.onOpenFromUi) {
      window.removeEventListener("gacha:play-open", this.onOpenFromUi);
      this.onOpenFromUi = null;
    }
    this.glowParticles?.destroy();
    this.glowParticles = null;
  }
}

type GachaType = "common" | "premium" | "legendary";

