import Phaser from "phaser";
import { PixelTheme } from "../PixelTheme";
import { pushToast } from "../../stores/toastStore";

type Direction = "down" | "up" | "left" | "right";
type Tier = "bronze" | "silver" | "gold" | "diamond";

type ChickenData = {
  id: string;
  name: string;
  tier: Tier;
  health: number;
  thirst: number;
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Sprite;
  hpBg: Phaser.GameObjects.Graphics;
  hpFill: Phaser.GameObjects.Graphics;
  thirstBg: Phaser.GameObjects.Graphics;
  thirstFill: Phaser.GameObjects.Graphics;
  nameText: Phaser.GameObjects.Text;
  feedCooldownUntil: number;
  waterCooldownUntil: number;
};

type PlotState = 0 | 1 | 2 | 3 | 4; // 0=empty, 1=seed, 2=sprout, 3=growing, 4=mature
type Plot = {
  cx: number;
  cy: number;
  state: PlotState;
  plantedAt: number;
  cropSprite: Phaser.GameObjects.Sprite | null;
  base: Phaser.GameObjects.Graphics;
  zone: Phaser.GameObjects.Zone;
};

type Mission = { text: string; done: boolean };
type NavItem = { label: string; scene: string; active: boolean };

type InventoryKey = "berryRed" | "berryBlue" | "egg" | "coin" | "water";
type Inventory = Record<InventoryKey, number>;

type HotbarSlot = { key: InventoryKey; frame: number; label: string };

type InteractKind = "feed" | "plant" | "harvest" | "portal" | "feeder" | "trough";
type Interactable = {
  kind: InteractKind;
  x: () => number;
  y: () => number;
  range: number;
  label: () => string;
  available: () => boolean;
  perform: () => void;
  // Optional secondary action (Q key)
  secondaryLabel?: () => string | null;
  performSecondary?: () => void;
};

const TILE = {
  grassA: 0,
  grassB: 1,
  grassFlowerY: 2,
  grassFlowerR: 3,
  dirtA: 4,
  dirtB: 5,
  dirtPebble: 6,
  dirtDark: 7,
  waterA: 8,
  waterB: 9,
  stoneA: 10,
  stoneB: 11,
  sandA: 12,
  sandB: 13,
  grassDark: 14,
  grassEdge: 15,
} as const;

const PLAYER_SPEED = 110;
const PLAYER_BOUNDS = { minX: 16, maxX: 944, minY: 60, maxY: 624 };
const FEED_RANGE = 56;
const PLOT_RANGE = 38;
const PORTAL_RANGE = 50;
const FEEDER_RANGE = 48;
const TROUGH_RANGE = 48;
const FEED_COOLDOWN_MS = 4000;
const WATER_COOLDOWN_MS = 4000;
const FEEDER_REFILL_COOLDOWN_MS = 8000;
const TROUGH_REFILL_COOLDOWN_MS = 8000;
const FEED_HP_GAIN = 8;
const WATER_THIRST_GAIN = 10;
const FEEDER_GIVE_AMOUNT = 3; // berries per E grab
const TROUGH_GIVE_AMOUNT = 3; // water per E grab
const PLOT_STAGE_MS = 8000;
const PLOT_HARVEST_GAIN = 5;
const DAY_PHASE_MS = 18000;
const RAIN_INTERVAL_MS = 60000;
const RAIN_DURATION_MS = 12000;
const RAIN_CHANCE = 0.5;
const STAT_DECAY_MS = 8000; // every 8s decrease HP/thirst
const STAT_DECAY_AMOUNT = 1;
const STAT_LOW_THRESHOLD = 30;

export class MainScene extends Phaser.Scene {
  static KEY = "MainScene";

  // World ─────────────────────────────────
  private map!: Phaser.Tilemaps.Tilemap;
  private tileset!: Phaser.Tilemaps.Tileset;
  private groundLayer!: Phaser.Tilemaps.TilemapLayer;
  private uiCamera!: Phaser.Cameras.Scene2D.Camera;

  // Entities ──────────────────────────────
  private chickens: Map<string, ChickenData> = new Map();
  private selectedChicken: string | null = null;
  private plots: Plot[] = [];
  private portalSprite!: Phaser.GameObjects.Sprite;

  // Player ────────────────────────────────
  private player!: Phaser.GameObjects.Sprite;
  private playerTarget: { x: number; y: number } | null = null;
  private playerDir: Direction = "down";
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
  };
  private eKey!: Phaser.Input.Keyboard.Key;
  private qKey!: Phaser.Input.Keyboard.Key;

  // HUD / sidebar ─────────────────────────
  private hudFTKText!: Phaser.GameObjects.Text;
  private hudFTK = 0;
  private hudClockText!: Phaser.GameObjects.Text;
  private sidebarInfo!: Phaser.GameObjects.Text;
  private sidebarFeedBtn: Phaser.GameObjects.Container | null = null;

  // Inventory + hotbar ────────────────────
  private inventory: Inventory = { berryRed: 5, berryBlue: 3, egg: 12, coin: 99, water: 3 };
  private hotbarTexts: Map<InventoryKey, Phaser.GameObjects.Text> = new Map();
  private hotbarSlots: HotbarSlot[] = [
    { key: "berryRed", frame: 0, label: "Berry-R" },
    { key: "berryBlue", frame: 1, label: "Berry-B" },
    { key: "water", frame: 4, label: "Water" },
    { key: "egg", frame: 2, label: "Egg" },
    { key: "coin", frame: 3, label: "Coin" },
  ];

  // Refill cooldowns for source buildings
  private feederNextRefill = 0;
  private troughNextRefill = 0;

  // Action prompt ─────────────────────────
  private promptContainer!: Phaser.GameObjects.Container;
  private promptText!: Phaser.GameObjects.Text;
  private promptBg!: Phaser.GameObjects.Graphics;
  private currentInteract: Interactable | null = null;
  private interactables: Interactable[] = [];

  // Minimap ───────────────────────────────
  private minimapBg!: Phaser.GameObjects.Graphics;
  private minimapDots!: Phaser.GameObjects.Graphics;

  // Day/Night ─────────────────────────────
  private dayOverlay!: Phaser.GameObjects.Rectangle; // sunset/sunrise warm tint
  private nightOverlay!: Phaser.GameObjects.Rectangle; // night dark blue
  private dayPhase = 0; // 0=day 1=sunset 2=night 3=sunrise
  private dayPhaseLabels = ["DAY", "DUSK", "NIGHT", "DAWN"] as const;

  // Weather ───────────────────────────────
  private rainEmitter: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private isRaining = false;
  private weatherText!: Phaser.GameObjects.Text;

  // Object tracking ───────────────────────
  private worldObjects: Phaser.GameObjects.GameObject[] = [];
  private uiObjects: Phaser.GameObjects.GameObject[] = [];

  private readonly CAM_BOUNDS = { x: 0, y: 40, w: 960, h: 592 };
  private readonly SIDEBAR_X = 960;

  constructor() {
    super({ key: MainScene.KEY });
  }

  create(): void {
    this.setupCamera();
    this.createTilemap();
    this.createSky();
    this.createBuildings();
    this.createFence();
    this.createDecorations();
    this.createClouds();
    this.createPlots();
    this.createPortal();
    this.spawnChickens();
    this.spawnPickups();
    this.createPlayer();
    this.createDayNightOverlay();
    this.createRain();
    this.createPromptUI();

    this.createHUD();
    this.createSidebar();
    this.createNavBar();
    this.createHotbar();
    this.createMinimap();

    this.startSpeechBubbleLoop();
    this.startDayNightCycle();
    this.startWeatherCycle();
    this.startPlotGrowthLoop();
    this.startStatDecayLoop();

    this.registerInteractables();
    this.setupInput();

    this.cameras.main.ignore(this.uiObjects);
    this.uiCamera.ignore(this.worldObjects);

    void this.SIDEBAR_X;
    void this.tileset;
  }

  // ─────────────────────────────────────────────────────────
  // UPDATE LOOP
  // ─────────────────────────────────────────────────────────
  override update(_time: number, delta: number): void {
    if (!this.player) return;
    const dt = delta / 1000;

    let vx = 0;
    let vy = 0;
    if (this.wasd.A.isDown || this.cursors.left?.isDown) vx = -PLAYER_SPEED;
    else if (this.wasd.D.isDown || this.cursors.right?.isDown) vx = PLAYER_SPEED;
    if (this.wasd.W.isDown || this.cursors.up?.isDown) vy = -PLAYER_SPEED;
    else if (this.wasd.S.isDown || this.cursors.down?.isDown) vy = PLAYER_SPEED;

    if (vx !== 0 || vy !== 0) this.playerTarget = null;

    if (vx === 0 && vy === 0 && this.playerTarget) {
      const dx = this.playerTarget.x - this.player.x;
      const dy = this.playerTarget.y - this.player.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 4) {
        this.playerTarget = null;
      } else {
        vx = (dx / dist) * PLAYER_SPEED;
        vy = (dy / dist) * PLAYER_SPEED;
      }
    }

    if (vx !== 0 || vy !== 0) {
      const nx = Phaser.Math.Clamp(this.player.x + vx * dt, PLAYER_BOUNDS.minX, PLAYER_BOUNDS.maxX);
      const ny = Phaser.Math.Clamp(this.player.y + vy * dt, PLAYER_BOUNDS.minY, PLAYER_BOUNDS.maxY);
      this.player.x = nx;
      this.player.y = ny;
      this.player.setDepth(50 + Math.floor(ny));

      const newDir: Direction =
        Math.abs(vx) > Math.abs(vy) ? (vx > 0 ? "right" : "left") : vy > 0 ? "down" : "up";
      const targetKey = `player-walk-${newDir}`;
      if (this.player.anims.currentAnim?.key !== targetKey) {
        this.player.play(targetKey, true);
      }
      this.playerDir = newDir;
    } else {
      const idleKey = `player-idle-${this.playerDir}`;
      if (this.player.anims.currentAnim?.key !== idleKey) {
        this.player.play(idleKey, true);
      }
    }

    this.updateActionPrompt();
    this.updateMinimap();
  }

  // ─────────────────────────────────────────────────────────
  // CAMERA + TILEMAP
  // ─────────────────────────────────────────────────────────
  private addUI<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.uiObjects.push(o);
    return o;
  }
  private addWorld<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.worldObjects.push(o);
    return o;
  }

  private setupCamera(): void {
    this.cameras.main.setBounds(
      this.CAM_BOUNDS.x,
      this.CAM_BOUNDS.y,
      this.CAM_BOUNDS.w,
      this.CAM_BOUNDS.h,
    );
    this.cameras.main.setViewport(0, 40, 960, 592);
    this.cameras.main.setBackgroundColor(PixelTheme.colors.bgDeep);

    const uiCam = this.cameras.add(0, 0, 1280, 720);
    uiCam.setScroll(0, 0);
    uiCam.transparent = true;
    this.uiCamera = uiCam;
  }

  private createTilemap(): void {
    this.map = this.make.tilemap({
      tileWidth: 16,
      tileHeight: 16,
      width: 60,
      height: 37,
    });
    const ts = this.map.addTilesetImage("tiles", "tileset", 16, 16);
    if (!ts) throw new Error("Cannot add tileset 'tileset'");
    this.tileset = ts;

    const ground = this.map.createBlankLayer("ground", this.tileset, 0, 40);
    if (!ground) throw new Error("Cannot create ground layer");
    this.groundLayer = ground;
    this.addWorld(ground);

    const rand = mulberry32(0xc0ffee);
    const dirtVariants = [TILE.dirtA, TILE.dirtB, TILE.dirtB, TILE.dirtPebble];
    const grassVariants = [TILE.grassA, TILE.grassA, TILE.grassB, TILE.grassB];

    for (let row = 0; row < 37; row++) {
      for (let col = 0; col < 20; col++) {
        const r = rand();
        const idx = r < 0.05 ? TILE.dirtDark : pick(dirtVariants, rand);
        this.groundLayer.putTileAt(idx, col, row);
      }
    }
    for (let row = 0; row < 37; row++) {
      for (let col = 20; col < 60; col++) {
        const r = rand();
        let idx: number;
        if (r < 0.03) idx = TILE.grassFlowerY;
        else if (r < 0.06) idx = TILE.grassFlowerR;
        else if (r < 0.1) idx = TILE.grassDark;
        else idx = pick(grassVariants, rand);
        this.groundLayer.putTileAt(idx, col, row);
      }
    }
    for (let col = 20; col < 60; col++) {
      const r = rand();
      this.groundLayer.putTileAt(r < 0.2 ? TILE.sandB : TILE.sandA, col, 18);
    }
    for (let row = 0; row < 37; row++) {
      const r = rand();
      this.groundLayer.putTileAt(r < 0.25 ? TILE.stoneB : TILE.stoneA, 38, row);
    }
    for (let col = 20; col < 60; col++) {
      this.groundLayer.putTileAt(TILE.grassEdge, col, 0);
    }
  }

  private createSky(): void {
    const sky = this.add.graphics();
    sky.fillStyle(0x9ed7f0, 0.45);
    sky.fillRect(0, 40, 960, 12);
    this.addWorld(sky);

    const sun = this.add.graphics();
    sun.fillStyle(0xfff8a0, 0.15);
    sun.fillCircle(880, 70, 22);
    sun.fillStyle(0xfff8a0, 0.3);
    sun.fillCircle(880, 70, 16);
    sun.fillStyle(0xffeb3b, 1);
    sun.fillCircle(880, 70, 10);
    sun.fillStyle(0xffffff, 0.7);
    sun.fillCircle(876, 66, 3);
    this.addWorld(sun);

    this.tweens.add({
      targets: sun,
      alpha: 0.85,
      duration: 2000,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }

  private createClouds(): void {
    const cloudConfigs = [
      { frame: 0, y: 80, speed: 30000, scale: 1.5, alpha: 0.85 },
      { frame: 1, y: 130, speed: 50000, scale: 2, alpha: 0.7 },
      { frame: 2, y: 200, speed: 40000, scale: 1.2, alpha: 0.9 },
    ];
    cloudConfigs.forEach((cfg, i) => {
      const startX = 340 + i * 200;
      const cloud = this.add
        .sprite(startX, cfg.y + 40, "clouds", cfg.frame)
        .setScale(cfg.scale)
        .setAlpha(cfg.alpha)
        .setDepth(2);
      this.addWorld(cloud);
      this.tweens.add({
        targets: cloud,
        x: 1100,
        duration: cfg.speed,
        repeat: -1,
        onRepeat: () => {
          cloud.x = 280;
        },
      });
    });
  }

  private createBuildings(): void {
    const houseG = this.add.graphics();
    houseG.fillStyle(0x000000, 0.4);
    houseG.fillRect(48, 40 + 32, 112, 128);
    houseG.fillStyle(0x8b6914, 1);
    houseG.fillRect(50, 40 + 34, 108, 100);
    houseG.lineStyle(1, 0x6b4f10, 0.6);
    for (let px = 60; px < 158; px += 12) houseG.lineBetween(px, 40 + 36, px, 40 + 132);

    const roofColors = [0xcd7f32, 0xb8691e, 0xa3540e];
    roofColors.forEach((c, i) => {
      houseG.fillStyle(c, 1);
      houseG.fillRect(50 + i * 8, 40 + 10 + i * 8, 108 - i * 16, 24 - i * 8);
    });
    houseG.fillStyle(0x6b3010, 0.5);
    for (let px = 56; px < 154; px += 8) {
      houseG.fillRect(px, 40 + 22, 1, 1);
      houseG.fillRect(px + 4, 40 + 28, 1, 1);
    }

    houseG.fillStyle(0x3d1f00, 1);
    houseG.fillRect(96, 40 + 108, 24, 32);
    houseG.fillStyle(0x6b3010, 1);
    houseG.fillRect(115, 40 + 124, 2, 2);

    houseG.fillStyle(0x87ceeb, 0.85);
    houseG.fillRect(60, 40 + 60, 20, 20);
    houseG.fillRect(128, 40 + 60, 20, 20);
    houseG.lineStyle(1, 0x5a9ab5, 1);
    houseG.strokeRect(60, 40 + 60, 20, 20);
    houseG.strokeRect(128, 40 + 60, 20, 20);
    houseG.lineBetween(70, 40 + 60, 70, 40 + 80);
    houseG.lineBetween(60, 40 + 70, 80, 40 + 70);
    houseG.lineBetween(138, 40 + 60, 138, 40 + 80);
    houseG.lineBetween(128, 40 + 70, 148, 40 + 70);

    houseG.fillStyle(0x6b4226, 1);
    houseG.fillRect(130, 40 + 4, 12, 16);
    houseG.fillStyle(0x4a2e1c, 1);
    houseG.fillRect(128, 40 + 0, 16, 4);

    houseG.lineStyle(2, 0x000000, 0.6);
    houseG.strokeRect(50, 40 + 10, 108, 150);
    this.addWorld(houseG);

    for (let i = 0; i < 3; i++) {
      const puff = this.add.graphics();
      puff.fillStyle(0xeeeeee, 0.7);
      puff.fillCircle(0, 0, 3);
      puff.x = 136;
      puff.y = 40 - 4 - i * 4;
      this.addWorld(puff);
      this.tweens.add({
        targets: puff,
        y: puff.y - 30,
        alpha: 0,
        duration: 3000 + i * 500,
        repeat: -1,
        ease: "Sine.out",
        onRepeat: () => {
          puff.y = 40 - 4 - i * 4;
          puff.alpha = 0.7;
        },
      });
    }

    this.addWorld(
      this.add
        .text(104, 40 + 168, "CHICKEN HOUSE", PixelTheme.textStyle("xs", PixelTheme.colors.textGray))
        .setOrigin(0.5, 0),
    );

    const feederG = this.add.graphics();
    feederG.fillStyle(0x4a6741, 1);
    feederG.fillRect(240, 40 + 80, 32, 48);
    feederG.fillStyle(0x6b8a61, 1);
    feederG.fillRect(236, 40 + 72, 40, 12);
    feederG.fillStyle(0xfff176, 1);
    feederG.fillRect(244, 40 + 88, 24, 8);
    feederG.fillStyle(0xc9a227, 0.8);
    feederG.fillRect(246, 40 + 90, 4, 2);
    feederG.fillRect(258, 40 + 92, 4, 2);
    feederG.lineStyle(1, 0x000000, 0.5);
    feederG.strokeRect(240, 40 + 80, 32, 48);
    this.addWorld(feederG);
    this.addWorld(
      this.add
        .text(256, 40 + 132, "FEEDER", PixelTheme.textStyle("xs", PixelTheme.colors.textGray))
        .setOrigin(0.5, 0),
    );

    const waterG = this.add.graphics();
    waterG.fillStyle(0x1a4a7a, 1);
    waterG.fillRect(200, 40 + 200, 80, 24);
    waterG.fillStyle(0x2a6aaa, 0.8);
    waterG.fillRect(202, 40 + 202, 76, 16);
    waterG.fillStyle(0x80c8ff, 0.7);
    waterG.fillRect(208, 40 + 206, 12, 1);
    waterG.fillRect(228, 40 + 208, 16, 1);
    waterG.fillRect(252, 40 + 207, 10, 1);
    waterG.lineStyle(2, 0x4a9eff, 0.8);
    waterG.strokeRect(200, 40 + 200, 80, 24);
    this.addWorld(waterG);
    this.addWorld(
      this.add
        .text(240, 40 + 228, "WATER", PixelTheme.textStyle("xs", PixelTheme.colors.textGray))
        .setOrigin(0.5, 0),
    );

    const zoneLabel = this.add
      .text(580, 40 + 14, "✦ NFT YARD ✦", PixelTheme.textStyle("sm", PixelTheme.colors.tierDiamond))
      .setOrigin(0.5, 0);
    this.addWorld(zoneLabel);
    this.tweens.add({
      targets: zoneLabel,
      alpha: 0.5,
      duration: 1200,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }

  private createFence(): void {
    const fenceX = 320;
    const g = this.add.graphics();
    for (let row = 0; row < 37; row++) {
      const y = 40 + row * 16;
      if (row % 4 === 0) {
        g.fillStyle(0x8b5e3c, 1);
        g.fillRect(fenceX - 3, y, 6, 20);
        g.fillStyle(0xcd8b5c, 1);
        g.fillRect(fenceX - 4, y - 2, 8, 4);
      } else {
        g.fillStyle(0xa06b40, 1);
        g.fillRect(fenceX - 2, y + 4, 4, 8);
      }
    }
    this.addWorld(g);
  }

  private createDecorations(): void {
    const treePositions = [
      { x: 400, y: 90 },
      { x: 700, y: 60 },
      { x: 850, y: 220 },
      { x: 450, y: 350 },
      { x: 780, y: 420 },
      { x: 620, y: 500 },
    ];
    treePositions.forEach((pos) => {
      const g = this.add.graphics();
      g.fillStyle(0x5d4037, 1);
      g.fillRect(pos.x, 40 + pos.y + 24, 8, 16);
      g.fillStyle(0x3e2723, 1);
      g.fillRect(pos.x, 40 + pos.y + 24, 1, 16);
      g.fillStyle(0x2d7a1b, 1);
      g.fillRect(pos.x - 12, 40 + pos.y + 8, 32, 20);
      g.fillStyle(0x3d9a2b, 1);
      g.fillRect(pos.x - 8, 40 + pos.y, 24, 16);
      g.fillStyle(0x4db83b, 1);
      g.fillRect(pos.x - 4, 40 + pos.y - 6, 16, 12);
      g.fillStyle(0x66cc55, 1);
      g.fillRect(pos.x + 4, 40 + pos.y - 4, 2, 2);
      g.fillRect(pos.x - 2, 40 + pos.y + 4, 2, 2);
      g.fillRect(pos.x + 12, 40 + pos.y + 12, 2, 2);
      this.addWorld(g);
    });
    const rockPos = [
      { x: 500, y: 150 },
      { x: 650, y: 300 },
      { x: 820, y: 480 },
    ];
    rockPos.forEach((pos) => {
      const g = this.add.graphics();
      g.fillStyle(0x9e9e9e, 1);
      g.fillRect(pos.x, 40 + pos.y, 12, 8);
      g.fillStyle(0xbdbdbd, 1);
      g.fillRect(pos.x + 1, 40 + pos.y, 10, 3);
      g.fillStyle(0x757575, 1);
      g.fillRect(pos.x, 40 + pos.y + 6, 12, 2);
      g.fillStyle(0xeeeeee, 1);
      g.fillRect(pos.x + 2, 40 + pos.y + 1, 2, 1);
      this.addWorld(g);
    });
  }

  // ─────────────────────────────────────────────────────────
  // PLOTS (4×4 dirt grid for berry farming)
  // ─────────────────────────────────────────────────────────
  private createPlots(): void {
    const startX = 30;
    const startY = 40 + 290;
    const plotSize = 32;
    const gap = 4;

    const sectionLabel = this.add
      .text(
        startX,
        startY - 16,
        "BERRY PATCH",
        PixelTheme.textStyle("xs", PixelTheme.colors.textGray),
      )
      .setOrigin(0, 0);
    this.addWorld(sectionLabel);

    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const px = startX + col * (plotSize + gap);
        const py = startY + row * (plotSize + gap);
        const cx = px + plotSize / 2;
        const cy = py + plotSize / 2;

        const base = this.add.graphics();
        // Tilled dirt darker
        base.fillStyle(0x6b4513, 1);
        base.fillRect(px, py, plotSize, plotSize);
        base.fillStyle(0x4f3210, 1);
        base.fillRect(px + 2, py + 2, plotSize - 4, plotSize - 4);
        // Cross-hatch furrows
        base.lineStyle(1, 0x3d2710, 0.8);
        base.lineBetween(px + 4, py + 8, px + plotSize - 4, py + 8);
        base.lineBetween(px + 4, py + 16, px + plotSize - 4, py + 16);
        base.lineBetween(px + 4, py + 24, px + plotSize - 4, py + 24);
        // Soft highlight on top edge
        base.lineStyle(1, 0x8b5a18, 0.6);
        base.lineBetween(px + 1, py + 1, px + plotSize - 1, py + 1);
        base.lineBetween(px + 1, py + 1, px + 1, py + plotSize - 1);
        base.setDepth(5);
        this.addWorld(base);

        const zone = this.add
          .zone(cx, cy, plotSize, plotSize)
          .setOrigin(0.5)
          .setInteractive({ cursor: "pointer" });
        this.addWorld(zone);

        const plot: Plot = {
          cx,
          cy,
          state: 0,
          plantedAt: 0,
          cropSprite: null,
          base,
          zone,
        };
        this.plots.push(plot);

        zone.on("pointerdown", () => this.interactPlot(plot));
        zone.on("pointerover", () => {
          base.lineStyle(2, PixelTheme.colors.borderBright, 0.7);
          base.strokeRect(px, py, plotSize, plotSize);
        });
        zone.on("pointerout", () => {
          base.clear();
          base.fillStyle(0x6b4513, 1);
          base.fillRect(px, py, plotSize, plotSize);
          base.fillStyle(0x4f3210, 1);
          base.fillRect(px + 2, py + 2, plotSize - 4, plotSize - 4);
          base.lineStyle(1, 0x3d2710, 0.8);
          base.lineBetween(px + 4, py + 8, px + plotSize - 4, py + 8);
          base.lineBetween(px + 4, py + 16, px + plotSize - 4, py + 16);
          base.lineBetween(px + 4, py + 24, px + plotSize - 4, py + 24);
          base.lineStyle(1, 0x8b5a18, 0.6);
          base.lineBetween(px + 1, py + 1, px + plotSize - 1, py + 1);
          base.lineBetween(px + 1, py + 1, px + 1, py + plotSize - 1);
        });
      }
    }
  }

  private interactPlot(plot: Plot): void {
    if (!this.player) return;
    const dist = Math.hypot(plot.cx - this.player.x, plot.cy - this.player.y);
    if (dist > PLOT_RANGE * 1.5) {
      pushToast({ type: "info", message: "Move closer to the plot." });
      return;
    }
    if (plot.state === 0) this.plantPlot(plot);
    else if (plot.state === 4) this.harvestPlot(plot);
    else
      pushToast({
        type: "info",
        message: `Crop is growing... stage ${plot.state}/4`,
      });
  }

  private plantPlot(plot: Plot): void {
    if (this.inventory.berryRed <= 0) {
      pushToast({ type: "warning", message: "No berry seeds!" });
      return;
    }
    this.inventory.berryRed -= 1;
    this.refreshHotbar();
    plot.state = 1;
    plot.plantedAt = this.time.now;
    plot.cropSprite = this.add
      .sprite(plot.cx, plot.cy + 4, "crops", 0)
      .setScale(2)
      .setOrigin(0.5, 0.85)
      .setDepth(10 + plot.cy);
    this.addWorld(plot.cropSprite);
    this.spawnFloatText(plot.cx, plot.cy - 12, "PLANTED", PixelTheme.colors.textGreen);
  }

  private harvestPlot(plot: Plot): void {
    plot.state = 0;
    if (plot.cropSprite) {
      const s = plot.cropSprite;
      this.tweens.add({
        targets: s,
        y: s.y - 14,
        alpha: 0,
        scale: 1.4,
        duration: 280,
        onComplete: () => s.destroy(),
      });
      plot.cropSprite = null;
    }
    this.inventory.berryRed += PLOT_HARVEST_GAIN;
    this.refreshHotbar();
    this.hudFTK += 3;
    this.hudFTKText?.setText(`${this.hudFTK} FTK`);
    this.spawnFloatText(plot.cx, plot.cy - 12, `+${PLOT_HARVEST_GAIN} BERRY`, PixelTheme.colors.textGreen);
    this.spawnSparkle(plot.cx, plot.cy);
    pushToast({ type: "success", message: `Harvested ${PLOT_HARVEST_GAIN} berries (+3 FTK)` });
  }

  private startPlotGrowthLoop(): void {
    this.time.addEvent({
      delay: 1000,
      loop: true,
      callback: () => {
        const now = this.time.now;
        this.plots.forEach((p) => {
          if (p.state === 0 || p.state === 4) return;
          const elapsed = now - p.plantedAt;
          const newStage = Math.min(4, 1 + Math.floor(elapsed / PLOT_STAGE_MS)) as PlotState;
          if (newStage !== p.state) {
            p.state = newStage;
            const frame = newStage - 1;
            if (p.cropSprite) {
              p.cropSprite.setFrame(frame);
              this.tweens.add({
                targets: p.cropSprite,
                scale: 2.2,
                duration: 120,
                yoyo: true,
                ease: "Sine.easeInOut",
              });
              if (newStage === 4) {
                this.spawnSparkle(p.cx, p.cy - 6);
              }
            }
          }
        });
      },
    });
  }

  private startStatDecayLoop(): void {
    // Slowly decay HP and thirst on every chicken
    this.time.addEvent({
      delay: STAT_DECAY_MS,
      loop: true,
      callback: () => {
        this.chickens.forEach((c) => {
          const oldHp = c.health;
          const oldT = c.thirst;
          c.health = Math.max(5, c.health - STAT_DECAY_AMOUNT);
          c.thirst = Math.max(5, c.thirst - STAT_DECAY_AMOUNT);
          if (c.health !== oldHp) this.drawHealth(c.hpFill, c.health);
          if (c.thirst !== oldT) this.drawThirst(c.thirstFill, c.thirst);

          // Warn once when crossing low threshold
          if (oldHp >= STAT_LOW_THRESHOLD && c.health < STAT_LOW_THRESHOLD) {
            pushToast({ type: "warning", message: `${c.name} is hungry!` });
            this.flashChickenName(c, "#ff8c00");
          }
          if (oldT >= STAT_LOW_THRESHOLD && c.thirst < STAT_LOW_THRESHOLD) {
            pushToast({ type: "warning", message: `${c.name} is thirsty!` });
            this.flashChickenName(c, "#4a9eff");
          }
        });
        // Update sidebar if a chicken is selected so cooldowns/stats refresh
        if (this.selectedChicken) {
          const sel = this.chickens.get(this.selectedChicken);
          if (sel) this.refreshSelectedInfo(sel);
        }
      },
    });

    // Tick selected info each second so cooldown counter updates smoothly
    this.time.addEvent({
      delay: 1000,
      loop: true,
      callback: () => {
        if (!this.selectedChicken) return;
        const sel = this.chickens.get(this.selectedChicken);
        if (sel) this.refreshSelectedInfo(sel);
      },
    });
  }

  private flashChickenName(c: ChickenData, hex: string): void {
    const original = "#" + PixelTheme.colors.textYellow.toString(16).padStart(6, "0");
    let toggle = false;
    const evt = this.time.addEvent({
      delay: 220,
      repeat: 5,
      callback: () => {
        toggle = !toggle;
        c.nameText.setColor(toggle ? hex : original);
      },
    });
    this.time.delayedCall(2000, () => {
      evt.remove(false);
      c.nameText.setColor(original);
    });
  }

  // ─────────────────────────────────────────────────────────
  // PORTAL (placeholder for future zones)
  // ─────────────────────────────────────────────────────────
  private createPortal(): void {
    const px = 920;
    const py = 540;

    const ground = this.add.graphics();
    ground.fillStyle(0x000000, 0.5);
    ground.fillEllipse(px, py + 24, 44, 10);
    this.addWorld(ground);

    this.portalSprite = this.add
      .sprite(px, py, "portal", 0)
      .setScale(2)
      .setDepth(20 + py);
    this.portalSprite.play("portal-swirl");
    this.addWorld(this.portalSprite);

    const label = this.add
      .text(px, py + 36, "PORTAL", PixelTheme.textStyle("xs", PixelTheme.colors.tierDiamond))
      .setOrigin(0.5);
    this.addWorld(label);
    this.tweens.add({
      targets: label,
      alpha: 0.4,
      duration: 1000,
      yoyo: true,
      repeat: -1,
    });

    this.tweens.add({
      targets: this.portalSprite,
      scaleY: 2.15,
      scaleX: 1.85,
      duration: 800,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }

  // ─────────────────────────────────────────────────────────
  // CHICKENS
  // ─────────────────────────────────────────────────────────
  private spawnChickens(): void {
    const yardY = 40 + 40;
    const mock = [
      { id: "c1", name: "Cuc", tier: "gold" as Tier, x: 420, y: yardY + 80, health: 87, thirst: 70 },
      { id: "c2", name: "Men", tier: "diamond" as Tier, x: 600, y: yardY + 140, health: 95, thirst: 88 },
      { id: "c3", name: "Bi", tier: "silver" as Tier, x: 520, y: yardY + 280, health: 62, thirst: 50 },
      { id: "c4", name: "Su", tier: "bronze" as Tier, x: 720, y: yardY + 200, health: 78, thirst: 65 },
      { id: "c5", name: "Bo", tier: "gold" as Tier, x: 850, y: yardY + 360, health: 91, thirst: 80 },
    ];

    mock.forEach((c) => {
      const container = this.add.container(c.x, c.y).setDepth(40 + Math.floor(c.y));
      const shadow = this.add.graphics();
      shadow.fillStyle(0x000000, 0.35);
      shadow.fillEllipse(0, 14, 24, 6);
      container.add(shadow);

      const sprite = this.add.sprite(0, 0, "chickens").setScale(2).setOrigin(0.5, 0.7);
      sprite.play(`chicken-${c.tier}-walk`);
      container.add(sprite);
      sprite.setInteractive(
        new Phaser.Geom.Rectangle(-9, -10, 32, 32),
        Phaser.Geom.Rectangle.Contains,
      );

      const nameText = this.add
        .text(0, -34, c.name, PixelTheme.textStyle("xs", PixelTheme.colors.textYellow))
        .setOrigin(0.5);
      container.add(nameText);

      // HP bar (red/green)
      const hpBg = this.add.graphics();
      hpBg.fillStyle(0x000000, 0.7);
      hpBg.fillRect(-12, -44, 24, 4);
      hpBg.lineStyle(1, 0x000000, 1);
      hpBg.strokeRect(-12, -44, 24, 4);
      const hpFill = this.add.graphics();
      this.drawHealth(hpFill, c.health);
      container.add([hpBg, hpFill]);

      // Thirst bar (blue) below HP
      const thirstBg = this.add.graphics();
      thirstBg.fillStyle(0x000000, 0.7);
      thirstBg.fillRect(-12, -38, 24, 4);
      thirstBg.lineStyle(1, 0x000000, 1);
      thirstBg.strokeRect(-12, -38, 24, 4);
      const thirstFill = this.add.graphics();
      this.drawThirst(thirstFill, c.thirst);
      container.add([thirstBg, thirstFill]);

      if (c.tier === "diamond" || c.tier === "gold") {
        const dot = this.add.graphics();
        dot.fillStyle(
          c.tier === "diamond" ? PixelTheme.colors.tierDiamond : PixelTheme.colors.tierGold,
          1,
        );
        dot.fillRect(13, -44, 4, 4);
        dot.fillStyle(0xffffff, 0.9);
        dot.fillRect(14, -44, 1, 1);
        container.add(dot);
      }

      this.tweens.add({
        targets: container,
        x: c.x + Phaser.Math.Between(-50, 50),
        y: c.y + Phaser.Math.Between(-30, 30),
        duration: Phaser.Math.Between(2500, 4500),
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
        onYoyo: () => sprite.setFlipX(true),
        onRepeat: () => sprite.setFlipX(false),
      });

      this.time.addEvent({
        delay: 4000 + Math.random() * 4000,
        loop: true,
        callback: () => {
          sprite.play(`chicken-${c.tier}-idle`);
          this.tweens.add({
            targets: sprite,
            scaleY: 1.3,
            scaleX: 2.2,
            y: 4,
            duration: 200,
            yoyo: true,
            repeat: 2,
            onComplete: () => {
              sprite.setScale(2);
              sprite.y = 0;
              sprite.play(`chicken-${c.tier}-walk`);
            },
          });
        },
      });

      const data: ChickenData = {
        id: c.id,
        name: c.name,
        tier: c.tier,
        health: c.health,
        thirst: c.thirst,
        container,
        sprite,
        hpBg,
        hpFill,
        thirstBg,
        thirstFill,
        nameText,
        feedCooldownUntil: 0,
        waterCooldownUntil: 0,
      };

      sprite.on("pointerover", () => {
        sprite.setTint(0xffffff);
        nameText.setColor("#ffffff");
        this.input.setDefaultCursor("pointer");
      });
      sprite.on("pointerout", () => {
        sprite.clearTint();
        nameText.setColor("#" + PixelTheme.colors.textYellow.toString(16).padStart(6, "0"));
        this.input.setDefaultCursor("default");
      });
      sprite.on("pointerdown", () => this.onSelectChicken(data));

      this.addWorld(container);
      this.chickens.set(c.id, data);
    });
  }

  private drawHealth(g: Phaser.GameObjects.Graphics, hp: number): void {
    g.clear();
    g.fillStyle(PixelTheme.healthColor(hp), 1);
    g.fillRect(-11, -43, Math.max(1, Math.floor((22 * hp) / 100)), 2);
  }

  private drawThirst(g: Phaser.GameObjects.Graphics, thirst: number): void {
    g.clear();
    // Blue if healthy, orange if low
    const color = thirst >= 50 ? 0x4a9eff : thirst >= STAT_LOW_THRESHOLD ? 0xff8c00 : 0xff4444;
    g.fillStyle(color, 1);
    g.fillRect(-11, -37, Math.max(1, Math.floor((22 * thirst) / 100)), 2);
  }

  private feedChicken(c: ChickenData): void {
    if (this.time.now < c.feedCooldownUntil) {
      pushToast({ type: "info", message: `${c.name} is full. Wait a moment.` });
      return;
    }
    if (this.inventory.berryRed <= 0 && this.inventory.berryBlue <= 0) {
      pushToast({ type: "warning", message: "No berries to feed!" });
      return;
    }
    if (this.inventory.berryRed > 0) this.inventory.berryRed -= 1;
    else this.inventory.berryBlue -= 1;
    this.refreshHotbar();

    const oldHp = c.health;
    c.health = Math.min(100, c.health + FEED_HP_GAIN);
    c.feedCooldownUntil = this.time.now + FEED_COOLDOWN_MS;
    this.drawHealth(c.hpFill, c.health);

    // Heart float
    const heart = this.add
      .text(c.container.x, c.container.y - 36, "♥", {
        ...PixelTheme.textStyle("md", 0xff66aa),
      })
      .setOrigin(0.5)
      .setDepth(c.container.depth + 1);
    this.addWorld(heart);
    this.tweens.add({
      targets: heart,
      y: heart.y - 24,
      alpha: 0,
      duration: 800,
      onComplete: () => heart.destroy(),
    });
    this.spawnFloatText(
      c.container.x + 20,
      c.container.y - 30,
      `+${FEED_HP_GAIN} HP`,
      PixelTheme.colors.textGreen,
    );
    pushToast({
      type: "success",
      message: `${c.name} HP ${oldHp} → ${c.health}`,
    });

    if (this.selectedChicken === c.id) this.refreshSelectedInfo(c);
  }

  private waterChicken(c: ChickenData): void {
    if (this.time.now < c.waterCooldownUntil) {
      pushToast({ type: "info", message: `${c.name} is not thirsty. Wait a moment.` });
      return;
    }
    if (this.inventory.water <= 0) {
      pushToast({ type: "warning", message: "No water bucket! Refill at the trough." });
      return;
    }
    this.inventory.water -= 1;
    this.refreshHotbar();

    const oldT = c.thirst;
    c.thirst = Math.min(100, c.thirst + WATER_THIRST_GAIN);
    c.waterCooldownUntil = this.time.now + WATER_COOLDOWN_MS;
    this.drawThirst(c.thirstFill, c.thirst);

    // Splash droplets
    const splash = this.add
      .text(c.container.x, c.container.y - 30, "💧", {
        ...PixelTheme.textStyle("md", 0x4a9eff),
      })
      .setOrigin(0.5)
      .setDepth(c.container.depth + 1);
    this.addWorld(splash);
    this.tweens.add({
      targets: splash,
      y: splash.y - 20,
      alpha: 0,
      duration: 700,
      onComplete: () => splash.destroy(),
    });
    this.spawnFloatText(
      c.container.x - 20,
      c.container.y - 24,
      `+${WATER_THIRST_GAIN} H2O`,
      0x4a9eff,
    );
    pushToast({
      type: "success",
      message: `${c.name} thirst ${oldT} → ${c.thirst}`,
    });

    if (this.selectedChicken === c.id) this.refreshSelectedInfo(c);
  }

  private grabFromFeeder(): void {
    if (this.time.now < this.feederNextRefill) {
      const wait = Math.ceil((this.feederNextRefill - this.time.now) / 1000);
      pushToast({ type: "info", message: `Feeder refilling... ${wait}s` });
      return;
    }
    this.feederNextRefill = this.time.now + FEEDER_REFILL_COOLDOWN_MS;
    this.inventory.berryRed += FEEDER_GIVE_AMOUNT;
    this.refreshHotbar();
    this.spawnFloatText(256, 40 + 100, `+${FEEDER_GIVE_AMOUNT} BERRY`, PixelTheme.colors.textGreen);
    this.spawnSparkle(256, 40 + 110);
    pushToast({ type: "success", message: `+${FEEDER_GIVE_AMOUNT} berries from feeder` });
  }

  private grabFromTrough(): void {
    if (this.time.now < this.troughNextRefill) {
      const wait = Math.ceil((this.troughNextRefill - this.time.now) / 1000);
      pushToast({ type: "info", message: `Trough refilling... ${wait}s` });
      return;
    }
    this.troughNextRefill = this.time.now + TROUGH_REFILL_COOLDOWN_MS;
    this.inventory.water += TROUGH_GIVE_AMOUNT;
    this.refreshHotbar();
    this.spawnFloatText(240, 40 + 215, `+${TROUGH_GIVE_AMOUNT} WATER`, 0x4a9eff);
    this.spawnSparkle(240, 40 + 220);
    pushToast({ type: "success", message: `+${TROUGH_GIVE_AMOUNT} water from trough` });
  }

  // ─────────────────────────────────────────────────────────
  // PICKUPS
  // ─────────────────────────────────────────────────────────
  private spawnPickups(): void {
    const positions = [
      { x: 450, y: 200, frame: 0, value: 5, key: "berryRed" as InventoryKey },
      { x: 700, y: 280, frame: 1, value: 8, key: "berryBlue" as InventoryKey },
      { x: 850, y: 400, frame: 0, value: 5, key: "berryRed" as InventoryKey },
      { x: 600, y: 500, frame: 3, value: 10, key: "coin" as InventoryKey },
      { x: 480, y: 460, frame: 1, value: 8, key: "berryBlue" as InventoryKey },
      { x: 770, y: 180, frame: 3, value: 10, key: "coin" as InventoryKey },
      { x: 420, y: 380, frame: 2, value: 12, key: "egg" as InventoryKey },
      { x: 880, y: 280, frame: 2, value: 12, key: "egg" as InventoryKey },
    ];
    positions.forEach((p) => {
      const shadow = this.add.graphics();
      shadow.fillStyle(0x000000, 0.3);
      shadow.fillEllipse(p.x, p.y + 16, 18, 5);
      shadow.setDepth(7);
      this.addWorld(shadow);

      const sprite = this.add
        .sprite(p.x, p.y, "pickups", p.frame)
        .setScale(2)
        .setDepth(8)
        .setInteractive({ cursor: "pointer" });
      this.addWorld(sprite);

      this.tweens.add({
        targets: sprite,
        y: p.y - 5,
        duration: 800,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });

      sprite.on("pointerdown", () =>
        this.collectPickup(p.x, p.y, p.value, p.key, sprite, shadow),
      );
    });
  }

  private collectPickup(
    x: number,
    y: number,
    value: number,
    key: InventoryKey,
    sprite: Phaser.GameObjects.Sprite,
    shadow: Phaser.GameObjects.Graphics,
  ): void {
    this.spawnSparkle(x, y);
    this.spawnFloatText(x, y, `+${value} FTK`, PixelTheme.colors.ftkGold);
    this.hudFTK += value;
    if (this.hudFTKText) this.hudFTKText.setText(`${this.hudFTK} FTK`);

    this.inventory[key] += 1;
    this.refreshHotbar();

    sprite.destroy();
    shadow.destroy();
  }

  private spawnSparkle(x: number, y: number): void {
    const g = this.add.graphics().setDepth(15);
    g.fillStyle(0xffeb3b, 1);
    g.fillRect(x - 1, y - 1, 2, 2);
    g.fillRect(x - 6, y, 2, 2);
    g.fillRect(x + 6, y, 2, 2);
    g.fillRect(x, y - 6, 2, 2);
    g.fillRect(x, y + 6, 2, 2);
    this.addWorld(g);
    this.tweens.add({
      targets: g,
      alpha: 0,
      duration: 400,
      onComplete: () => g.destroy(),
    });
  }

  private spawnFloatText(x: number, y: number, msg: string, color: number): void {
    const t = this.add
      .text(x, y, msg, PixelTheme.textStyle("sm", color))
      .setOrigin(0.5)
      .setDepth(820);
    this.addWorld(t);
    this.tweens.add({
      targets: t,
      y: y - 28,
      alpha: 0,
      duration: 900,
      ease: "Sine.out",
      onComplete: () => t.destroy(),
    });
  }

  // ─────────────────────────────────────────────────────────
  // PLAYER
  // ─────────────────────────────────────────────────────────
  private createPlayer(): void {
    this.player = this.add
      .sprite(600, 350, "player")
      .setScale(2)
      .setOrigin(0.5, 0.85)
      .setDepth(50);
    this.player.play("player-idle-down");
    this.addWorld(this.player);

    const pShadow = this.add.graphics();
    pShadow.fillStyle(0x000000, 0.35);
    pShadow.fillEllipse(0, 0, 22, 6);
    pShadow.setDepth(49);
    this.addWorld(pShadow);
    this.events.on("postupdate", () => {
      pShadow.x = this.player.x;
      pShadow.y = this.player.y - 2;
    });

    if (!this.input.keyboard) return;
    this.cursors = this.input.keyboard.createCursorKeys();
    this.wasd = this.input.keyboard.addKeys({
      W: Phaser.Input.Keyboard.KeyCodes.W,
      A: Phaser.Input.Keyboard.KeyCodes.A,
      S: Phaser.Input.Keyboard.KeyCodes.S,
      D: Phaser.Input.Keyboard.KeyCodes.D,
    }) as {
      W: Phaser.Input.Keyboard.Key;
      A: Phaser.Input.Keyboard.Key;
      S: Phaser.Input.Keyboard.Key;
      D: Phaser.Input.Keyboard.Key;
    };
    this.eKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);
    this.eKey.on("down", () => this.tryInteract());
    this.qKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.Q);
    this.qKey.on("down", () => this.tryInteractSecondary());
  }

  // ─────────────────────────────────────────────────────────
  // INTERACTABLES + ACTION PROMPT
  // ─────────────────────────────────────────────────────────
  private registerInteractables(): void {
    // Chickens (E = feed, Q = water)
    this.chickens.forEach((c) => {
      this.interactables.push({
        kind: "feed",
        x: () => c.container.x,
        y: () => c.container.y - 8,
        range: FEED_RANGE,
        label: () => `[E] FEED ${c.name}`,
        available: () => true,
        perform: () => this.feedChicken(c),
        secondaryLabel: () => "[Q] WATER",
        performSecondary: () => this.waterChicken(c),
      });
    });

    // Plots (plant/harvest)
    this.plots.forEach((p) => {
      this.interactables.push({
        kind: "plant",
        x: () => p.cx,
        y: () => p.cy - 8,
        range: PLOT_RANGE,
        label: () =>
          p.state === 0
            ? "[E] PLANT BERRY"
            : p.state === 4
              ? "[E] HARVEST"
              : `GROWING ${p.state}/4`,
        available: () => p.state === 0 || p.state === 4,
        perform: () => {
          if (p.state === 0) this.plantPlot(p);
          else if (p.state === 4) this.harvestPlot(p);
        },
      });
    });

    // Feeder building (refill berry supply)
    this.interactables.push({
      kind: "feeder",
      x: () => 256,
      y: () => 40 + 100,
      range: FEEDER_RANGE,
      label: () =>
        this.time.now < this.feederNextRefill
          ? `[E] FEEDER (${Math.ceil((this.feederNextRefill - this.time.now) / 1000)}s)`
          : `[E] GRAB +${FEEDER_GIVE_AMOUNT} BERRY`,
      available: () => true,
      perform: () => this.grabFromFeeder(),
    });

    // Water trough (refill water supply)
    this.interactables.push({
      kind: "trough",
      x: () => 240,
      y: () => 40 + 212,
      range: TROUGH_RANGE,
      label: () =>
        this.time.now < this.troughNextRefill
          ? `[E] TROUGH (${Math.ceil((this.troughNextRefill - this.time.now) / 1000)}s)`
          : `[E] FILL +${TROUGH_GIVE_AMOUNT} WATER`,
      available: () => true,
      perform: () => this.grabFromTrough(),
    });

    // Portal
    this.interactables.push({
      kind: "portal",
      x: () => this.portalSprite.x,
      y: () => this.portalSprite.y - 16,
      range: PORTAL_RANGE,
      label: () => "[E] ENTER PORTAL",
      available: () => true,
      perform: () => {
        pushToast({ type: "info", message: "Forest Zone — coming soon!" });
        this.cameras.main.flash(400, 200, 100, 240);
      },
    });
  }

  private createPromptUI(): void {
    this.promptBg = this.add.graphics();
    this.promptText = this.add
      .text(0, 0, "", PixelTheme.textStyle("xs", PixelTheme.colors.textYellow))
      .setOrigin(0.5);
    this.promptContainer = this.add
      .container(0, 0, [this.promptBg, this.promptText])
      .setDepth(830)
      .setVisible(false);
    this.addWorld(this.promptContainer);
  }

  private updateActionPrompt(): void {
    if (!this.player) return;
    let nearest: Interactable | null = null;
    let nearestDist = Infinity;
    for (const it of this.interactables) {
      if (!it.available()) continue;
      const dx = it.x() - this.player.x;
      const dy = it.y() - this.player.y;
      const d = Math.hypot(dx, dy);
      if (d <= it.range && d < nearestDist) {
        nearest = it;
        nearestDist = d;
      }
    }

    if (!nearest) {
      if (this.promptContainer.visible) this.promptContainer.setVisible(false);
      this.currentInteract = null;
      return;
    }

    this.currentInteract = nearest;
    const primary = nearest.label();
    const secondary = nearest.secondaryLabel ? nearest.secondaryLabel() : null;
    const text = secondary ? `${primary}\n${secondary}` : primary;
    this.promptText.setText(text);
    this.promptText.setLineSpacing(2);
    const w = this.promptText.width + 12;
    const h = this.promptText.height + 6;

    this.promptBg.clear();
    this.promptBg.fillStyle(PixelTheme.colors.bgDeep, 0.92);
    this.promptBg.fillRect(-w / 2, -h / 2, w, h);
    this.promptBg.lineStyle(1, PixelTheme.colors.borderBright, 1);
    this.promptBg.strokeRect(-w / 2, -h / 2, w, h);
    // Tail (down arrow under bubble)
    this.promptBg.fillStyle(PixelTheme.colors.bgDeep, 0.92);
    this.promptBg.fillTriangle(-3, h / 2, 3, h / 2, 0, h / 2 + 4);

    const offsetY = secondary ? -36 : -28;
    this.promptContainer
      .setPosition(nearest.x(), nearest.y() + offsetY)
      .setVisible(true);
  }

  private tryInteract(): void {
    if (this.currentInteract && this.currentInteract.available()) {
      this.currentInteract.perform();
    }
  }

  private tryInteractSecondary(): void {
    if (this.currentInteract && this.currentInteract.performSecondary) {
      this.currentInteract.performSecondary();
    }
  }

  // ─────────────────────────────────────────────────────────
  // SPEECH BUBBLES
  // ─────────────────────────────────────────────────────────
  private startSpeechBubbleLoop(): void {
    const phrases = [
      "Cluck cluck!",
      "Doi qua...",
      "Ngon!",
      "...",
      "Co an?",
      "Buon ngu zZ",
      "Hoot!",
      "Yay!",
    ];
    this.time.addEvent({
      delay: 5000,
      loop: true,
      callback: () => {
        if (this.chickens.size === 0) return;
        const arr = Array.from(this.chickens.values());
        const c = arr[Math.floor(Math.random() * arr.length)];
        if (!c) return;
        const phrase = phrases[Math.floor(Math.random() * phrases.length)] ?? "Cluck!";
        this.spawnSpeechBubble(c.container.x, c.container.y - 50, phrase);
      },
    });
  }

  private spawnSpeechBubble(x: number, y: number, message: string): void {
    const txt = this.add
      .text(0, -2, message, PixelTheme.textStyle("xs", PixelTheme.colors.bgDeep))
      .setOrigin(0.5);
    const padX = 4;
    const padY = 2;
    const w = txt.width + padX * 2;
    const h = txt.height + padY * 2;

    const bg = this.add.graphics();
    bg.fillStyle(0xffffff, 1);
    bg.fillRect(-w / 2, -h / 2, w, h);
    bg.lineStyle(1, PixelTheme.colors.bgDeep, 1);
    bg.strokeRect(-w / 2, -h / 2, w, h);
    bg.fillStyle(0xffffff, 1);
    bg.fillTriangle(-3, h / 2, 3, h / 2, 0, h / 2 + 4);
    bg.lineStyle(1, PixelTheme.colors.bgDeep, 1);
    bg.lineBetween(-3, h / 2, 0, h / 2 + 4);
    bg.lineBetween(3, h / 2, 0, h / 2 + 4);

    const container = this.add.container(x, y, [bg, txt]).setDepth(80);
    this.addWorld(container);

    container.alpha = 0;
    this.tweens.add({ targets: container, alpha: 1, y: y - 6, duration: 200 });

    this.time.delayedCall(2400, () => {
      this.tweens.add({
        targets: container,
        alpha: 0,
        y: y - 14,
        duration: 400,
        onComplete: () => container.destroy(),
      });
    });
  }

  // ─────────────────────────────────────────────────────────
  // DAY / NIGHT
  // ─────────────────────────────────────────────────────────
  private createDayNightOverlay(): void {
    this.dayOverlay = this.add
      .rectangle(0, 40, 960, 592, 0xff7700, 0)
      .setOrigin(0, 0)
      .setDepth(750);
    this.nightOverlay = this.add
      .rectangle(0, 40, 960, 592, 0x111133, 0)
      .setOrigin(0, 0)
      .setDepth(751);
    this.addWorld(this.dayOverlay);
    this.addWorld(this.nightOverlay);
  }

  private startDayNightCycle(): void {
    const advance = () => {
      this.dayPhase = (this.dayPhase + 1) % 4;
      const phaseLabel = this.dayPhaseLabels[this.dayPhase] ?? "DAY";
      let dayAlpha = 0;
      let nightAlpha = 0;
      let dayColor = 0xff7700;
      switch (this.dayPhase) {
        case 0:
          dayAlpha = 0;
          nightAlpha = 0;
          break;
        case 1:
          dayColor = 0xff6611;
          dayAlpha = 0.32;
          nightAlpha = 0;
          break;
        case 2:
          dayAlpha = 0;
          nightAlpha = 0.55;
          break;
        case 3:
          dayColor = 0xffaa33;
          dayAlpha = 0.28;
          nightAlpha = 0.1;
          break;
      }
      this.dayOverlay.fillColor = dayColor;
      this.tweens.add({
        targets: this.dayOverlay,
        fillAlpha: dayAlpha,
        duration: 3000,
      });
      this.tweens.add({
        targets: this.nightOverlay,
        fillAlpha: nightAlpha,
        duration: 3000,
      });
      if (this.hudClockText) this.hudClockText.setText(`☀ ${phaseLabel}`);
    };

    if (this.hudClockText) this.hudClockText.setText(`☀ DAY`);
    this.time.addEvent({
      delay: DAY_PHASE_MS,
      loop: true,
      callback: advance,
    });
  }

  // ─────────────────────────────────────────────────────────
  // WEATHER (rain)
  // ─────────────────────────────────────────────────────────
  private createRain(): void {
    const emitter = this.add.particles(0, 0, "rain-drop", {
      x: { min: -100, max: 1100 },
      y: 30,
      lifespan: 800,
      speedY: { min: 700, max: 900 },
      speedX: { min: -100, max: -60 },
      quantity: 2,
      frequency: 25,
      alpha: { start: 0.85, end: 0.4 },
      scale: { start: 1, end: 1 },
      emitting: false,
    });
    emitter.setDepth(760);
    this.addWorld(emitter);
    this.rainEmitter = emitter;
  }

  private startWeatherCycle(): void {
    this.time.addEvent({
      delay: RAIN_INTERVAL_MS,
      loop: true,
      callback: () => {
        if (this.isRaining) return;
        if (Math.random() > RAIN_CHANCE) return;
        this.startRain();
      },
    });
  }

  private startRain(): void {
    if (!this.rainEmitter || this.isRaining) return;
    this.isRaining = true;
    this.rainEmitter.start();
    if (this.weatherText) this.weatherText.setText("☂ RAIN");
    pushToast({ type: "info", message: "It started raining..." });
    // Slight cloud darkening
    this.tweens.add({
      targets: this.dayOverlay,
      fillAlpha: Math.min(1, (this.dayOverlay.fillAlpha as number) + 0.15),
      duration: 1500,
    });
    this.time.delayedCall(RAIN_DURATION_MS, () => this.stopRain());
  }

  private stopRain(): void {
    if (!this.rainEmitter || !this.isRaining) return;
    this.isRaining = false;
    this.rainEmitter.stop();
    if (this.weatherText) this.weatherText.setText("☀ CLEAR");
    pushToast({ type: "info", message: "The rain has stopped." });
  }

  // ─────────────────────────────────────────────────────────
  // MINIMAP
  // ─────────────────────────────────────────────────────────
  private createMinimap(): void {
    // Place inside game world top-right corner. Use UI camera.
    const mx = 832;
    const my = 50;
    const mw = 116;
    const mh = 76;

    const bg = this.add.graphics();
    bg.fillStyle(PixelTheme.colors.bgDeep, 0.85);
    bg.fillRect(mx - 3, my - 3, mw + 6, mh + 6);
    bg.lineStyle(2, PixelTheme.colors.borderBright, 1);
    bg.strokeRect(mx - 3, my - 3, mw + 6, mh + 6);

    // Dirt half (left ~33%)
    const dirtW = Math.floor(mw * 0.33);
    bg.fillStyle(0x6b4513, 1);
    bg.fillRect(mx, my, dirtW, mh);
    // Grass half
    bg.fillStyle(0x3d7a28, 1);
    bg.fillRect(mx + dirtW, my, mw - dirtW, mh);
    // Fence line
    bg.lineStyle(1, 0x8b5e3c, 1);
    bg.lineBetween(mx + dirtW, my, mx + dirtW, my + mh);
    // Sand path horizontal
    bg.fillStyle(0xc8b89a, 1);
    bg.fillRect(mx + dirtW, my + Math.floor(mh * 0.5), mw - dirtW, 2);
    // Stone path vertical
    bg.fillStyle(0x808080, 1);
    bg.fillRect(mx + dirtW + Math.floor((mw - dirtW) * 0.4), my, 2, mh);

    // Buildings
    bg.fillStyle(0xcd7f32, 1);
    bg.fillRect(mx + 6, my + 6, 12, 14); // house
    bg.fillStyle(0x6b8a61, 1);
    bg.fillRect(mx + 24, my + 12, 4, 6); // feeder
    bg.fillStyle(0x1a4a7a, 1);
    bg.fillRect(mx + 22, my + 28, 8, 3); // water

    // Title
    this.add
      .text(mx + mw / 2, my - 12, "[ MAP ]", PixelTheme.textStyle("xs", PixelTheme.colors.textYellow))
      .setOrigin(0.5);

    bg.setDepth(105);
    this.minimapBg = bg;
    this.addUI(bg);

    // Dynamic dots layer
    const dots = this.add.graphics().setDepth(106);
    this.minimapDots = dots;
    this.addUI(dots);

    // Title text needs to be UI too
    const title = this.add
      .text(mx + mw / 2, my - 12, "[ MAP ]", PixelTheme.textStyle("xs", PixelTheme.colors.textYellow))
      .setOrigin(0.5)
      .setDepth(106);
    this.addUI(title);
  }

  private updateMinimap(): void {
    if (!this.minimapDots || !this.player) return;
    const mx = 832;
    const my = 50;
    const mw = 116;
    const mh = 76;
    // Convert world coord (x: 0..960, y: 40..632) to minimap coord
    const toMM = (wx: number, wy: number): { x: number; y: number } => ({
      x: mx + (wx / 960) * mw,
      y: my + ((wy - 40) / 592) * mh,
    });

    const g = this.minimapDots;
    g.clear();

    // Plots
    this.plots.forEach((p) => {
      const m = toMM(p.cx, p.cy);
      const c = p.state === 4 ? 0xff66aa : p.state === 0 ? 0x4f3210 : 0x66cc55;
      g.fillStyle(c, 1);
      g.fillRect(Math.floor(m.x) - 1, Math.floor(m.y) - 1, 2, 2);
    });

    // Chickens
    this.chickens.forEach((c) => {
      const m = toMM(c.container.x, c.container.y);
      g.fillStyle(PixelTheme.tierColor(c.tier), 1);
      g.fillRect(Math.floor(m.x) - 1, Math.floor(m.y) - 1, 3, 3);
    });

    // Portal
    if (this.portalSprite) {
      const m = toMM(this.portalSprite.x, this.portalSprite.y);
      g.fillStyle(0x9c27b0, 1);
      g.fillRect(Math.floor(m.x) - 2, Math.floor(m.y) - 2, 4, 4);
    }

    // Player (blink)
    const m = toMM(this.player.x, this.player.y);
    const blink = Math.floor(this.time.now / 250) % 2 === 0;
    g.fillStyle(blink ? 0xffffff : 0xffeb3b, 1);
    g.fillRect(Math.floor(m.x) - 2, Math.floor(m.y) - 2, 4, 4);
  }

  // ─────────────────────────────────────────────────────────
  // HOTBAR
  // ─────────────────────────────────────────────────────────
  private createHotbar(): void {
    const slots = 9;
    const slotW = 44;
    const gap = 4;
    const totalW = slots * slotW + (slots - 1) * gap;
    const startX = (960 - totalW) / 2;
    const y = 580;

    const barBg = this.add.graphics();
    barBg.fillStyle(PixelTheme.colors.bgDeep, 0.7);
    barBg.fillRect(startX - 6, y - 6, totalW + 12, slotW + 12);
    barBg.lineStyle(1, PixelTheme.colors.borderMid, 0.6);
    barBg.strokeRect(startX - 6, y - 6, totalW + 12, slotW + 12);
    barBg.setScrollFactor(0).setDepth(99);
    this.addUI(barBg);

    for (let i = 0; i < slots; i++) {
      const x = startX + i * (slotW + gap);
      const isActive = i === 0;

      const slotG = this.add.graphics();
      slotG.fillStyle(PixelTheme.colors.bgPanel, 0.95);
      slotG.fillRect(x, y, slotW, slotW);
      slotG.lineStyle(2, isActive ? PixelTheme.colors.borderBright : PixelTheme.colors.borderDim, 1);
      slotG.strokeRect(x, y, slotW, slotW);
      slotG.setScrollFactor(0).setDepth(100);
      this.addUI(slotG);

      this.addUI(
        this.add
          .text(x + 3, y + 2, `${i + 1}`, PixelTheme.textStyle("xs", PixelTheme.colors.textGray))
          .setScrollFactor(0)
          .setDepth(101),
      );

      const item = this.hotbarSlots[i];
      if (item) {
        const sprite = this.add
          .sprite(x + slotW / 2, y + slotW / 2, "pickups", item.frame)
          .setScale(2)
          .setScrollFactor(0)
          .setDepth(101);
        this.addUI(sprite);
        const qtyText = this.add
          .text(
            x + slotW - 3,
            y + slotW - 11,
            `${this.inventory[item.key]}`,
            PixelTheme.textStyle("xs", PixelTheme.colors.textWhite),
          )
          .setOrigin(1, 0)
          .setScrollFactor(0)
          .setDepth(101);
        this.addUI(qtyText);
        this.hotbarTexts.set(item.key, qtyText);
      }
    }
  }

  private refreshHotbar(): void {
    this.hotbarTexts.forEach((text, key) => {
      text.setText(`${this.inventory[key]}`);
    });
  }

  // ─────────────────────────────────────────────────────────
  // HUD
  // ─────────────────────────────────────────────────────────
  private createHUD(): void {
    const hudBg = this.add.graphics();
    hudBg.fillStyle(PixelTheme.colors.bgDeep, 0.95);
    hudBg.fillRect(0, 0, 1280, 40);
    hudBg.lineStyle(1, PixelTheme.colors.borderMid, 0.8);
    hudBg.strokeRect(0, 38, 1280, 2);
    hudBg.setScrollFactor(0).setDepth(100);
    this.addUI(hudBg);

    const ftkIcon = this.add.graphics();
    ftkIcon.fillStyle(PixelTheme.colors.ftkGold, 1);
    ftkIcon.fillCircle(16, 20, 8);
    ftkIcon.fillStyle(0xb8860b, 1);
    ftkIcon.fillCircle(16, 20, 6);
    ftkIcon.fillStyle(PixelTheme.colors.ftkGold, 1);
    ftkIcon.fillRect(13, 17, 6, 6);
    ftkIcon.setScrollFactor(0).setDepth(101);
    this.addUI(ftkIcon);

    this.hudFTKText = this.addUI(
      this.add
        .text(30, 13, "0 FTK", PixelTheme.textStyle("sm", PixelTheme.colors.ftkGold))
        .setScrollFactor(0)
        .setDepth(101),
    );

    this.addUI(
      this.add
        .text(640, 13, "▶ FARM BASE #1 ◀", PixelTheme.textStyle("sm", PixelTheme.colors.textYellow))
        .setOrigin(0.5, 0)
        .setScrollFactor(0)
        .setDepth(101),
    );

    this.hudClockText = this.addUI(
      this.add
        .text(820, 13, "☀ DAY", PixelTheme.textStyle("xs", PixelTheme.colors.textYellow))
        .setScrollFactor(0)
        .setDepth(101),
    );

    this.weatherText = this.addUI(
      this.add
        .text(900, 13, "☀ CLEAR", PixelTheme.textStyle("xs", PixelTheme.colors.textGray))
        .setScrollFactor(0)
        .setDepth(101),
    );

    this.addUI(
      this.add
        .text(1000, 13, "LV.1", PixelTheme.textStyle("xs", PixelTheme.colors.textGray))
        .setScrollFactor(0)
        .setDepth(101),
    );

    this.addUI(
      this.add
        .text(1060, 13, "STREAK: 0", PixelTheme.textStyle("xs", PixelTheme.colors.textOrange))
        .setScrollFactor(0)
        .setDepth(101),
    );
  }

  // ─────────────────────────────────────────────────────────
  // SIDEBAR
  // ─────────────────────────────────────────────────────────
  private createSidebar(): void {
    const SX = 960;
    const bg = this.add.graphics();
    bg.fillStyle(PixelTheme.colors.bgPanel, 1);
    bg.fillRect(SX, 40, 320, 632);
    bg.lineStyle(1, PixelTheme.colors.borderMid, 0.6);
    bg.strokeRect(SX, 40, 320, 632);
    bg.setScrollFactor(0).setDepth(100);
    this.addUI(bg);

    this.createSidebarSection(SX, 48, "MISSIONS", 200, [
      { text: "▸ Collect 3 berries [0/3]", done: false },
      { text: "▸ Feed a chicken    [0/1]", done: false },
      { text: "▸ Plant a berry     [0/1]", done: false },
      { text: "▸ Login 7 days      [✓]", done: true },
    ]);

    this.createSidebarSection(SX, 270, "SELECTED", 160);
    this.sidebarInfo = this.addUI(
      this.add
        .text(
          SX + 12,
          298,
          "No chicken selected\nClick a chicken\nto view stats",
          PixelTheme.textStyle("xs", PixelTheme.colors.textGray),
        )
        .setScrollFactor(0)
        .setDepth(101),
    );

    this.createSidebarSection(SX, 450, "INVENTORY", 220);
    for (let i = 0; i < 9; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const slotX = SX + 12 + col * 72;
      const slotY = 480 + row * 60;
      const slotG = this.add.graphics();
      slotG.fillStyle(PixelTheme.colors.surfaceDark, 1);
      slotG.fillRect(slotX, slotY, 56, 56);
      slotG.lineStyle(1, PixelTheme.colors.borderDim, 1);
      slotG.strokeRect(slotX, slotY, 56, 56);
      slotG.fillStyle(PixelTheme.colors.borderMid, 0.5);
      slotG.fillRect(slotX, slotY, 4, 4);
      slotG.fillRect(slotX + 52, slotY, 4, 4);
      slotG.fillRect(slotX, slotY + 52, 4, 4);
      slotG.fillRect(slotX + 52, slotY + 52, 4, 4);
      slotG.setScrollFactor(0).setDepth(101);
      this.addUI(slotG);
    }
  }

  private createSidebarSection(
    sx: number,
    y: number,
    title: string,
    height: number,
    items?: Mission[],
  ): void {
    const headerG = this.add.graphics();
    headerG.fillStyle(PixelTheme.colors.surfaceDark, 1);
    headerG.fillRect(sx + 4, y, 312, 20);
    headerG.lineStyle(1, PixelTheme.colors.borderBright, 0.4);
    headerG.strokeRect(sx + 4, y, 312, height);
    headerG.setScrollFactor(0).setDepth(101);
    this.addUI(headerG);
    const accentG = this.add.graphics();
    accentG.fillStyle(PixelTheme.colors.borderBright, 1);
    accentG.fillRect(sx + 4, y, 3, 20);
    accentG.setScrollFactor(0).setDepth(102);
    this.addUI(accentG);
    this.addUI(
      this.add
        .text(sx + 12, y + 6, `[ ${title} ]`, PixelTheme.textStyle("xs", PixelTheme.colors.textYellow))
        .setScrollFactor(0)
        .setDepth(102),
    );
    if (items) {
      items.forEach((item, i) => {
        const color = item.done ? PixelTheme.colors.textGreen : PixelTheme.colors.textWhite;
        this.addUI(
          this.add
            .text(sx + 12, y + 28 + i * 18, item.text, PixelTheme.textStyle("xs", color))
            .setScrollFactor(0)
            .setDepth(102),
        );
      });
    }
  }

  private createNavBar(): void {
    const navY = 680;
    const navW = 960;
    const bg = this.add.graphics();
    bg.fillStyle(PixelTheme.colors.bgDeep, 1);
    bg.fillRect(0, navY, navW, 40);
    bg.lineStyle(1, PixelTheme.colors.borderMid, 0.8);
    bg.strokeRect(0, navY - 1, navW, 2);
    bg.setScrollFactor(0).setDepth(100);
    this.addUI(bg);

    const navItems: NavItem[] = [
      { label: "HOME", scene: "MainScene", active: true },
      { label: "CHICKEN", scene: "ChickenScene", active: false },
      { label: "GACHA", scene: "GachaScene", active: false },
      { label: "MARKET", scene: "MarketScene", active: false },
      { label: "PROFILE", scene: "ProfileScene", active: false },
    ];
    const btnW = navW / navItems.length;

    navItems.forEach((item, i) => {
      const btnX = i * btnW;
      const btnG = this.add.graphics();
      btnG.fillStyle(item.active ? PixelTheme.colors.surfaceMid : PixelTheme.colors.bgDeep, 1);
      btnG.fillRect(btnX, navY, btnW, 40);
      if (item.active) {
        btnG.fillStyle(PixelTheme.colors.borderBright, 1);
        btnG.fillRect(btnX, navY, btnW, 2);
      }
      btnG.setScrollFactor(0).setDepth(100);
      this.addUI(btnG);

      const label = this.add
        .text(
          btnX + btnW / 2,
          navY + 20,
          item.label,
          PixelTheme.textStyle(
            "xs",
            item.active ? PixelTheme.colors.textYellow : PixelTheme.colors.textGray,
          ),
        )
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(101);
      this.addUI(label);

      const zone = this.add
        .zone(btnX, navY, btnW, 40)
        .setOrigin(0, 0)
        .setInteractive({ cursor: "pointer" })
        .setScrollFactor(0)
        .setDepth(102);
      this.addUI(zone);
      zone.on("pointerover", () => {
        if (!item.active) {
          btnG.clear();
          btnG.fillStyle(PixelTheme.colors.surfaceLight, 1);
          btnG.fillRect(btnX, navY, btnW, 40);
          label.setColor("#ffd700");
        }
      });
      zone.on("pointerout", () => {
        if (!item.active) {
          btnG.clear();
          btnG.fillStyle(PixelTheme.colors.bgDeep, 1);
          btnG.fillRect(btnX, navY, btnW, 40);
          label.setColor("#8899aa");
        }
      });
      zone.on("pointerdown", () => {
        if (!item.active && this.scene.manager.keys[item.scene]) {
          this.scene.start(item.scene);
        }
      });
    });
  }

  private setupInput(): void {
    this.input.on(
      "pointerdown",
      (pointer: Phaser.Input.Pointer, currentlyOver: Phaser.GameObjects.GameObject[]) => {
        if (currentlyOver.length > 0) return;
        if (pointer.x >= 960 || pointer.y < 40 || pointer.y > 632) return;
        const wp = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
        this.playerTarget = { x: wp.x, y: wp.y };
      },
    );
  }

  // ─────────────────────────────────────────────────────────
  // SELECTED CHICKEN
  // ─────────────────────────────────────────────────────────
  private onSelectChicken(c: ChickenData): void {
    this.selectedChicken = c.id;
    this.refreshSelectedInfo(c);
    this.buildSidebarFeedButton(c);
  }

  private refreshSelectedInfo(c: ChickenData): void {
    if (this.sidebarInfo) {
      const feedReady = c.feedCooldownUntil <= this.time.now;
      const waterReady = c.waterCooldownUntil <= this.time.now;
      this.sidebarInfo.setText(
        [
          `NAME: ${c.name}`,
          `TIER: [${c.tier.toUpperCase()}]`,
          `HP:    ${c.health}/100`,
          `THIRST: ${c.thirst}/100`,
          `WT:    1.8 kg`,
          "",
          feedReady
            ? `[E] FEED  READY`
            : `[E] FEED  ${Math.ceil((c.feedCooldownUntil - this.time.now) / 1000)}s`,
          waterReady
            ? `[Q] WATER READY`
            : `[Q] WATER ${Math.ceil((c.waterCooldownUntil - this.time.now) / 1000)}s`,
        ].join("\n"),
      );
    }
  }

  private buildSidebarFeedButton(c: ChickenData): void {
    const SX = 960;
    if (this.sidebarFeedBtn) {
      this.sidebarFeedBtn.destroy();
      this.sidebarFeedBtn = null;
    }

    const baseY = 408;
    const bw = 138;
    const bh = 26;

    const feedBtn = this.makePixelButton(
      SX + 12,
      baseY,
      bw,
      bh,
      "[E] FEED -1 BERRY",
      PixelTheme.colors.textGreen,
      () => this.feedChicken(c),
    );
    const waterBtn = this.makePixelButton(
      SX + 162,
      baseY,
      bw,
      bh,
      "[Q] WATER -1",
      0x4a9eff,
      () => this.waterChicken(c),
    );

    const container = this.add.container(0, 0, [...feedBtn, ...waterBtn]).setDepth(105);
    this.sidebarFeedBtn = container;
    feedBtn.forEach((o) => this.addUI(o));
    waterBtn.forEach((o) => this.addUI(o));
  }

  private makePixelButton(
    bx: number,
    by: number,
    bw: number,
    bh: number,
    label: string,
    accentColor: number,
    onClick: () => void,
  ): Phaser.GameObjects.GameObject[] {
    const btnBg = this.add.graphics();
    const draw = (hovered: boolean) => {
      btnBg.clear();
      btnBg.fillStyle(hovered ? PixelTheme.colors.surfaceLight : PixelTheme.colors.surfaceDark, 1);
      btnBg.fillRect(bx, by, bw, bh);
      btnBg.lineStyle(2, accentColor, 1);
      btnBg.strokeRect(bx, by, bw, bh);
      // Top accent strip
      btnBg.fillStyle(accentColor, 0.4);
      btnBg.fillRect(bx + 2, by + 2, bw - 4, 1);
    };
    draw(false);

    const btnLabel = this.add
      .text(bx + bw / 2, by + bh / 2, label, PixelTheme.textStyle("xs", PixelTheme.colors.textWhite))
      .setOrigin(0.5);

    const btnZone = this.add
      .zone(bx, by, bw, bh)
      .setOrigin(0, 0)
      .setInteractive({ cursor: "pointer" });
    btnZone.on("pointerover", () => {
      draw(true);
      btnLabel.setColor("#ffd700");
    });
    btnZone.on("pointerout", () => {
      draw(false);
      btnLabel.setColor("#ffffff");
    });
    btnZone.on("pointerdown", onClick);

    return [btnBg, btnLabel, btnZone];
  }
}

// ────────────────────────── helpers ──────────────────────────
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(arr: readonly T[], rand: () => number): T {
  const idx = Math.floor(rand() * arr.length);
  return arr[idx] ?? arr[0]!;
}
