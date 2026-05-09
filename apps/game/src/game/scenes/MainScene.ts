import Phaser from "phaser";
import { PixelTheme } from "../PixelTheme";
import { pushToast } from "../../stores/toastStore";
import { EventBus } from "../EventBus";

type Direction = "down" | "up" | "left" | "right";
type Tier = "bronze" | "silver" | "gold" | "diamond";

type ChickenData = {
  id: string;
  name: string;
  tier: Tier;
  health: number;
  thirst: number;
  weight: number;
  steps: number;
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

type PlotState = 0 | 1 | 2 | 3 | 4;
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

type InteractKind = "feed" | "plant" | "harvest" | "portal" | "feeder" | "trough";
type Interactable = {
  kind: InteractKind;
  x: () => number;
  y: () => number;
  range: number;
  label: () => string;
  available: () => boolean;
  perform: () => void;
  secondaryLabel?: () => string | null;
  performSecondary?: () => void;
};

type ChickenPopupRefs = {
  objects: Phaser.GameObjects.GameObject[];
  hpFill: Phaser.GameObjects.Graphics;
  thirstFill: Phaser.GameObjects.Graphics;
  hpText: Phaser.GameObjects.Text;
  thirstText: Phaser.GameObjects.Text;
  cooldownText: Phaser.GameObjects.Text;
  chickenId: string;
  // Cached layout coords for refresh
  barX: number;
  barY: number;
  tBarY: number;
  barW: number;
  barH: number;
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

// ── Layout (1280×720) ──────────────────────────────────────
// 0..40       HUD top bar
// 40..640     game world (1280×600)
// 640..680    missions strip
// 680..720    nav bar
const HUD_H = 40;
const WORLD_Y = 40;
const WORLD_W = 1280;
const WORLD_H = 600;
const BOTTOM_Y = 640;
const NAV_Y = 680;

const PLAYER_SPEED = 130;
const PLAYER_BOUNDS = { minX: 16, maxX: 1264, minY: 60, maxY: 632 };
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
const FEEDER_GIVE_AMOUNT = 3;
const TROUGH_GIVE_AMOUNT = 3;
const PLOT_STAGE_MS = 8000;
const PLOT_HARVEST_GAIN = 5;
const DAY_PHASE_MS = 18000;
const RAIN_INTERVAL_MS = 60000;
const RAIN_DURATION_MS = 12000;
const RAIN_CHANCE = 0.5;
const STAT_DECAY_MS = 8000;
const STAT_DECAY_AMOUNT = 1;
const STAT_LOW_THRESHOLD = 30;

// ── Vietnamese strings ───────────────────────────────────
const TXT = {
  farmName: "▶ CƠ SỞ #1 ◀",
  ftk: "FTK",
  level: "CẤP",
  streak: "CHUỖI",
  bag: "TÚI",
  notif: "BÁO",
  farm: "TRẠI",
  day: ["NGÀY", "HOÀNG HÔN", "ĐÊM", "BÌNH MINH"] as const,
  weatherClear: "☀ TRỜI ĐẸP",
  weatherRain: "☂ MƯA",
  missionsTitle: "NHIỆM VỤ",
  navItems: [
    { label: "TRANG CHỦ", scene: "MainScene" },
    { label: "GÀ", scene: "ChickenScene" },
    { label: "GACHA", scene: "GachaScene" },
    { label: "CHỢ", scene: "MarketScene" },
    { label: "HỒ SƠ", scene: "ProfileScene" },
  ] as const,
  buildingHouse: "CHUỒNG GÀ",
  buildingFeeder: "MÁNG ĂN",
  buildingTrough: "MÁNG NƯỚC",
  buildingPlots: "VƯỜN BERRY",
  zoneNFT: "✦ SÂN NFT ✦",
  portalLabel: "CỔNG",
  // Action prompts
  actFeedNamed: (n: string) => `[E] CHO ${n.toUpperCase()} ĂN`,
  actWater: "[Q] CHO UỐNG",
  actPlant: "[E] TRỒNG BERRY",
  actHarvest: "[E] THU HOẠCH",
  actGrowing: (s: number) => `LỚN LÊN ${s}/4`,
  actFeederGive: (n: number) => `[E] LẤY +${n} BERRY`,
  actFeederWait: (s: number) => `[E] MÁNG ĂN (${s}s)`,
  actTroughGive: (n: number) => `[E] HỨNG +${n} NƯỚC`,
  actTroughWait: (s: number) => `[E] MÁNG NƯỚC (${s}s)`,
  actPortal: "[E] VÀO CỔNG",
  // Toasts
  toastNoBerry: "Hết berry để cho ăn!",
  toastNoWater: "Hết nước! Đến máng nước hứng thêm.",
  toastFull: (n: string) => `${n} đang no, đợi một chút.`,
  toastNotThirsty: (n: string) => `${n} chưa khát, đợi một chút.`,
  toastFedOk: (n: string, a: number, b: number) => `${n}: HP ${a} → ${b}`,
  toastWaterOk: (n: string, a: number, b: number) => `${n}: KHÁT ${a} → ${b}`,
  toastHungry: (n: string) => `${n} đang đói!`,
  toastThirsty: (n: string) => `${n} đang khát!`,
  toastFeederWait: (s: number) => `Máng ăn đang nạp lại... ${s}s`,
  toastTroughWait: (s: number) => `Máng nước đang nạp lại... ${s}s`,
  toastFeederOk: (n: number) => `+${n} berry từ máng ăn`,
  toastTroughOk: (n: number) => `+${n} nước từ máng nước`,
  toastPortal: "Khu Rừng — sắp ra mắt!",
  toastRainStart: "Trời bắt đầu mưa...",
  toastRainEnd: "Trời tạnh mưa rồi.",
  toastPlantHint: "Đến gần ô đất hơn.",
  toastNoSeed: "Hết hạt berry để trồng!",
  toastHarvestOk: (n: number) => `Thu hoạch ${n} berry (+3 FTK)`,
  toastGrowing: (s: number) => `Cây đang lớn... ${s}/4`,
  // Float texts
  floatPlanted: "ĐÃ TRỒNG",
  floatBerry: (n: number) => `+${n} BERRY`,
  floatHP: (n: number) => `+${n} HP`,
  floatH2O: (n: number) => `+${n} NƯỚC`,
  // Popup
  popupTitle: "[ THÔNG TIN GÀ ]",
  popupName: "TÊN",
  popupTier: "BẬC",
  popupHP: "MÁU",
  popupThirst: "KHÁT",
  popupWeight: "CÂN",
  popupSteps: "BƯỚC",
  popupReady: "SẴN SÀNG",
  popupClose: "[X] ĐÓNG",
  popupFeedBtn: "[E] CHO ĂN -1 BERRY",
  popupWaterBtn: "[Q] CHO UỐNG -1 NƯỚC",
  // Speech
  speech: ["Cục cục!", "Đói quá...", "Ngon!", "...", "Có ăn?", "Buồn ngủ zZ", "Hú!", "Yay!"],
  // Missions
  missions: [
    { text: "▸ Hái 3 berry [0/3]", done: false },
    { text: "▸ Cho gà ăn [0/1]", done: false },
    { text: "▸ Trồng 1 berry [0/1]", done: false },
    { text: "▸ Đăng nhập 7 ngày [✓]", done: true },
  ] as Mission[],
} as const;

export class MainScene extends Phaser.Scene {
  static KEY = "MainScene";

  // World ─────────────────────────────────
  private map!: Phaser.Tilemaps.Tilemap;
  private tileset!: Phaser.Tilemaps.Tileset;
  private groundLayer!: Phaser.Tilemaps.TilemapLayer;
  private uiCamera!: Phaser.Cameras.Scene2D.Camera;

  // Entities ──────────────────────────────
  private chickens: Map<string, ChickenData> = new Map();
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
  private escKey!: Phaser.Input.Keyboard.Key;

  // HUD ───────────────────────────────────
  private hudFTKText!: Phaser.GameObjects.Text;
  private hudFTK = 0;
  private hudClockText!: Phaser.GameObjects.Text;
  private weatherText!: Phaser.GameObjects.Text;

  // Inventory ─────────────────────────────
  private inventory: Inventory = { berryRed: 5, berryBlue: 3, egg: 12, coin: 99, water: 3 };

  // Refill cooldowns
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

  // Day/Night
  private dayOverlay!: Phaser.GameObjects.Rectangle;
  private nightOverlay!: Phaser.GameObjects.Rectangle;
  private dayPhase = 0;

  // Weather
  private rainEmitter: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private isRaining = false;

  // Chicken stats popup
  private chickenPopup: ChickenPopupRefs | null = null;

  // Object tracking
  private worldObjects: Phaser.GameObjects.GameObject[] = [];
  private uiObjects: Phaser.GameObjects.GameObject[] = [];

  private readonly CAM_BOUNDS = { x: 0, y: WORLD_Y, w: WORLD_W, h: WORLD_H };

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
    this.createBottomPanel();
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
    this.cameras.main.setViewport(0, WORLD_Y, WORLD_W, WORLD_H);
    this.cameras.main.setBackgroundColor(PixelTheme.colors.bgDeep);

    const uiCam = this.cameras.add(0, 0, 1280, 720);
    uiCam.setScroll(0, 0);
    uiCam.transparent = true;
    this.uiCamera = uiCam;
  }

  private createTilemap(): void {
    // 80 cols × 38 rows × 16 = 1280 × 608 (covers 600 viewport)
    this.map = this.make.tilemap({
      tileWidth: 16,
      tileHeight: 16,
      width: 80,
      height: 38,
    });
    const ts = this.map.addTilesetImage("tiles", "tileset", 16, 16);
    if (!ts) throw new Error("Cannot add tileset 'tileset'");
    this.tileset = ts;

    const ground = this.map.createBlankLayer("ground", this.tileset, 0, WORLD_Y);
    if (!ground) throw new Error("Cannot create ground layer");
    this.groundLayer = ground;
    this.addWorld(ground);

    const rand = mulberry32(0xc0ffee);
    const dirtVariants = [TILE.dirtA, TILE.dirtB, TILE.dirtB, TILE.dirtPebble];
    const grassVariants = [TILE.grassA, TILE.grassA, TILE.grassB, TILE.grassB];

    // Dirt zone (col 0-19)
    for (let row = 0; row < 38; row++) {
      for (let col = 0; col < 20; col++) {
        const r = rand();
        const idx = r < 0.05 ? TILE.dirtDark : pick(dirtVariants, rand);
        this.groundLayer.putTileAt(idx, col, row);
      }
    }
    // Grass zone (col 20-79)
    for (let row = 0; row < 38; row++) {
      for (let col = 20; col < 80; col++) {
        const r = rand();
        let idx: number;
        if (r < 0.03) idx = TILE.grassFlowerY;
        else if (r < 0.06) idx = TILE.grassFlowerR;
        else if (r < 0.1) idx = TILE.grassDark;
        else idx = pick(grassVariants, rand);
        this.groundLayer.putTileAt(idx, col, row);
      }
    }
    // Sand path horizontal (row 18) in grass zone
    for (let col = 20; col < 80; col++) {
      const r = rand();
      this.groundLayer.putTileAt(r < 0.2 ? TILE.sandB : TILE.sandA, col, 18);
    }
    // Stone path vertical (col 50) in grass zone
    for (let row = 0; row < 38; row++) {
      const r = rand();
      this.groundLayer.putTileAt(r < 0.25 ? TILE.stoneB : TILE.stoneA, 50, row);
    }
    // Top edge of grass = special grass-edge tile
    for (let col = 20; col < 80; col++) {
      this.groundLayer.putTileAt(TILE.grassEdge, col, 0);
    }
  }

  private createSky(): void {
    const sky = this.add.graphics();
    sky.fillStyle(0x9ed7f0, 0.45);
    sky.fillRect(0, WORLD_Y, WORLD_W, 12);
    this.addWorld(sky);

    const sun = this.add.graphics();
    sun.fillStyle(0xfff8a0, 0.15);
    sun.fillCircle(1180, 70, 22);
    sun.fillStyle(0xfff8a0, 0.3);
    sun.fillCircle(1180, 70, 16);
    sun.fillStyle(0xffeb3b, 1);
    sun.fillCircle(1180, 70, 10);
    sun.fillStyle(0xffffff, 0.7);
    sun.fillCircle(1176, 66, 3);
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
      { frame: 0, y: 80, speed: 32000, scale: 1.5, alpha: 0.85, startX: 360 },
      { frame: 1, y: 130, speed: 50000, scale: 2, alpha: 0.7, startX: 600 },
      { frame: 2, y: 200, speed: 42000, scale: 1.2, alpha: 0.9, startX: 900 },
      { frame: 0, y: 110, speed: 38000, scale: 1.3, alpha: 0.75, startX: 1100 },
    ];
    cloudConfigs.forEach((cfg) => {
      const cloud = this.add
        .sprite(cfg.startX, cfg.y + WORLD_Y, "clouds", cfg.frame)
        .setScale(cfg.scale)
        .setAlpha(cfg.alpha)
        .setDepth(2);
      this.addWorld(cloud);
      this.tweens.add({
        targets: cloud,
        x: WORLD_W + 100,
        duration: cfg.speed,
        repeat: -1,
        onRepeat: () => {
          cloud.x = -100;
        },
      });
    });
  }

  private createBuildings(): void {
    // Chicken house (pixel style, high contrast)
    const houseX = 48;
    const houseY = WORLD_Y + 30;
    const houseW = 114;
    const houseH = 126;
    const houseG = this.add.graphics();
    houseG.fillStyle(0x000000, 0.24);
    houseG.fillRect(houseX - 4, houseY + 8, houseW + 10, houseH + 8);
    houseG.fillStyle(0xe8c894, 1);
    houseG.fillRect(houseX, houseY + 26, houseW, 88);
    houseG.fillStyle(0xd4b079, 1);
    for (let y = houseY + 32; y < houseY + 112; y += 8) {
      houseG.fillRect(houseX + 4, y, houseW - 8, 2);
    }
    houseG.fillStyle(0x5f271d, 1);
    houseG.fillRect(houseX - 2, houseY + 18, houseW + 4, 12);
    houseG.fillStyle(0xaa4a34, 1);
    houseG.fillRect(houseX - 6, houseY + 6, houseW + 12, 14);
    houseG.fillStyle(0xc85e43, 1);
    for (let x = houseX - 2; x < houseX + houseW; x += 10) {
      houseG.fillRect(x, houseY + 10, 7, 2);
    }
    houseG.fillStyle(0x713828, 1);
    houseG.fillRect(houseX + 44, houseY + 86, 28, 28);
    houseG.fillStyle(0x4f251b, 1);
    houseG.fillRect(houseX + 66, houseY + 101, 3, 3);
    houseG.fillStyle(0x8fd4ff, 1);
    houseG.fillRect(houseX + 12, houseY + 50, 22, 18);
    houseG.fillRect(houseX + 80, houseY + 50, 22, 18);
    houseG.lineStyle(2, 0x4a8db2, 1);
    houseG.strokeRect(houseX + 12, houseY + 50, 22, 18);
    houseG.strokeRect(houseX + 80, houseY + 50, 22, 18);
    houseG.lineStyle(1, 0x4a8db2, 1);
    houseG.lineBetween(houseX + 23, houseY + 50, houseX + 23, houseY + 68);
    houseG.lineBetween(houseX + 12, houseY + 59, houseX + 34, houseY + 59);
    houseG.lineBetween(houseX + 91, houseY + 50, houseX + 91, houseY + 68);
    houseG.lineBetween(houseX + 80, houseY + 59, houseX + 102, houseY + 59);
    houseG.fillStyle(0x815038, 1);
    houseG.fillRect(houseX + 82, houseY - 6, 12, 12);
    houseG.fillStyle(0x603726, 1);
    houseG.fillRect(houseX + 80, houseY - 10, 16, 4);
    houseG.lineStyle(2, 0x000000, 0.62);
    houseG.strokeRect(houseX, houseY + 6, houseW, 108);
    this.addWorld(houseG);

    // Chimney smoke
    for (let i = 0; i < 3; i++) {
      const puff = this.add.graphics();
      puff.fillStyle(0xeeeeee, 0.7);
      puff.fillCircle(0, 0, 3);
      puff.x = 136;
      puff.y = WORLD_Y - 4 - i * 4;
      this.addWorld(puff);
      this.tweens.add({
        targets: puff,
        y: puff.y - 30,
        alpha: 0,
        duration: 3000 + i * 500,
        repeat: -1,
        ease: "Sine.out",
        onRepeat: () => {
          puff.y = WORLD_Y - 4 - i * 4;
          puff.alpha = 0.7;
        },
      });
    }

    this.addWorld(
      this.add
        .text(104, WORLD_Y + 168, TXT.buildingHouse, PixelTheme.textStyle("xs", PixelTheme.colors.textGray))
        .setOrigin(0.5, 0),
    );

    // Feed trough
    const feederX = 222;
    const feederY = WORLD_Y + 96;
    const feederG = this.add.graphics();
    feederG.fillStyle(0x000000, 0.24);
    feederG.fillRect(feederX, feederY + 8, 76, 32);
    feederG.fillStyle(0x8d5f3f, 1);
    feederG.fillRect(feederX + 2, feederY, 72, 26);
    feederG.fillStyle(0x6d452c, 1);
    feederG.fillRect(feederX + 6, feederY + 5, 64, 5);
    feederG.fillStyle(0xdfbb55, 1);
    feederG.fillRect(feederX + 8, feederY + 11, 60, 11);
    feederG.fillStyle(0xc99b2e, 1);
    for (let x = feederX + 12; x < feederX + 66; x += 12) {
      feederG.fillRect(x, feederY + 14 + (x % 3), 5, 2);
    }
    feederG.lineStyle(2, 0x5b3a24, 1);
    feederG.strokeRect(feederX + 2, feederY, 72, 26);
    this.addWorld(feederG);
    const grainShine = this.add.rectangle(feederX + 26, feederY + 13, 9, 2, 0xffe993, 0.85).setDepth(2);
    this.addWorld(grainShine);
    this.tweens.add({
      targets: grainShine,
      x: feederX + 56,
      alpha: 0.35,
      duration: 1400,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
    this.addWorld(
      this.add
        .text(feederX + 40, WORLD_Y + 132, TXT.buildingFeeder, PixelTheme.textStyle("xs", PixelTheme.colors.textGray))
        .setOrigin(0.5, 0),
    );

    // Water trough
    const troughX = 188;
    const troughY = WORLD_Y + 196;
    const waterG = this.add.graphics();
    waterG.fillStyle(0x000000, 0.24);
    waterG.fillRect(troughX - 2, troughY + 8, 100, 32);
    waterG.fillStyle(0x72808d, 1);
    waterG.fillRect(troughX, troughY, 96, 28);
    waterG.fillStyle(0x98a9b8, 1);
    waterG.fillRect(troughX + 4, troughY + 4, 88, 6);
    waterG.fillStyle(0x2c7fd3, 0.95);
    waterG.fillRect(troughX + 6, troughY + 11, 84, 11);
    waterG.lineStyle(2, 0x4b5f6d, 1);
    waterG.strokeRect(troughX, troughY, 96, 28);
    this.addWorld(waterG);
    const waterRipple = this.add.graphics();
    waterRipple.fillStyle(0x91dbff, 0.9);
    waterRipple.fillRect(troughX + 14, troughY + 14, 16, 2);
    waterRipple.fillRect(troughX + 40, troughY + 16, 20, 2);
    waterRipple.fillRect(troughX + 70, troughY + 15, 14, 2);
    this.addWorld(waterRipple);
    this.tweens.add({
      targets: waterRipple,
      x: "+=4",
      alpha: 0.45,
      duration: 1100,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
    this.addWorld(
      this.add
        .text(240, WORLD_Y + 228, TXT.buildingTrough, PixelTheme.textStyle("xs", PixelTheme.colors.textGray))
        .setOrigin(0.5, 0),
    );

    // NFT Yard label centered in the wider yard
    const zoneLabel = this.add
      .text(WORLD_W / 2 + 160, WORLD_Y + 14, TXT.zoneNFT, PixelTheme.textStyle("sm", PixelTheme.colors.tierDiamond))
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
    for (let row = 0; row < 38; row++) {
      const y = WORLD_Y + row * 16;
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
      { x: 420, y: 90 },
      { x: 700, y: 60 },
      { x: 950, y: 200 },
      { x: 1100, y: 90 },
      { x: 480, y: 350 },
      { x: 800, y: 420 },
      { x: 640, y: 500 },
      { x: 1000, y: 480 },
      { x: 1180, y: 380 },
    ];
    treePositions.forEach((pos) => {
      const g = this.add.graphics();
      g.fillStyle(0x5d4037, 1);
      g.fillRect(pos.x, WORLD_Y + pos.y + 24, 8, 16);
      g.fillStyle(0x3e2723, 1);
      g.fillRect(pos.x, WORLD_Y + pos.y + 24, 1, 16);
      g.fillStyle(0x2d7a1b, 1);
      g.fillRect(pos.x - 12, WORLD_Y + pos.y + 8, 32, 20);
      g.fillStyle(0x3d9a2b, 1);
      g.fillRect(pos.x - 8, WORLD_Y + pos.y, 24, 16);
      g.fillStyle(0x4db83b, 1);
      g.fillRect(pos.x - 4, WORLD_Y + pos.y - 6, 16, 12);
      g.fillStyle(0x66cc55, 1);
      g.fillRect(pos.x + 4, WORLD_Y + pos.y - 4, 2, 2);
      g.fillRect(pos.x - 2, WORLD_Y + pos.y + 4, 2, 2);
      g.fillRect(pos.x + 12, WORLD_Y + pos.y + 12, 2, 2);
      this.addWorld(g);
    });

    const rockPos = [
      { x: 530, y: 150 },
      { x: 700, y: 300 },
      { x: 900, y: 480 },
      { x: 1150, y: 200 },
    ];
    rockPos.forEach((pos) => {
      const g = this.add.graphics();
      g.fillStyle(0x9e9e9e, 1);
      g.fillRect(pos.x, WORLD_Y + pos.y, 12, 8);
      g.fillStyle(0xbdbdbd, 1);
      g.fillRect(pos.x + 1, WORLD_Y + pos.y, 10, 3);
      g.fillStyle(0x757575, 1);
      g.fillRect(pos.x, WORLD_Y + pos.y + 6, 12, 2);
      g.fillStyle(0xeeeeee, 1);
      g.fillRect(pos.x + 2, WORLD_Y + pos.y + 1, 2, 1);
      this.addWorld(g);
    });
  }

  // ─────────────────────────────────────────────────────────
  // PLOTS
  // ─────────────────────────────────────────────────────────
  private createPlots(): void {
    const startX = 30;
    const startY = WORLD_Y + 290;
    const plotSize = 32;
    const gap = 4;

    this.addWorld(
      this.add
        .text(startX, startY - 16, TXT.buildingPlots, PixelTheme.textStyle("xs", PixelTheme.colors.textGray))
        .setOrigin(0, 0),
    );

    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const px = startX + col * (plotSize + gap);
        const py = startY + row * (plotSize + gap);
        const cx = px + plotSize / 2;
        const cy = py + plotSize / 2;

        const base = this.add.graphics();
        this.drawPlotBase(base, px, py, plotSize, false);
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
        zone.on("pointerover", () => this.drawPlotBase(base, px, py, plotSize, true));
        zone.on("pointerout", () => this.drawPlotBase(base, px, py, plotSize, false));
      }
    }
  }

  private drawPlotBase(
    base: Phaser.GameObjects.Graphics,
    px: number,
    py: number,
    size: number,
    hover: boolean,
  ): void {
    base.clear();
    base.fillStyle(0x6b4513, 1);
    base.fillRect(px, py, size, size);
    base.fillStyle(0x4f3210, 1);
    base.fillRect(px + 2, py + 2, size - 4, size - 4);
    base.lineStyle(1, 0x3d2710, 0.8);
    base.lineBetween(px + 4, py + 8, px + size - 4, py + 8);
    base.lineBetween(px + 4, py + 16, px + size - 4, py + 16);
    base.lineBetween(px + 4, py + 24, px + size - 4, py + 24);
    base.lineStyle(1, 0x8b5a18, 0.6);
    base.lineBetween(px + 1, py + 1, px + size - 1, py + 1);
    base.lineBetween(px + 1, py + 1, px + 1, py + size - 1);
    if (hover) {
      base.lineStyle(2, PixelTheme.colors.borderBright, 0.7);
      base.strokeRect(px, py, size, size);
    }
  }

  private interactPlot(plot: Plot): void {
    if (!this.player) return;
    const dist = Math.hypot(plot.cx - this.player.x, plot.cy - this.player.y);
    if (dist > PLOT_RANGE * 1.5) {
      pushToast({ type: "info", message: TXT.toastPlantHint });
      return;
    }
    if (plot.state === 0) this.plantPlot(plot);
    else if (plot.state === 4) this.harvestPlot(plot);
    else pushToast({ type: "info", message: TXT.toastGrowing(plot.state) });
  }

  private plantPlot(plot: Plot): void {
    if (this.inventory.berryRed <= 0) {
      pushToast({ type: "warning", message: TXT.toastNoSeed });
      return;
    }
    this.inventory.berryRed -= 1;
    plot.state = 1;
    plot.plantedAt = this.time.now;
    plot.cropSprite = this.add
      .sprite(plot.cx, plot.cy + 4, "crops", 0)
      .setScale(2)
      .setOrigin(0.5, 0.85)
      .setDepth(10 + plot.cy);
    this.addWorld(plot.cropSprite);
    this.spawnFloatText(plot.cx, plot.cy - 12, TXT.floatPlanted, PixelTheme.colors.textGreen);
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
    this.hudFTK += 3;
    this.hudFTKText?.setText(`${this.hudFTK} ${TXT.ftk}`);
    this.spawnFloatText(plot.cx, plot.cy - 12, TXT.floatBerry(PLOT_HARVEST_GAIN), PixelTheme.colors.textGreen);
    this.spawnSparkle(plot.cx, plot.cy);
    pushToast({ type: "success", message: TXT.toastHarvestOk(PLOT_HARVEST_GAIN) });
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
              if (newStage === 4) this.spawnSparkle(p.cx, p.cy - 6);
            }
          }
        });
      },
    });
  }

  // ─────────────────────────────────────────────────────────
  // PORTAL
  // ─────────────────────────────────────────────────────────
  private createPortal(): void {
    const px = 1200;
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
      .text(px, py + 36, TXT.portalLabel, PixelTheme.textStyle("xs", PixelTheme.colors.tierDiamond))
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
    const yardY = WORLD_Y + 40;
    const mock = [
      { id: "c1", name: "Cuc",  tier: "gold"    as Tier, x: 460,  y: yardY + 80,  health: 87, thirst: 70, weight: 1.8, steps: 1234 },
      { id: "c2", name: "Men",  tier: "diamond" as Tier, x: 700,  y: yardY + 140, health: 95, thirst: 88, weight: 2.1, steps: 2587 },
      { id: "c3", name: "Bi",   tier: "silver"  as Tier, x: 580,  y: yardY + 320, health: 62, thirst: 50, weight: 1.5, steps: 879 },
      { id: "c4", name: "Su",   tier: "bronze"  as Tier, x: 880,  y: yardY + 220, health: 78, thirst: 65, weight: 1.6, steps: 1102 },
      { id: "c5", name: "Bo",   tier: "gold"    as Tier, x: 1050, y: yardY + 380, health: 91, thirst: 80, weight: 2.0, steps: 1845 },
      { id: "c6", name: "Mun",  tier: "bronze"  as Tier, x: 1180, y: yardY + 100, health: 70, thirst: 60, weight: 1.4, steps: 660  },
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

      const hpBg = this.add.graphics();
      hpBg.fillStyle(0x000000, 0.7);
      hpBg.fillRect(-12, -44, 24, 4);
      hpBg.lineStyle(1, 0x000000, 1);
      hpBg.strokeRect(-12, -44, 24, 4);
      const hpFill = this.add.graphics();
      this.drawHealth(hpFill, c.health);
      container.add([hpBg, hpFill]);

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
        weight: c.weight,
        steps: c.steps,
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
      sprite.on("pointerdown", () => this.openChickenPopup(data));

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
    const color = thirst >= 50 ? 0x4a9eff : thirst >= STAT_LOW_THRESHOLD ? 0xff8c00 : 0xff4444;
    g.fillStyle(color, 1);
    g.fillRect(-11, -37, Math.max(1, Math.floor((22 * thirst) / 100)), 2);
  }

  private feedChicken(c: ChickenData): void {
    if (this.time.now < c.feedCooldownUntil) {
      pushToast({ type: "info", message: TXT.toastFull(c.name) });
      return;
    }
    if (this.inventory.berryRed <= 0 && this.inventory.berryBlue <= 0) {
      pushToast({ type: "warning", message: TXT.toastNoBerry });
      return;
    }
    if (this.inventory.berryRed > 0) this.inventory.berryRed -= 1;
    else this.inventory.berryBlue -= 1;

    const oldHp = c.health;
    c.health = Math.min(100, c.health + FEED_HP_GAIN);
    c.feedCooldownUntil = this.time.now + FEED_COOLDOWN_MS;
    this.drawHealth(c.hpFill, c.health);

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
    this.spawnFloatText(c.container.x + 20, c.container.y - 30, TXT.floatHP(FEED_HP_GAIN), PixelTheme.colors.textGreen);
    pushToast({ type: "success", message: TXT.toastFedOk(c.name, oldHp, c.health) });

    this.refreshChickenPopupIfOpen(c);
  }

  private waterChicken(c: ChickenData): void {
    if (this.time.now < c.waterCooldownUntil) {
      pushToast({ type: "info", message: TXT.toastNotThirsty(c.name) });
      return;
    }
    if (this.inventory.water <= 0) {
      pushToast({ type: "warning", message: TXT.toastNoWater });
      return;
    }
    this.inventory.water -= 1;

    const oldT = c.thirst;
    c.thirst = Math.min(100, c.thirst + WATER_THIRST_GAIN);
    c.waterCooldownUntil = this.time.now + WATER_COOLDOWN_MS;
    this.drawThirst(c.thirstFill, c.thirst);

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
    this.spawnFloatText(c.container.x - 20, c.container.y - 24, TXT.floatH2O(WATER_THIRST_GAIN), 0x4a9eff);
    pushToast({ type: "success", message: TXT.toastWaterOk(c.name, oldT, c.thirst) });

    this.refreshChickenPopupIfOpen(c);
  }

  private grabFromFeeder(): void {
    if (this.time.now < this.feederNextRefill) {
      const wait = Math.ceil((this.feederNextRefill - this.time.now) / 1000);
      pushToast({ type: "info", message: TXT.toastFeederWait(wait) });
      return;
    }
    this.feederNextRefill = this.time.now + FEEDER_REFILL_COOLDOWN_MS;
    this.inventory.berryRed += FEEDER_GIVE_AMOUNT;
    this.spawnFloatText(256, WORLD_Y + 100, TXT.floatBerry(FEEDER_GIVE_AMOUNT), PixelTheme.colors.textGreen);
    this.spawnSparkle(256, WORLD_Y + 110);
    pushToast({ type: "success", message: TXT.toastFeederOk(FEEDER_GIVE_AMOUNT) });
  }

  private grabFromTrough(): void {
    if (this.time.now < this.troughNextRefill) {
      const wait = Math.ceil((this.troughNextRefill - this.time.now) / 1000);
      pushToast({ type: "info", message: TXT.toastTroughWait(wait) });
      return;
    }
    this.troughNextRefill = this.time.now + TROUGH_REFILL_COOLDOWN_MS;
    this.inventory.water += TROUGH_GIVE_AMOUNT;
    this.spawnFloatText(240, WORLD_Y + 215, TXT.floatH2O(TROUGH_GIVE_AMOUNT), 0x4a9eff);
    this.spawnSparkle(240, WORLD_Y + 220);
    pushToast({ type: "success", message: TXT.toastTroughOk(TROUGH_GIVE_AMOUNT) });
  }

  // ─────────────────────────────────────────────────────────
  // PICKUPS
  // ─────────────────────────────────────────────────────────
  private spawnPickups(): void {
    const positions: Array<{ x: number; y: number; frame: number; value: number; key: InventoryKey }> = [
      { x: 480, y: 200, frame: 0, value: 5, key: "berryRed" },
      { x: 750, y: 280, frame: 1, value: 8, key: "berryBlue" },
      { x: 1100, y: 400, frame: 0, value: 5, key: "berryRed" },
      { x: 640, y: 500, frame: 3, value: 10, key: "coin" },
      { x: 530, y: 460, frame: 1, value: 8, key: "berryBlue" },
      { x: 870, y: 180, frame: 3, value: 10, key: "coin" },
      { x: 460, y: 380, frame: 2, value: 12, key: "egg" },
      { x: 1000, y: 280, frame: 2, value: 12, key: "egg" },
      { x: 1200, y: 470, frame: 0, value: 5, key: "berryRed" },
      { x: 720, y: 380, frame: 2, value: 12, key: "egg" },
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
    this.spawnFloatText(x, y, `+${value} ${TXT.ftk}`, PixelTheme.colors.ftkGold);
    this.hudFTK += value;
    if (this.hudFTKText) this.hudFTKText.setText(`${this.hudFTK} ${TXT.ftk}`);
    this.inventory[key] += 1;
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
      .sprite(640, 400, "player")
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
    this.escKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    this.escKey.on("down", () => {
      if (this.chickenPopup) this.closeChickenPopup();
    });
  }

  // ─────────────────────────────────────────────────────────
  // INTERACTABLES + ACTION PROMPT
  // ─────────────────────────────────────────────────────────
  private registerInteractables(): void {
    this.chickens.forEach((c) => {
      this.interactables.push({
        kind: "feed",
        x: () => c.container.x,
        y: () => c.container.y - 8,
        range: FEED_RANGE,
        label: () => TXT.actFeedNamed(c.name),
        available: () => true,
        perform: () => this.feedChicken(c),
        secondaryLabel: () => TXT.actWater,
        performSecondary: () => this.waterChicken(c),
      });
    });

    this.plots.forEach((p) => {
      this.interactables.push({
        kind: "plant",
        x: () => p.cx,
        y: () => p.cy - 8,
        range: PLOT_RANGE,
        label: () =>
          p.state === 0 ? TXT.actPlant : p.state === 4 ? TXT.actHarvest : TXT.actGrowing(p.state),
        available: () => p.state === 0 || p.state === 4,
        perform: () => {
          if (p.state === 0) this.plantPlot(p);
          else if (p.state === 4) this.harvestPlot(p);
        },
      });
    });

    this.interactables.push({
      kind: "feeder",
      x: () => 256,
      y: () => WORLD_Y + 100,
      range: FEEDER_RANGE,
      label: () =>
        this.time.now < this.feederNextRefill
          ? TXT.actFeederWait(Math.ceil((this.feederNextRefill - this.time.now) / 1000))
          : TXT.actFeederGive(FEEDER_GIVE_AMOUNT),
      available: () => true,
      perform: () => this.grabFromFeeder(),
    });

    this.interactables.push({
      kind: "trough",
      x: () => 240,
      y: () => WORLD_Y + 212,
      range: TROUGH_RANGE,
      label: () =>
        this.time.now < this.troughNextRefill
          ? TXT.actTroughWait(Math.ceil((this.troughNextRefill - this.time.now) / 1000))
          : TXT.actTroughGive(TROUGH_GIVE_AMOUNT),
      available: () => true,
      perform: () => this.grabFromTrough(),
    });

    this.interactables.push({
      kind: "portal",
      x: () => this.portalSprite.x,
      y: () => this.portalSprite.y - 16,
      range: PORTAL_RANGE,
      label: () => TXT.actPortal,
      available: () => true,
      perform: () => {
        pushToast({ type: "info", message: TXT.toastPortal });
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
    this.promptBg.fillStyle(PixelTheme.colors.bgDeep, 0.92);
    this.promptBg.fillTriangle(-3, h / 2, 3, h / 2, 0, h / 2 + 4);

    const offsetY = secondary ? -36 : -28;
    this.promptContainer.setPosition(nearest.x(), nearest.y() + offsetY).setVisible(true);
  }

  private tryInteract(): void {
    if (this.currentInteract && this.currentInteract.available()) this.currentInteract.perform();
  }

  private tryInteractSecondary(): void {
    if (this.currentInteract?.performSecondary) this.currentInteract.performSecondary();
  }

  // ─────────────────────────────────────────────────────────
  // SPEECH BUBBLES
  // ─────────────────────────────────────────────────────────
  private startSpeechBubbleLoop(): void {
    this.time.addEvent({
      delay: 5000,
      loop: true,
      callback: () => {
        if (this.chickens.size === 0) return;
        const arr = Array.from(this.chickens.values());
        const c = arr[Math.floor(Math.random() * arr.length)];
        if (!c) return;
        const phrase = TXT.speech[Math.floor(Math.random() * TXT.speech.length)] ?? "Cục!";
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
      .rectangle(0, WORLD_Y, WORLD_W, WORLD_H, 0xff7700, 0)
      .setOrigin(0, 0)
      .setDepth(750);
    this.nightOverlay = this.add
      .rectangle(0, WORLD_Y, WORLD_W, WORLD_H, 0x111133, 0)
      .setOrigin(0, 0)
      .setDepth(751);
    this.addWorld(this.dayOverlay);
    this.addWorld(this.nightOverlay);
  }

  private startDayNightCycle(): void {
    const advance = () => {
      this.dayPhase = (this.dayPhase + 1) % 4;
      const phaseLabel = TXT.day[this.dayPhase] ?? TXT.day[0];
      let dayAlpha = 0;
      let nightAlpha = 0;
      let dayColor = 0xff7700;
      switch (this.dayPhase) {
        case 0: dayAlpha = 0; nightAlpha = 0; break;
        case 1: dayColor = 0xff6611; dayAlpha = 0.32; nightAlpha = 0; break;
        case 2: dayAlpha = 0; nightAlpha = 0.55; break;
        case 3: dayColor = 0xffaa33; dayAlpha = 0.28; nightAlpha = 0.1; break;
      }
      this.dayOverlay.fillColor = dayColor;
      this.tweens.add({ targets: this.dayOverlay, fillAlpha: dayAlpha, duration: 3000 });
      this.tweens.add({ targets: this.nightOverlay, fillAlpha: nightAlpha, duration: 3000 });
      if (this.hudClockText) this.hudClockText.setText(`☀ ${phaseLabel}`);
    };

    if (this.hudClockText) this.hudClockText.setText(`☀ ${TXT.day[0]}`);
    this.time.addEvent({ delay: DAY_PHASE_MS, loop: true, callback: advance });
  }

  // ─────────────────────────────────────────────────────────
  // WEATHER
  // ─────────────────────────────────────────────────────────
  private createRain(): void {
    const emitter = this.add.particles(0, 0, "rain-drop", {
      x: { min: -100, max: WORLD_W + 100 },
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
    if (this.weatherText) this.weatherText.setText(TXT.weatherRain);
    pushToast({ type: "info", message: TXT.toastRainStart });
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
    if (this.weatherText) this.weatherText.setText(TXT.weatherClear);
    pushToast({ type: "info", message: TXT.toastRainEnd });
  }

  // ─────────────────────────────────────────────────────────
  // MINIMAP (top-right of game world, on UI camera)
  // ─────────────────────────────────────────────────────────
  private createMinimap(): void {
    const mx = WORLD_W - 156;
    const my = HUD_H + 8;
    const mw = 140;
    const mh = 76;

    const bg = this.add.graphics();
    bg.fillStyle(PixelTheme.colors.bgDeep, 0.9);
    bg.fillRect(mx - 3, my - 3, mw + 6, mh + 6);
    bg.lineStyle(2, PixelTheme.colors.borderBright, 1);
    bg.strokeRect(mx - 3, my - 3, mw + 6, mh + 6);

    // Dirt zone left ~25%
    const dirtW = Math.floor(mw * 0.25);
    bg.fillStyle(0x6b4513, 1);
    bg.fillRect(mx, my, dirtW, mh);
    bg.fillStyle(0x3d7a28, 1);
    bg.fillRect(mx + dirtW, my, mw - dirtW, mh);
    bg.lineStyle(1, 0x8b5e3c, 1);
    bg.lineBetween(mx + dirtW, my, mx + dirtW, my + mh);
    bg.fillStyle(0xc8b89a, 1);
    bg.fillRect(mx + dirtW, my + Math.floor(mh * 0.5), mw - dirtW, 2);
    bg.fillStyle(0x808080, 1);
    bg.fillRect(mx + dirtW + Math.floor((mw - dirtW) * 0.5), my, 2, mh);

    bg.fillStyle(0xcd7f32, 1);
    bg.fillRect(mx + 4, my + 4, 10, 12);
    bg.fillStyle(0x6b8a61, 1);
    bg.fillRect(mx + 18, my + 10, 4, 6);
    bg.fillStyle(0x1a4a7a, 1);
    bg.fillRect(mx + 16, my + 26, 8, 3);

    bg.setDepth(105);
    this.minimapBg = bg;
    this.addUI(bg);

    const dots = this.add.graphics().setDepth(106);
    this.minimapDots = dots;
    this.addUI(dots);

    this.addUI(
      this.add
        .text(mx + mw / 2, my - 14, `[ BẢN ĐỒ ]`, PixelTheme.textStyle("xs", PixelTheme.colors.textYellow))
        .setOrigin(0.5)
        .setDepth(106),
    );
  }

  private updateMinimap(): void {
    if (!this.minimapDots || !this.player) return;
    const mx = WORLD_W - 156;
    const my = HUD_H + 8;
    const mw = 140;
    const mh = 76;
    const toMM = (wx: number, wy: number): { x: number; y: number } => ({
      x: mx + (wx / WORLD_W) * mw,
      y: my + ((wy - WORLD_Y) / WORLD_H) * mh,
    });

    const g = this.minimapDots;
    g.clear();

    this.plots.forEach((p) => {
      const m = toMM(p.cx, p.cy);
      const c = p.state === 4 ? 0xff66aa : p.state === 0 ? 0x4f3210 : 0x66cc55;
      g.fillStyle(c, 1);
      g.fillRect(Math.floor(m.x) - 1, Math.floor(m.y) - 1, 2, 2);
    });
    this.chickens.forEach((c) => {
      const m = toMM(c.container.x, c.container.y);
      g.fillStyle(PixelTheme.tierColor(c.tier), 1);
      g.fillRect(Math.floor(m.x) - 1, Math.floor(m.y) - 1, 3, 3);
    });
    if (this.portalSprite) {
      const m = toMM(this.portalSprite.x, this.portalSprite.y);
      g.fillStyle(0x9c27b0, 1);
      g.fillRect(Math.floor(m.x) - 2, Math.floor(m.y) - 2, 4, 4);
    }
    const m = toMM(this.player.x, this.player.y);
    const blink = Math.floor(this.time.now / 250) % 2 === 0;
    g.fillStyle(blink ? 0xffffff : 0xffeb3b, 1);
    g.fillRect(Math.floor(m.x) - 2, Math.floor(m.y) - 2, 4, 4);
  }

  // ─────────────────────────────────────────────────────────
  // HUD (top bar)
  // ─────────────────────────────────────────────────────────
  private createHUD(): void {
    const hudBg = this.add.graphics();
    hudBg.fillStyle(PixelTheme.colors.bgDeep, 0.95);
    hudBg.fillRect(0, 0, 1280, HUD_H);
    hudBg.lineStyle(1, PixelTheme.colors.borderMid, 0.8);
    hudBg.strokeRect(0, HUD_H - 2, 1280, 2);
    hudBg.setScrollFactor(0).setDepth(100);
    this.addUI(hudBg);

    // FTK icon + balance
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
        .text(30, 13, `0 ${TXT.ftk}`, PixelTheme.textStyle("sm", PixelTheme.colors.ftkGold))
        .setScrollFactor(0)
        .setDepth(101),
    );

    // Farm name center
    this.addUI(
      this.add
        .text(380, 13, TXT.farmName, PixelTheme.textStyle("sm", PixelTheme.colors.textYellow))
        .setOrigin(0.5, 0)
        .setScrollFactor(0)
        .setDepth(101),
    );

    // Day phase
    this.hudClockText = this.addUI(
      this.add
        .text(560, 13, `☀ ${TXT.day[0]}`, PixelTheme.textStyle("xs", PixelTheme.colors.textYellow))
        .setScrollFactor(0)
        .setDepth(101),
    );

    // Weather
    this.weatherText = this.addUI(
      this.add
        .text(700, 13, TXT.weatherClear, PixelTheme.textStyle("xs", PixelTheme.colors.textGray))
        .setScrollFactor(0)
        .setDepth(101),
    );

    // Level / Streak
    this.addUI(
      this.add
        .text(840, 13, `${TXT.level} 1`, PixelTheme.textStyle("xs", PixelTheme.colors.textGray))
        .setScrollFactor(0)
        .setDepth(101),
    );
    this.addUI(
      this.add
        .text(900, 13, `${TXT.streak}: 0`, PixelTheme.textStyle("xs", PixelTheme.colors.textOrange))
        .setScrollFactor(0)
        .setDepth(101),
    );

    // Right-side icon buttons: BAG / NOTIF / FARM
    this.createHUDIconButton(1100, 4, "bag", TXT.bag, () => EventBus.emit("open-inventory"));
    this.createHUDIconButton(1160, 4, "notif", TXT.notif, () => EventBus.emit("open-notif"));
    this.createHUDIconButton(1220, 4, "farm", TXT.farm, () => EventBus.emit("open-farm-switcher"));
  }

  private createHUDIconButton(
    x: number,
    y: number,
    iconKind: "bag" | "notif" | "farm",
    label: string,
    onClick: () => void,
  ): void {
    const w = 52;
    const h = 32;

    const bg = this.add.graphics();
    const drawBg = (hovered: boolean) => {
      bg.clear();
      bg.fillStyle(hovered ? PixelTheme.colors.surfaceLight : PixelTheme.colors.bgPanel, 1);
      bg.fillRect(x, y, w, h);
      bg.lineStyle(1, hovered ? PixelTheme.colors.borderBright : PixelTheme.colors.borderMid, 1);
      bg.strokeRect(x, y, w, h);
    };
    drawBg(false);
    bg.setScrollFactor(0).setDepth(101);
    this.addUI(bg);

    // Icon (mini graphics)
    const icon = this.add.graphics();
    const cx = x + 14;
    const cy = y + h / 2;
    if (iconKind === "bag") {
      // Backpack: rectangle body + handle
      icon.fillStyle(0xa0673c, 1);
      icon.fillRect(cx - 6, cy - 4, 12, 12);
      icon.fillStyle(0x6b4226, 1);
      icon.fillRect(cx - 6, cy + 6, 12, 2);
      icon.fillStyle(0xc99268, 1);
      icon.fillRect(cx - 5, cy - 4, 1, 12);
      icon.fillStyle(0x4a2e1c, 1);
      icon.fillRect(cx - 4, cy - 6, 8, 2); // strap
      icon.fillStyle(0xffd700, 1);
      icon.fillRect(cx - 1, cy + 1, 2, 2); // buckle
    } else if (iconKind === "notif") {
      // Bell shape
      icon.fillStyle(0xffd700, 1);
      icon.fillRect(cx - 4, cy - 4, 8, 8);
      icon.fillRect(cx - 5, cy + 4, 10, 2);
      icon.fillStyle(0xb8860b, 1);
      icon.fillRect(cx + 3, cy - 3, 1, 6);
      icon.fillRect(cx - 4, cy + 4, 8, 1);
      icon.fillStyle(0xffd700, 1);
      icon.fillRect(cx - 1, cy + 6, 2, 2); // dinger
      icon.fillStyle(0xff4444, 1);
      icon.fillRect(cx + 4, cy - 6, 3, 3); // notif dot
    } else {
      // House: roof triangle + body square
      icon.fillStyle(0xcd7f32, 1);
      icon.fillTriangle(cx - 6, cy + 1, cx + 6, cy + 1, cx, cy - 5);
      icon.fillStyle(0xa3540e, 1);
      icon.fillRect(cx - 5, cy + 1, 10, 7);
      icon.fillStyle(0x3d1f00, 1);
      icon.fillRect(cx - 1, cy + 4, 2, 4); // door
      icon.fillStyle(0x87ceeb, 0.9);
      icon.fillRect(cx + 2, cy + 3, 2, 2); // window
    }
    icon.setScrollFactor(0).setDepth(102);
    this.addUI(icon);

    // Label
    const text = this.add
      .text(x + 36, y + h / 2, label, PixelTheme.textStyle("xs", PixelTheme.colors.textWhite))
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(102);
    this.addUI(text);

    // Click zone
    const zone = this.add
      .zone(x, y, w, h)
      .setOrigin(0, 0)
      .setInteractive({ cursor: "pointer" })
      .setScrollFactor(0)
      .setDepth(103);
    this.addUI(zone);
    zone.on("pointerover", () => {
      drawBg(true);
      text.setColor("#ffd700");
    });
    zone.on("pointerout", () => {
      drawBg(false);
      text.setColor("#ffffff");
    });
    zone.on("pointerdown", onClick);
  }

  // ─────────────────────────────────────────────────────────
  // BOTTOM PANEL: missions row + nav row
  // ─────────────────────────────────────────────────────────
  private createBottomPanel(): void {
    // === Mission row (640..680) ===
    const mBg = this.add.graphics();
    mBg.fillStyle(PixelTheme.colors.bgPanel, 1);
    mBg.fillRect(0, BOTTOM_Y, 1280, 40);
    mBg.lineStyle(1, PixelTheme.colors.borderMid, 0.8);
    mBg.strokeRect(0, BOTTOM_Y, 1280, 1);
    mBg.setScrollFactor(0).setDepth(100);
    this.addUI(mBg);

    // Yellow accent bar left
    const acc = this.add.graphics();
    acc.fillStyle(PixelTheme.colors.borderBright, 1);
    acc.fillRect(0, BOTTOM_Y, 4, 40);
    acc.setScrollFactor(0).setDepth(101);
    this.addUI(acc);

    // Title
    this.addUI(
      this.add
        .text(14, BOTTOM_Y + 14, `[ ${TXT.missionsTitle} ]`, PixelTheme.textStyle("xs", PixelTheme.colors.textYellow))
        .setScrollFactor(0)
        .setDepth(101),
    );

    // Mission items spread across the row
    const startX = 170;
    const widthEach = (1280 - startX - 30) / TXT.missions.length;
    TXT.missions.forEach((m, i) => {
      const color = m.done ? PixelTheme.colors.textGreen : PixelTheme.colors.textWhite;
      this.addUI(
        this.add
          .text(startX + i * widthEach, BOTTOM_Y + 14, m.text, PixelTheme.textStyle("xs", color))
          .setScrollFactor(0)
          .setDepth(101),
      );
    });

    // === Nav row (680..720) ===
    const navBg = this.add.graphics();
    navBg.fillStyle(PixelTheme.colors.bgDeep, 1);
    navBg.fillRect(0, NAV_Y, 1280, 40);
    navBg.lineStyle(1, PixelTheme.colors.borderMid, 0.6);
    navBg.strokeRect(0, NAV_Y, 1280, 1);
    navBg.setScrollFactor(0).setDepth(100);
    this.addUI(navBg);

    const items: NavItem[] = TXT.navItems.map((it) => ({
      label: it.label,
      scene: it.scene,
      active: it.scene === "MainScene",
    }));
    const btnW = 1280 / items.length;

    items.forEach((item, i) => {
      const btnX = i * btnW;
      const btnG = this.add.graphics();
      btnG.fillStyle(item.active ? PixelTheme.colors.surfaceMid : PixelTheme.colors.bgDeep, 1);
      btnG.fillRect(btnX, NAV_Y, btnW, 40);
      if (item.active) {
        btnG.fillStyle(PixelTheme.colors.borderBright, 1);
        btnG.fillRect(btnX, NAV_Y, btnW, 2);
      }
      btnG.setScrollFactor(0).setDepth(100);
      this.addUI(btnG);

      const label = this.add
        .text(
          btnX + btnW / 2,
          NAV_Y + 20,
          item.label,
          PixelTheme.textStyle(
            "sm",
            item.active ? PixelTheme.colors.textYellow : PixelTheme.colors.textGray,
          ),
        )
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(101);
      this.addUI(label);

      const zone = this.add
        .zone(btnX, NAV_Y, btnW, 40)
        .setOrigin(0, 0)
        .setInteractive({ cursor: "pointer" })
        .setScrollFactor(0)
        .setDepth(102);
      this.addUI(zone);
      zone.on("pointerover", () => {
        if (!item.active) {
          btnG.clear();
          btnG.fillStyle(PixelTheme.colors.surfaceLight, 1);
          btnG.fillRect(btnX, NAV_Y, btnW, 40);
          label.setColor("#ffd700");
        }
      });
      zone.on("pointerout", () => {
        if (!item.active) {
          btnG.clear();
          btnG.fillStyle(PixelTheme.colors.bgDeep, 1);
          btnG.fillRect(btnX, NAV_Y, btnW, 40);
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

  // ─────────────────────────────────────────────────────────
  // INPUT
  // ─────────────────────────────────────────────────────────
  private setupInput(): void {
    this.input.on(
      "pointerdown",
      (pointer: Phaser.Input.Pointer, currentlyOver: Phaser.GameObjects.GameObject[]) => {
        if (currentlyOver.length > 0) return;
        if (this.chickenPopup) return; // popup blocks click
        if (pointer.y < WORLD_Y || pointer.y > WORLD_Y + WORLD_H) return;
        const wp = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
        this.playerTarget = { x: wp.x, y: wp.y };
      },
    );
  }

  // ─────────────────────────────────────────────────────────
  // STAT DECAY
  // ─────────────────────────────────────────────────────────
  private startStatDecayLoop(): void {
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

          if (oldHp >= STAT_LOW_THRESHOLD && c.health < STAT_LOW_THRESHOLD) {
            pushToast({ type: "warning", message: TXT.toastHungry(c.name) });
            this.flashChickenName(c, "#ff8c00");
          }
          if (oldT >= STAT_LOW_THRESHOLD && c.thirst < STAT_LOW_THRESHOLD) {
            pushToast({ type: "warning", message: TXT.toastThirsty(c.name) });
            this.flashChickenName(c, "#4a9eff");
          }
          this.refreshChickenPopupIfOpen(c);
        });
      },
    });

    // Tick popup cooldown counters every second
    this.time.addEvent({
      delay: 1000,
      loop: true,
      callback: () => {
        if (!this.chickenPopup) return;
        const c = this.chickens.get(this.chickenPopup.chickenId);
        if (c) this.refreshChickenPopupIfOpen(c);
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
  // CHICKEN STATS POPUP (Phaser modal)
  // ─────────────────────────────────────────────────────────
  private openChickenPopup(c: ChickenData): void {
    if (this.chickenPopup) this.closeChickenPopup();

    const W = 400;
    const H = 320;
    const cx = 1280 / 2;
    const cy = 720 / 2;
    const px = cx - W / 2;
    const py = cy - H / 2;

    // Backdrop
    const backdrop = this.add
      .rectangle(0, 0, 1280, 720, 0x000000, 0.5)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(900)
      .setInteractive();
    backdrop.on("pointerdown", () => this.closeChickenPopup());

    // Panel bg
    const panelBg = this.add.graphics().setScrollFactor(0).setDepth(901);
    panelBg.fillStyle(PixelTheme.colors.bgPanel, 1);
    panelBg.fillRect(px, py, W, H);
    panelBg.lineStyle(2, PixelTheme.colors.borderBright, 1);
    panelBg.strokeRect(px, py, W, H);
    // Title bar
    panelBg.fillStyle(PixelTheme.colors.surfaceDark, 1);
    panelBg.fillRect(px, py, W, 28);
    panelBg.lineStyle(1, PixelTheme.colors.borderMid, 1);
    panelBg.strokeRect(px, py + 28, W, 1);

    const titleText = this.add
      .text(px + W / 2, py + 8, TXT.popupTitle, PixelTheme.textStyle("sm", PixelTheme.colors.textYellow))
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(902);

    // Close button (X)
    const closeBtn = this.add
      .text(px + W - 14, py + 8, "X", PixelTheme.textStyle("sm", PixelTheme.colors.textRed))
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(902)
      .setInteractive({ cursor: "pointer" });
    closeBtn.on("pointerdown", () => this.closeChickenPopup());
    closeBtn.on("pointerover", () => closeBtn.setColor("#ffd700"));
    closeBtn.on("pointerout", () => closeBtn.setColor("#" + PixelTheme.colors.textRed.toString(16).padStart(6, "0")));

    // Sprite preview (left side)
    const previewX = px + 60;
    const previewY = py + 100;
    const previewBg = this.add.graphics().setScrollFactor(0).setDepth(902);
    previewBg.fillStyle(PixelTheme.colors.surfaceDark, 1);
    previewBg.fillRect(previewX - 36, previewY - 36, 72, 72);
    previewBg.lineStyle(2, PixelTheme.tierColor(c.tier), 1);
    previewBg.strokeRect(previewX - 36, previewY - 36, 72, 72);
    const tierStartFrame = { bronze: 0, silver: 4, gold: 8, diamond: 12 }[c.tier];
    const previewSprite = this.add
      .sprite(previewX, previewY, "chickens", tierStartFrame)
      .setScale(3)
      .setScrollFactor(0)
      .setDepth(903);
    previewSprite.play(`chicken-${c.tier}-walk`);

    // Tier badge below preview
    const tierLabel = this.add
      .text(previewX, previewY + 50, `[${c.tier.toUpperCase()}]`, PixelTheme.textStyle("xs", PixelTheme.tierColor(c.tier)))
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(902);

    // Stats text (right of preview)
    const infoX = px + 130;
    const infoY = py + 50;
    const lineH = 18;

    const nameLabel = this.add
      .text(infoX, infoY, `${TXT.popupName}: ${c.name}`, PixelTheme.textStyle("sm", PixelTheme.colors.textYellow))
      .setScrollFactor(0)
      .setDepth(902);
    const tierStat = this.add
      .text(infoX, infoY + lineH, `${TXT.popupTier}: ${c.tier.toUpperCase()}`, PixelTheme.textStyle("xs", PixelTheme.colors.textWhite))
      .setScrollFactor(0)
      .setDepth(902);
    const weightStat = this.add
      .text(infoX, infoY + lineH * 2, `${TXT.popupWeight}: ${c.weight} kg`, PixelTheme.textStyle("xs", PixelTheme.colors.textWhite))
      .setScrollFactor(0)
      .setDepth(902);
    const stepsStat = this.add
      .text(infoX, infoY + lineH * 3, `${TXT.popupSteps}: ${c.steps}`, PixelTheme.textStyle("xs", PixelTheme.colors.textWhite))
      .setScrollFactor(0)
      .setDepth(902);

    // HP bar (full width)
    const barX = px + 24;
    const barY = py + 168;
    const barW = W - 48;
    const barH = 14;

    const hpLabel = this.add
      .text(barX, barY - 14, `${TXT.popupHP}`, PixelTheme.textStyle("xs", PixelTheme.colors.textGreen))
      .setScrollFactor(0)
      .setDepth(902);
    const hpText = this.add
      .text(barX + barW, barY - 14, `${c.health}/100`, PixelTheme.textStyle("xs", PixelTheme.colors.textWhite))
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(902);
    const hpBgRect = this.add.graphics().setScrollFactor(0).setDepth(902);
    hpBgRect.fillStyle(0x000000, 0.6);
    hpBgRect.fillRect(barX, barY, barW, barH);
    hpBgRect.lineStyle(1, PixelTheme.colors.borderDim, 1);
    hpBgRect.strokeRect(barX, barY, barW, barH);
    const hpFillBig = this.add.graphics().setScrollFactor(0).setDepth(903);
    this.drawPopupBar(hpFillBig, barX + 1, barY + 1, barW - 2, barH - 2, c.health, PixelTheme.healthColor(c.health));

    // Thirst bar
    const tBarY = barY + 38;
    const thirstLabel = this.add
      .text(barX, tBarY - 14, `${TXT.popupThirst}`, PixelTheme.textStyle("xs", 0x4a9eff))
      .setScrollFactor(0)
      .setDepth(902);
    const thirstText = this.add
      .text(barX + barW, tBarY - 14, `${c.thirst}/100`, PixelTheme.textStyle("xs", PixelTheme.colors.textWhite))
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(902);
    const thirstBgRect = this.add.graphics().setScrollFactor(0).setDepth(902);
    thirstBgRect.fillStyle(0x000000, 0.6);
    thirstBgRect.fillRect(barX, tBarY, barW, barH);
    thirstBgRect.lineStyle(1, PixelTheme.colors.borderDim, 1);
    thirstBgRect.strokeRect(barX, tBarY, barW, barH);
    const thirstFillBig = this.add.graphics().setScrollFactor(0).setDepth(903);
    this.drawPopupBar(thirstFillBig, barX + 1, tBarY + 1, barW - 2, barH - 2, c.thirst, 0x4a9eff);

    // Cooldown info text
    const cooldownText = this.add
      .text(barX, tBarY + 24, "", PixelTheme.textStyle("xs", PixelTheme.colors.textGray))
      .setScrollFactor(0)
      .setDepth(902);

    // Buttons
    const btnY = py + H - 40;
    const feedBtn = this.makePopupButton(
      px + 24,
      btnY,
      168,
      28,
      TXT.popupFeedBtn,
      PixelTheme.colors.textGreen,
      () => this.feedChicken(c),
    );
    const waterBtn = this.makePopupButton(
      px + 208,
      btnY,
      168,
      28,
      TXT.popupWaterBtn,
      0x4a9eff,
      () => this.waterChicken(c),
    );

    const allObjects: Phaser.GameObjects.GameObject[] = [
      backdrop,
      panelBg,
      titleText,
      closeBtn,
      previewBg,
      previewSprite,
      tierLabel,
      nameLabel,
      tierStat,
      weightStat,
      stepsStat,
      hpLabel,
      hpText,
      hpBgRect,
      hpFillBig,
      thirstLabel,
      thirstText,
      thirstBgRect,
      thirstFillBig,
      cooldownText,
      ...feedBtn,
      ...waterBtn,
    ];
    // Don't put inside a container — keep at scene root with explicit
    // setScrollFactor(0) + depth. Just mark UI camera-only.
    allObjects.forEach((o) => this.addUI(o));
    // The objects above are created AFTER create() finished, so the original
    // ignore list was already applied; re-apply explicitly for these.
    this.cameras.main.ignore(allObjects);

    this.chickenPopup = {
      objects: allObjects,
      hpFill: hpFillBig,
      thirstFill: thirstFillBig,
      hpText,
      thirstText,
      cooldownText,
      chickenId: c.id,
      barX: barX,
      barY: barY,
      tBarY: tBarY,
      barW: barW,
      barH: barH,
    };

    this.refreshChickenPopupIfOpen(c);
  }

  private drawPopupBar(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    w: number,
    h: number,
    value: number,
    color: number,
  ): void {
    g.clear();
    g.fillStyle(color, 1);
    g.fillRect(x, y, Math.max(1, Math.floor((w * value) / 100)), h);
  }

  private refreshChickenPopupIfOpen(c: ChickenData): void {
    if (!this.chickenPopup || this.chickenPopup.chickenId !== c.id) return;
    const p = this.chickenPopup;

    this.drawPopupBar(
      p.hpFill,
      p.barX + 1,
      p.barY + 1,
      p.barW - 2,
      p.barH - 2,
      c.health,
      PixelTheme.healthColor(c.health),
    );
    this.drawPopupBar(
      p.thirstFill,
      p.barX + 1,
      p.tBarY + 1,
      p.barW - 2,
      p.barH - 2,
      c.thirst,
      0x4a9eff,
    );
    p.hpText.setText(`${c.health}/100`);
    p.thirstText.setText(`${c.thirst}/100`);

    const feedRemain = Math.max(0, c.feedCooldownUntil - this.time.now);
    const waterRemain = Math.max(0, c.waterCooldownUntil - this.time.now);
    const feedStr = feedRemain > 0 ? `${Math.ceil(feedRemain / 1000)}s` : TXT.popupReady;
    const waterStr = waterRemain > 0 ? `${Math.ceil(waterRemain / 1000)}s` : TXT.popupReady;
    p.cooldownText.setText(`[E] CHO ĂN: ${feedStr}    [Q] CHO UỐNG: ${waterStr}`);
  }

  private closeChickenPopup(): void {
    if (!this.chickenPopup) return;
    this.chickenPopup.objects.forEach((o) => o.destroy());
    this.chickenPopup = null;
  }

  private makePopupButton(
    bx: number,
    by: number,
    bw: number,
    bh: number,
    label: string,
    accent: number,
    onClick: () => void,
  ): Phaser.GameObjects.GameObject[] {
    const btnBg = this.add.graphics().setScrollFactor(0).setDepth(903);
    const draw = (hovered: boolean) => {
      btnBg.clear();
      btnBg.fillStyle(hovered ? PixelTheme.colors.surfaceLight : PixelTheme.colors.surfaceDark, 1);
      btnBg.fillRect(bx, by, bw, bh);
      btnBg.lineStyle(2, accent, 1);
      btnBg.strokeRect(bx, by, bw, bh);
      btnBg.fillStyle(accent, 0.4);
      btnBg.fillRect(bx + 2, by + 2, bw - 4, 1);
    };
    draw(false);

    const btnLabel = this.add
      .text(bx + bw / 2, by + bh / 2, label, PixelTheme.textStyle("xs", PixelTheme.colors.textWhite))
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(904);

    const btnZone = this.add
      .zone(bx, by, bw, bh)
      .setOrigin(0, 0)
      .setInteractive({ cursor: "pointer" })
      .setScrollFactor(0)
      .setDepth(905);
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
