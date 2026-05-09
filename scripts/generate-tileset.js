/* eslint-disable no-console */
// Sinh asset pixel art có texture và animation cho game.
// Chạy:  node scripts/generate-tileset.js
//
// Output:
//   apps/game/public/assets/tileset.png            (256x16  — 16 tile 16x16, có variant)
//   apps/game/public/assets/chicken-spritesheet.png (64x64  — 4 tier x 4 frame walk)
//   apps/game/public/assets/cloud-sheet.png         (96x32  — 3 cloud sprite)
//   apps/game/public/assets/ui-sheet.png            (256x256 — UI icons + buttons)

const fs = require("fs");
const path = require("path");
const { PNG } = require("pngjs");

const OUT_DIR = path.resolve(__dirname, "..", "apps", "game", "public", "assets");
fs.mkdirSync(OUT_DIR, { recursive: true });

// ────────────────────────── helpers ──────────────────────────
function hexToRgb(hex) {
  const v = parseInt(hex.replace("#", ""), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function clamp(n) {
  return Math.max(0, Math.min(255, n | 0));
}
function shift([r, g, b], delta) {
  return [clamp(r + delta), clamp(g + delta), clamp(b + delta)];
}
function setPx(png, x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= png.width || y >= png.height) return;
  const i = (y * png.width + x) * 4;
  png.data[i] = r;
  png.data[i + 1] = g;
  png.data[i + 2] = b;
  png.data[i + 3] = a;
}
function fillRect(png, x, y, w, h, [r, g, b], a = 255) {
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) setPx(png, xx, yy, r, g, b, a);
  }
}
function strokeRect(png, x, y, w, h, [r, g, b], a = 255) {
  fillRect(png, x, y, w, 1, [r, g, b], a);
  fillRect(png, x, y + h - 1, w, 1, [r, g, b], a);
  fillRect(png, x, y, 1, h, [r, g, b], a);
  fillRect(png, x + w - 1, y, 1, h, [r, g, b], a);
}
function newPng(w, h) {
  const png = new PNG({ width: w, height: h });
  png.data.fill(0);
  return png;
}
function savePng(png, file) {
  return new Promise((resolve, reject) => {
    const out = fs.createWriteStream(path.join(OUT_DIR, file));
    png.pack().pipe(out);
    out.on("finish", () => {
      console.log("  written", file, png.width + "x" + png.height);
      resolve();
    });
    out.on("error", reject);
  });
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ────────────────────────── 1) TILESET có texture ──────────────────────────
// Layout 16 tile (256x16):
//  0: grass-A     1: grass-B (variant)   2: grass-flower-yellow  3: grass-flower-red
//  4: dirt-A      5: dirt-B (variant)    6: dirt-pebble          7: dirt-darker
//  8: water-A     9: water-B (wave)     10: path-stone-A        11: path-stone-B
// 12: path-sand-A 13: path-sand-B       14: grass-dark          15: grass-edge

function drawGrass(png, ox, oy, baseHex, opts = {}) {
  const rand = opts.rand;
  const base = hexToRgb(baseHex);
  const dark = shift(base, -25);
  const darker = shift(base, -45);
  const light = shift(base, 25);
  const lighter = shift(base, 45);

  fillRect(png, ox, oy, 16, 16, base);

  // Bottom 1px shadow
  fillRect(png, ox, oy + 15, 16, 1, dark);

  // 6-8 grass blade strokes (1px wide, 2-3px tall)
  const blades = 7;
  for (let i = 0; i < blades; i++) {
    const x = ox + Math.floor(rand() * 14) + 1;
    const y = oy + Math.floor(rand() * 12) + 2;
    setPx(png, x, y, dark[0], dark[1], dark[2]);
    setPx(png, x, y - 1, darker[0], darker[1], darker[2]);
  }
  // 3 light highlight specks
  for (let i = 0; i < 3; i++) {
    const x = ox + Math.floor(rand() * 14) + 1;
    const y = oy + Math.floor(rand() * 14) + 1;
    setPx(png, x, y, light[0], light[1], light[2]);
  }
  // 1 brightest pixel
  setPx(
    png,
    ox + Math.floor(rand() * 16),
    oy + Math.floor(rand() * 16),
    lighter[0],
    lighter[1],
    lighter[2],
  );

  // Optional flower
  if (opts.flower) {
    const fc = hexToRgb(opts.flower);
    const fx = ox + 6 + Math.floor(rand() * 4);
    const fy = oy + 6 + Math.floor(rand() * 4);
    setPx(png, fx, fy, fc[0], fc[1], fc[2]);
    setPx(png, fx + 1, fy, fc[0], fc[1], fc[2]);
    setPx(png, fx, fy + 1, fc[0], fc[1], fc[2]);
    setPx(png, fx + 1, fy + 1, fc[0], fc[1], fc[2]);
    // center yellow
    setPx(png, fx, fy, 255, 220, 0);
  }
}

function drawDirt(png, ox, oy, baseHex, opts = {}) {
  const rand = opts.rand;
  const base = hexToRgb(baseHex);
  const dark = shift(base, -25);
  const darker = shift(base, -50);
  const light = shift(base, 20);

  fillRect(png, ox, oy, 16, 16, base);

  // 4 darker soil clumps (2x1 or 1x2)
  for (let i = 0; i < 4; i++) {
    const x = ox + Math.floor(rand() * 14);
    const y = oy + Math.floor(rand() * 14);
    if (i % 2) fillRect(png, x, y, 2, 1, dark);
    else fillRect(png, x, y, 1, 2, dark);
  }
  // 2 darkest specks
  for (let i = 0; i < 2; i++) {
    setPx(
      png,
      ox + Math.floor(rand() * 16),
      oy + Math.floor(rand() * 16),
      darker[0],
      darker[1],
      darker[2],
    );
  }
  // 2 light grain
  for (let i = 0; i < 2; i++) {
    setPx(
      png,
      ox + Math.floor(rand() * 16),
      oy + Math.floor(rand() * 16),
      light[0],
      light[1],
      light[2],
    );
  }

  if (opts.pebble) {
    // pebble cluster 3x2 lighter gray
    const px = ox + 4 + Math.floor(rand() * 6);
    const py = oy + 5 + Math.floor(rand() * 6);
    fillRect(png, px, py, 3, 2, [140, 140, 140]);
    setPx(png, px, py, 180, 180, 180);
    setPx(png, px + 2, py + 1, 90, 90, 90);
  }
}

function drawWater(png, ox, oy, baseHex, opts = {}) {
  const rand = opts.rand;
  const base = hexToRgb(baseHex);
  const dark = shift(base, -25);
  const light = shift(base, 35);
  const lighter = shift(base, 60);

  fillRect(png, ox, oy, 16, 16, base);

  // 3 wave lines: bright top + dark bottom for sparkle
  const waveYs = opts.wave ? [2, 6, 10, 13] : [3, 9];
  waveYs.forEach((dy) => {
    const wx = Math.floor(rand() * 6);
    const ww = 4 + Math.floor(rand() * 5);
    fillRect(png, ox + wx, oy + dy, ww, 1, light);
    if (opts.wave) {
      setPx(png, ox + wx, oy + dy, lighter[0], lighter[1], lighter[2]);
      fillRect(png, ox + wx + 1, oy + dy + 1, Math.max(1, ww - 2), 1, dark);
    }
  });
}

function drawStonePath(png, ox, oy, opts = {}) {
  const rand = opts.rand;
  const base = [80, 80, 85];
  const stone = [120, 120, 125];
  const stoneLight = [150, 150, 155];
  const stoneDark = [55, 55, 60];
  const moss = [60, 100, 50];

  fillRect(png, ox, oy, 16, 16, base);

  // Cobblestone layout (4 stones)
  const stones = [
    { dx: 1, dy: 1, dw: 6, dh: 5 },
    { dx: 8, dy: 1, dw: 6, dh: 5 },
    { dx: 1, dy: 8, dw: 6, dh: 6 },
    { dx: 8, dy: 8, dw: 6, dh: 6 },
  ];
  stones.forEach((p, i) => {
    fillRect(png, ox + p.dx, oy + p.dy, p.dw, p.dh, stone);
    // Top + left highlight
    fillRect(png, ox + p.dx, oy + p.dy, p.dw - 1, 1, stoneLight);
    fillRect(png, ox + p.dx, oy + p.dy, 1, p.dh - 1, stoneLight);
    // Bottom + right shadow
    fillRect(png, ox + p.dx + 1, oy + p.dy + p.dh - 1, p.dw - 1, 1, stoneDark);
    fillRect(png, ox + p.dx + p.dw - 1, oy + p.dy + 1, 1, p.dh - 1, stoneDark);
    // Optional moss speck on stone B variant
    if (opts.moss && i === 1 + Math.floor(rand() * 3)) {
      setPx(png, ox + p.dx + 1, oy + p.dy + p.dh - 2, moss[0], moss[1], moss[2]);
    }
  });
}

function drawSandPath(png, ox, oy, opts = {}) {
  const rand = opts.rand;
  const base = [200, 184, 150];
  const dark = shift(base, -30);
  const light = shift(base, 25);

  fillRect(png, ox, oy, 16, 16, base);

  // Grain dots
  for (let i = 0; i < 12; i++) {
    setPx(
      png,
      ox + Math.floor(rand() * 16),
      oy + Math.floor(rand() * 16),
      dark[0],
      dark[1],
      dark[2],
    );
  }
  for (let i = 0; i < 6; i++) {
    setPx(
      png,
      ox + Math.floor(rand() * 16),
      oy + Math.floor(rand() * 16),
      light[0],
      light[1],
      light[2],
    );
  }
  if (opts.curve) {
    // Footprint-like dark curve
    const cy = oy + 8 + Math.floor(rand() * 4);
    fillRect(png, ox + 4, cy, 2, 1, dark);
    fillRect(png, ox + 9, cy + 2, 2, 1, dark);
  }
}

async function buildTileset() {
  const png = newPng(256, 16);
  const rand = mulberry32(0xa1b2c3d4);

  // Grass variants (4)
  drawGrass(png, 0, 0, "#3d7a28", { rand });
  drawGrass(png, 16, 0, "#3d7a28", { rand });
  drawGrass(png, 32, 0, "#3d7a28", { rand, flower: "#ffd93d" });
  drawGrass(png, 48, 0, "#3d7a28", { rand, flower: "#ff6b6b" });

  // Dirt variants (4)
  drawDirt(png, 64, 0, "#8b6914", { rand });
  drawDirt(png, 80, 0, "#8b6914", { rand });
  drawDirt(png, 96, 0, "#8b6914", { rand, pebble: true });
  drawDirt(png, 112, 0, "#6b4f10", { rand });

  // Water (2)
  drawWater(png, 128, 0, "#4a7c8a", { rand });
  drawWater(png, 144, 0, "#4a7c8a", { rand, wave: true });

  // Path-stone (2)
  drawStonePath(png, 160, 0, { rand });
  drawStonePath(png, 176, 0, { rand, moss: true });

  // Path-sand (2)
  drawSandPath(png, 192, 0, { rand });
  drawSandPath(png, 208, 0, { rand, curve: true });

  // Grass-dark + grass-edge
  drawGrass(png, 224, 0, "#2d5a1b", { rand });
  // Grass→dirt transition edge tile (top half grass, bottom half dirt with jagged seam)
  drawGrass(png, 240, 0, "#3d7a28", { rand });
  // Overlay dirt patch in bottom-right corner
  const dirtBase = hexToRgb("#8b6914");
  for (let yy = 10; yy < 16; yy++) {
    for (let xx = 8 + Math.floor(rand() * 2); xx < 16; xx++) {
      setPx(png, 240 + xx, yy, dirtBase[0], dirtBase[1], dirtBase[2]);
    }
  }

  await savePng(png, "tileset.png");
}

// ────────────────────────── 2) CHICKEN SPRITESHEET có walk anim ──────────────────────────
// 4 tier x 4 frame, mỗi frame 16x16 → sheet 64x64
// Hand-designed pixel pattern, frame nhìn rõ leg + bob khác biệt.
//
// Pattern (B=body, S=shadow body, R=comb đỏ, E=mắt, K=mỏ, L=chân, w=cánh)

function drawChickenFrame(png, ox, oy, bodyHex, beakHex, frame) {
  const body = hexToRgb(bodyHex);
  const bodyDark = shift(body, -35);
  const bodyLight = shift(body, 25);
  const beak = hexToRgb(beakHex);
  const beakDark = shift(beak, -40);
  const RED = [255, 60, 60];
  const RED_DARK = [180, 30, 30];
  const EYE = [13, 13, 26];
  const LEG = [255, 200, 0];
  const LEG_DARK = [180, 130, 0];

  // Bob (frame 1, 3 nhảy lên 1px)
  const bob = frame === 1 || frame === 3 ? -1 : 0;

  // Comb (3 đỉnh nhỏ)
  fillRect(png, ox + 4, oy + 1 + bob, 1, 2, RED_DARK);
  fillRect(png, ox + 5, oy + 0 + bob, 1, 3, RED);
  fillRect(png, ox + 6, oy + 1 + bob, 1, 2, RED_DARK);
  fillRect(png, ox + 7, oy + 0 + bob, 1, 3, RED);

  // Head 4x4
  fillRect(png, ox + 4, oy + 3 + bob, 5, 4, body);
  // Head highlight (top)
  fillRect(png, ox + 4, oy + 3 + bob, 5, 1, bodyLight);
  // Eye
  setPx(png, ox + 7, oy + 4 + bob, EYE[0], EYE[1], EYE[2]);
  setPx(png, ox + 6, oy + 4 + bob, 255, 255, 255);

  // Beak
  fillRect(png, ox + 9, oy + 5 + bob, 2, 1, beak);
  setPx(png, ox + 10, oy + 5 + bob, beakDark[0], beakDark[1], beakDark[2]);

  // Body chính 8x6
  fillRect(png, ox + 3, oy + 7 + bob, 9, 6, body);
  // Trim corners để tròn hơn
  setPx(png, ox + 3, oy + 7 + bob, 0, 0, 0, 0);
  setPx(png, ox + 11, oy + 7 + bob, 0, 0, 0, 0);
  setPx(png, ox + 3, oy + 12 + bob, 0, 0, 0, 0);
  setPx(png, ox + 11, oy + 12 + bob, 0, 0, 0, 0);

  // Body shading dưới
  fillRect(png, ox + 4, oy + 12 + bob, 7, 1, bodyDark);
  // Body highlight trên
  fillRect(png, ox + 4, oy + 7 + bob, 7, 1, bodyLight);

  // Wing detail (đường chéo)
  fillRect(png, ox + 4, oy + 9 + bob, 4, 1, bodyDark);
  fillRect(png, ox + 5, oy + 10 + bob, 4, 1, bodyDark);

  // Tail feather (đuôi)
  setPx(png, ox + 2, oy + 8 + bob, body[0], body[1], body[2]);
  setPx(png, ox + 2, oy + 9 + bob, bodyDark[0], bodyDark[1], bodyDark[2]);

  // Legs — animate
  const legY = oy + 13 + bob;
  // Frame 0 (stand): both 2px
  // Frame 1 (walk-L): left leg 1px (rút lên)
  // Frame 2 (stand2): both 2px
  // Frame 3 (walk-R): right leg 1px
  const lLen = frame === 1 ? 1 : 2;
  const rLen = frame === 3 ? 1 : 2;

  fillRect(png, ox + 5, legY, 1, lLen, LEG);
  fillRect(png, ox + 9, legY, 1, rLen, LEG);
  // Foot dark pixel
  setPx(png, ox + 5, legY + lLen - 1, LEG_DARK[0], LEG_DARK[1], LEG_DARK[2]);
  setPx(png, ox + 9, legY + rLen - 1, LEG_DARK[0], LEG_DARK[1], LEG_DARK[2]);
}

async function buildChickenSheet() {
  const tiers = [
    { y: 0, body: "#cd7f32", beak: "#ffd700" }, // bronze
    { y: 16, body: "#dcdcdc", beak: "#ffe680" }, // silver (sáng hơn để nhìn rõ)
    { y: 32, body: "#ffd700", beak: "#ff8c00" }, // gold
    { y: 48, body: "#80f0ff", beak: "#ffffff" }, // diamond (cyan sáng)
  ];
  const png = newPng(64, 64);

  tiers.forEach((t) => {
    for (let f = 0; f < 4; f++) {
      drawChickenFrame(png, f * 16, t.y, t.body, t.beak, f);
    }
  });

  await savePng(png, "chicken-spritesheet.png");
}

// ────────────────────────── 3) CLOUD SHEET ──────────────────────────
async function buildCloudSheet() {
  const png = newPng(96, 32);
  const W = [240, 240, 250];
  const W2 = [200, 205, 220];
  const SHADOW = [160, 170, 190];

  // Cloud A (32x16) — fluffy small
  drawCloud(png, 0, 8, [
    "..XXXXX....",
    ".XXXXXXXX..",
    "XXXXXXXXXX.",
    ".XXXXXXXX..",
    "..XXXXX....",
  ], W, W2, SHADOW);

  // Cloud B (32x16) — wide stretched
  drawCloud(png, 32, 6, [
    "...XXXXXX....",
    "..XXXXXXXXX..",
    ".XXXXXXXXXXX.",
    "XXXXXXXXXXXXX",
    ".XXXXXXXXXXX.",
    "..XXXXXXXXX..",
  ], W, W2, SHADOW);

  // Cloud C (32x16) — tiny puffy
  drawCloud(png, 64, 10, [
    "..XXX....",
    ".XXXXXX..",
    "XXXXXXXXX",
    ".XXXXXXX.",
  ], W, W2, SHADOW);
}

async function saveCloudWrapper() {
  const png = newPng(96, 32);
  const W = [240, 240, 250];
  const W2 = [210, 215, 230];
  const SHADOW = [160, 170, 190];

  drawCloudPattern(png, 0, 6, [
    "..XXXXX....",
    ".XXXXXXXX..",
    "XXXXXXXXXX.",
    ".XXXXXXXX..",
    "..XXXXX....",
  ], W, W2, SHADOW);

  drawCloudPattern(png, 32, 4, [
    "...XXXXXX....",
    "..XXXXXXXXX..",
    ".XXXXXXXXXXX.",
    "XXXXXXXXXXXXX",
    ".XXXXXXXXXXX.",
    "..XXXXXXXXX..",
  ], W, W2, SHADOW);

  drawCloudPattern(png, 64, 8, [
    "..XXX....",
    ".XXXXXX..",
    "XXXXXXXXX",
    ".XXXXXXX.",
  ], W, W2, SHADOW);

  await savePng(png, "cloud-sheet.png");
}

function drawCloudPattern(png, ox, oy, rows, mainRgb, midRgb, shadowRgb) {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      if (row[c] !== "X") continue;
      // Bottom row = shadow
      if (r === rows.length - 1) {
        setPx(png, ox + c, oy + r, shadowRgb[0], shadowRgb[1], shadowRgb[2]);
      } else if (r === rows.length - 2 && c >= 1 && c <= row.length - 2) {
        setPx(png, ox + c, oy + r, midRgb[0], midRgb[1], midRgb[2]);
      } else {
        setPx(png, ox + c, oy + r, mainRgb[0], mainRgb[1], mainRgb[2]);
      }
    }
  }
  // Highlight pixel
  setPx(png, ox + 2, oy + 1, 255, 255, 255);
}

// (Hai hàm draw cloud trên là legacy + helper — chỉ dùng saveCloudWrapper)

// ────────────────────────── 4) UI SHEET (icons) ──────────────────────────
async function buildUiSheet() {
  const png = newPng(256, 256);
  const PANEL = hexToRgb("#1a1a2e");
  const BORDER = hexToRgb("#4a9eff");
  const BORDER_DIM = hexToRgb("#1a3a5a");
  const SURFACE = hexToRgb("#0f3460");
  const SURFACE_HOVER = hexToRgb("#1f4068");
  const SURFACE_PRESS = hexToRgb("#0a2540");
  const TEXT_YELLOW = hexToRgb("#ffd700");
  const FTK_DARK = hexToRgb("#a08800");
  const RED = hexToRgb("#ff4444");
  const RED_DARK = hexToRgb("#aa1f1f");
  const STAR_DARK = hexToRgb("#aa8800");
  const WHITE = hexToRgb("#ffffff");

  fillRect(png, 0, 0, 8, 8, PANEL);
  strokeRect(png, 0, 0, 8, 8, BORDER);
  setPx(png, 1, 1, WHITE[0], WHITE[1], WHITE[2]);

  drawButton(png, 0, 16, 80, 24, SURFACE, BORDER_DIM, BORDER);
  drawText80(png, 0, 16, 80, 24, TEXT_YELLOW);
  drawButton(png, 0, 40, 80, 24, SURFACE_HOVER, BORDER, shift(BORDER, 30));
  drawText80(png, 0, 40, 80, 24, TEXT_YELLOW);
  drawButton(png, 0, 64, 80, 24, SURFACE_PRESS, shift(BORDER, -40), BORDER_DIM);
  drawText80(png, 0, 65, 80, 24, shift(TEXT_YELLOW, -20));

  drawCoin(png, 0, 88, TEXT_YELLOW, FTK_DARK);
  drawHeart(png, 16, 88, RED, RED_DARK);
  drawStar(png, 32, 88, TEXT_YELLOW, STAR_DARK);

  await savePng(png, "ui-sheet.png");
}

function drawButton(png, x, y, w, h, fill, borderShadow, borderTop) {
  fillRect(png, x, y, w, h, fill);
  fillRect(png, x, y, w, 1, borderTop);
  fillRect(png, x, y + h - 1, w, 1, borderShadow);
  fillRect(png, x, y, 1, h, borderTop);
  fillRect(png, x + w - 1, y, 1, h, borderShadow);
  strokeRect(png, x, y, w, h, borderShadow);
}
function drawText80(png, x, y, w, h, color) {
  const cx = x + Math.floor(w / 2);
  const cy = y + Math.floor(h / 2);
  fillRect(png, cx - 14, cy - 1, 28, 2, color);
}
function drawCoin(png, x, y, mainRgb, darkRgb) {
  const cx = x + 8;
  const cy = y + 8;
  for (let yy = -6; yy <= 5; yy++) {
    for (let xx = -6; xx <= 5; xx++) {
      const dist = Math.abs(xx + 0.5) + Math.abs(yy + 0.5);
      if (dist <= 8 && Math.max(Math.abs(xx + 0.5), Math.abs(yy + 0.5)) <= 6) {
        setPx(png, cx + xx, cy + yy, mainRgb[0], mainRgb[1], mainRgb[2]);
      }
    }
  }
  for (let yy = -6; yy <= 5; yy++) {
    for (let xx = -6; xx <= 5; xx++) {
      const onEdge =
        Math.abs(xx + 0.5) + Math.abs(yy + 0.5) > 6.5 &&
        Math.abs(xx + 0.5) + Math.abs(yy + 0.5) <= 8 &&
        Math.max(Math.abs(xx + 0.5), Math.abs(yy + 0.5)) <= 6;
      if (onEdge) setPx(png, cx + xx, cy + yy, darkRgb[0], darkRgb[1], darkRgb[2]);
    }
  }
  fillRect(png, cx - 2, cy - 3, 4, 1, darkRgb);
  fillRect(png, cx - 2, cy - 3, 1, 6, darkRgb);
  fillRect(png, cx - 2, cy - 1, 3, 1, darkRgb);
}
function drawHeart(png, x, y, mainRgb, darkRgb) {
  const pattern = [
    "..XX..XX..",
    ".XXXXXXXX.",
    "XXXXXXXXXX",
    "XXXXXXXXXX",
    "XXXXXXXXXX",
    ".XXXXXXXX.",
    "..XXXXXX..",
    "...XXXX...",
    "....XX....",
  ];
  for (let r = 0; r < pattern.length; r++) {
    const row = pattern[r];
    for (let c = 0; c < row.length; c++) {
      if (row[c] === "X") setPx(png, x + 3 + c, y + 3 + r, mainRgb[0], mainRgb[1], mainRgb[2]);
    }
  }
  setPx(png, x + 4, y + 4, 255, 255, 255);
  setPx(png, x + 9, y + 4, 255, 255, 255);
  setPx(png, x + 7, y + 12, darkRgb[0], darkRgb[1], darkRgb[2]);
}
function drawStar(png, x, y, mainRgb, darkRgb) {
  const pattern = [
    "....XX....",
    "....XX....",
    "...XXXX...",
    "XXXXXXXXXX",
    ".XXXXXXXX.",
    "..XXXXXX..",
    "..XX..XX..",
    ".XX....XX.",
  ];
  for (let r = 0; r < pattern.length; r++) {
    const row = pattern[r];
    for (let c = 0; c < row.length; c++) {
      if (row[c] === "X") setPx(png, x + 3 + c, y + 3 + r, mainRgb[0], mainRgb[1], mainRgb[2]);
    }
  }
  setPx(png, x + 7, y + 6, darkRgb[0], darkRgb[1], darkRgb[2]);
}

// ────────────────────────── 5) PLAYER SPRITESHEET ──────────────────────────
// 16x16, 4 hướng × 4 frame walk → sheet 64x64.
// Row 0: down, Row 1: up, Row 2: left, Row 3: right
function drawPlayerFrame(png, ox, oy, dir, frame) {
  const SKIN = [255, 220, 177];
  const SKIN_DARK = [200, 170, 130];
  const HAIR = [80, 50, 30];
  const HAIR_LIGHT = [120, 75, 45];
  const SHIRT = [70, 130, 200]; // áo xanh dương
  const SHIRT_DARK = [40, 90, 150];
  const PANTS = [60, 60, 80];
  const PANTS_DARK = [35, 35, 50];
  const SHOES = [40, 30, 20];
  const EYE = [13, 13, 26];

  // Bob 1px ở frame walk (1, 3)
  const bob = frame === 1 || frame === 3 ? -1 : 0;

  // Helper local: pixel
  const px = (x, y, c) => setPx(png, ox + x, oy + y, c[0], c[1], c[2]);

  if (dir === 0) {
    // ─── DOWN (mặt nhìn xuống, có mặt + 2 mắt) ───
    // Hair top
    for (let x = 5; x <= 10; x++) px(x, 1 + bob, HAIR);
    px(4, 2 + bob, HAIR); px(11, 2 + bob, HAIR);
    for (let x = 5; x <= 10; x++) px(x, 2 + bob, HAIR);
    // Side hair
    px(4, 3 + bob, HAIR); px(11, 3 + bob, HAIR);
    px(4, 4 + bob, HAIR); px(11, 4 + bob, HAIR);
    // Face
    for (let x = 5; x <= 10; x++) {
      px(x, 3 + bob, SKIN);
      px(x, 4 + bob, SKIN);
      px(x, 5 + bob, SKIN);
    }
    // Hair bangs (front)
    px(5, 3 + bob, HAIR_LIGHT);
    px(10, 3 + bob, HAIR_LIGHT);
    // Eyes
    px(6, 4 + bob, EYE);
    px(9, 4 + bob, EYE);
    // Cheek shadow
    px(5, 5 + bob, SKIN_DARK);
    px(10, 5 + bob, SKIN_DARK);
    // Neck
    px(7, 6 + bob, SKIN_DARK);
    px(8, 6 + bob, SKIN_DARK);
    // Shirt
    for (let y = 7; y <= 10; y++) {
      for (let x = 4; x <= 11; x++) px(x, y + bob, SHIRT);
    }
    // Shirt shading (sides)
    for (let y = 7; y <= 10; y++) {
      px(4, y + bob, SHIRT_DARK);
      px(11, y + bob, SHIRT_DARK);
    }
    // Belt
    for (let x = 5; x <= 10; x++) px(x, 10 + bob, [60, 30, 15]);
    // Pants
    for (let y = 11; y <= 12; y++) {
      for (let x = 5; x <= 10; x++) px(x, y, PANTS);
    }
    px(7, 12, PANTS_DARK);
    // Legs split into 2
    // Frame 0 (stand): 2 chân thẳng dài 2px
    // Frame 1 (walk-L): chân trái lùi 1px, chân phải bước
    // Frame 2 (stand2): same as 0
    // Frame 3 (walk-R): ngược lại
    const lY = frame === 1 ? 13 : 14;
    const rY = frame === 3 ? 13 : 14;
    px(6, 13, PANTS_DARK);
    px(9, 13, PANTS_DARK);
    px(6, lY, PANTS);
    px(9, rY, PANTS);
    px(6, 14, SHOES);
    px(9, 14, SHOES);
  } else if (dir === 1) {
    // ─── UP (lưng, không có mặt) ───
    for (let y = 1; y <= 5; y++) {
      for (let x = 4; x <= 11; x++) px(x, y + bob, HAIR);
    }
    // Hair highlight
    px(6, 2 + bob, HAIR_LIGHT);
    px(9, 2 + bob, HAIR_LIGHT);
    // Neck
    px(7, 6 + bob, SKIN_DARK);
    px(8, 6 + bob, SKIN_DARK);
    // Shirt back
    for (let y = 7; y <= 10; y++) {
      for (let x = 4; x <= 11; x++) px(x, y + bob, SHIRT);
    }
    for (let y = 7; y <= 10; y++) {
      px(4, y + bob, SHIRT_DARK);
      px(11, y + bob, SHIRT_DARK);
    }
    // Belt
    for (let x = 5; x <= 10; x++) px(x, 10 + bob, [60, 30, 15]);
    // Pants
    for (let y = 11; y <= 12; y++) {
      for (let x = 5; x <= 10; x++) px(x, y, PANTS);
    }
    const lY2 = frame === 1 ? 13 : 14;
    const rY2 = frame === 3 ? 13 : 14;
    px(6, 13, PANTS_DARK);
    px(9, 13, PANTS_DARK);
    px(6, lY2, PANTS);
    px(9, rY2, PANTS);
    px(6, 14, SHOES);
    px(9, 14, SHOES);
  } else if (dir === 2) {
    // ─── LEFT (side profile nhìn trái) ───
    // Hair (cover phía sau + đỉnh)
    for (let x = 5; x <= 10; x++) px(x, 1 + bob, HAIR);
    for (let x = 5; x <= 10; x++) px(x, 2 + bob, HAIR);
    px(10, 3 + bob, HAIR); px(10, 4 + bob, HAIR); // tóc phía sau (bên phải nhân vật)
    px(4, 2 + bob, HAIR);
    // Face
    for (let x = 5; x <= 9; x++) {
      px(x, 3 + bob, SKIN);
      px(x, 4 + bob, SKIN);
      px(x, 5 + bob, SKIN);
    }
    // Bang
    px(5, 3 + bob, HAIR_LIGHT);
    // Eye (1 con duy nhất, phía trước)
    px(6, 4 + bob, EYE);
    // Mũi/cằm
    px(4, 5 + bob, SKIN);
    // Neck
    px(7, 6 + bob, SKIN_DARK);
    // Shirt
    for (let y = 7; y <= 10; y++) {
      for (let x = 4; x <= 11; x++) px(x, y + bob, SHIRT);
    }
    px(11, 7 + bob, SHIRT_DARK);
    px(11, 8 + bob, SHIRT_DARK);
    // Belt
    for (let x = 5; x <= 10; x++) px(x, 10 + bob, [60, 30, 15]);
    // Arm swing (frame 1: tay đưa về phía trước, frame 3: kéo về sau)
    if (frame === 1) {
      px(3, 8 + bob, SKIN);
      px(3, 9 + bob, SHIRT);
    } else if (frame === 3) {
      px(12, 8 + bob, SKIN);
      px(12, 9 + bob, SHIRT);
    }
    // Pants
    for (let y = 11; y <= 12; y++) {
      for (let x = 5; x <= 10; x++) px(x, y, PANTS);
    }
    // Legs side: 1 chân phía trước, 1 chân phía sau
    // Frame 0/2 stand: cả 2 chân đứng cạnh nhau
    // Frame 1: chân trước (5) bước lên (lùi 1px), chân sau (8) đứng
    // Frame 3: ngược lại
    if (frame === 1) {
      px(5, 13, PANTS_DARK);
      px(8, 13, PANTS_DARK);
      px(8, 14, SHOES);
      px(5, 14, PANTS);
    } else if (frame === 3) {
      px(5, 13, PANTS_DARK);
      px(8, 13, PANTS_DARK);
      px(5, 14, SHOES);
      px(8, 14, PANTS);
    } else {
      px(5, 13, PANTS_DARK);
      px(8, 13, PANTS_DARK);
      px(5, 14, SHOES);
      px(8, 14, SHOES);
    }
  } else {
    // ─── RIGHT (mirror left bằng cách vẽ ngược) ───
    for (let x = 5; x <= 10; x++) px(x, 1 + bob, HAIR);
    for (let x = 5; x <= 10; x++) px(x, 2 + bob, HAIR);
    px(5, 3 + bob, HAIR); px(5, 4 + bob, HAIR);
    px(11, 2 + bob, HAIR);
    for (let x = 6; x <= 10; x++) {
      px(x, 3 + bob, SKIN);
      px(x, 4 + bob, SKIN);
      px(x, 5 + bob, SKIN);
    }
    px(10, 3 + bob, HAIR_LIGHT);
    px(9, 4 + bob, EYE);
    px(11, 5 + bob, SKIN);
    px(8, 6 + bob, SKIN_DARK);
    for (let y = 7; y <= 10; y++) {
      for (let x = 4; x <= 11; x++) px(x, y + bob, SHIRT);
    }
    px(4, 7 + bob, SHIRT_DARK);
    px(4, 8 + bob, SHIRT_DARK);
    for (let x = 5; x <= 10; x++) px(x, 10 + bob, [60, 30, 15]);
    if (frame === 1) {
      px(12, 8 + bob, SKIN);
      px(12, 9 + bob, SHIRT);
    } else if (frame === 3) {
      px(3, 8 + bob, SKIN);
      px(3, 9 + bob, SHIRT);
    }
    for (let y = 11; y <= 12; y++) {
      for (let x = 5; x <= 10; x++) px(x, y, PANTS);
    }
    if (frame === 1) {
      px(7, 13, PANTS_DARK);
      px(10, 13, PANTS_DARK);
      px(7, 14, SHOES);
      px(10, 14, PANTS);
    } else if (frame === 3) {
      px(7, 13, PANTS_DARK);
      px(10, 13, PANTS_DARK);
      px(7, 14, PANTS);
      px(10, 14, SHOES);
    } else {
      px(7, 13, PANTS_DARK);
      px(10, 13, PANTS_DARK);
      px(7, 14, SHOES);
      px(10, 14, SHOES);
    }
  }
}

async function buildPlayerSheet() {
  const png = newPng(64, 64);
  for (let dir = 0; dir < 4; dir++) {
    for (let f = 0; f < 4; f++) {
      drawPlayerFrame(png, f * 16, dir * 16, dir, f);
    }
  }
  await savePng(png, "player.png");
}

// ────────────────────────── 6) PICKUP SHEET ──────────────────────────
// 4 sprite × 16x16 → sheet 64x16
// 0: berry-red  1: berry-blue  2: egg  3: coin
async function buildPickupSheet() {
  const png = newPng(64, 16);

  // Berry red — quả mọng đỏ với cuống xanh
  const berryR = [220, 50, 60];
  const berryRDark = [150, 20, 30];
  const leaf = [60, 140, 60];
  const leafDark = [40, 100, 40];
  drawBerry(png, 0, 0, berryR, berryRDark, leaf, leafDark);

  // Berry blue
  const berryB = [80, 130, 230];
  const berryBDark = [40, 80, 170];
  drawBerry(png, 16, 0, berryB, berryBDark, leaf, leafDark);

  // Egg — trắng nâu nhạt
  drawEgg(png, 32, 0);

  // Coin — vàng
  drawCoinPickup(png, 48, 0);
}

async function buildAndSavePickup() {
  const png = newPng(80, 16);
  drawBerry(png, 0, 0, [220, 50, 60], [150, 20, 30], [60, 140, 60], [40, 100, 40]);
  drawBerry(png, 16, 0, [80, 130, 230], [40, 80, 170], [60, 140, 60], [40, 100, 40]);
  drawEgg(png, 32, 0);
  drawCoinPickup(png, 48, 0);
  drawWaterBucket(png, 64, 0);
  await savePng(png, "pickup-sheet.png");
}

function drawWaterBucket(png, ox, oy) {
  const WOOD = [121, 76, 38];
  const WOOD_DARK = [80, 50, 25];
  const WOOD_LIGHT = [165, 110, 60];
  const WATER = [70, 130, 200];
  const WATER_LIGHT = [140, 200, 240];
  const METAL = [200, 200, 210];

  // Metal handle (arch)
  setPx(png, ox + 5, oy + 2, METAL[0], METAL[1], METAL[2]);
  setPx(png, ox + 6, oy + 2, METAL[0], METAL[1], METAL[2]);
  setPx(png, ox + 7, oy + 2, METAL[0], METAL[1], METAL[2]);
  setPx(png, ox + 8, oy + 2, METAL[0], METAL[1], METAL[2]);
  setPx(png, ox + 9, oy + 2, METAL[0], METAL[1], METAL[2]);
  setPx(png, ox + 10, oy + 2, METAL[0], METAL[1], METAL[2]);
  setPx(png, ox + 4, oy + 3, METAL[0], METAL[1], METAL[2]);
  setPx(png, ox + 11, oy + 3, METAL[0], METAL[1], METAL[2]);
  setPx(png, ox + 4, oy + 4, METAL[0], METAL[1], METAL[2]);
  setPx(png, ox + 11, oy + 4, METAL[0], METAL[1], METAL[2]);

  // Bucket rim (wood top)
  fillRect(png, ox + 3, oy + 5, 10, 1, WOOD_LIGHT);
  fillRect(png, ox + 3, oy + 6, 10, 1, WOOD);

  // Water surface
  fillRect(png, ox + 4, oy + 7, 8, 2, WATER);
  setPx(png, ox + 5, oy + 7, WATER_LIGHT[0], WATER_LIGHT[1], WATER_LIGHT[2]);
  setPx(png, ox + 8, oy + 7, WATER_LIGHT[0], WATER_LIGHT[1], WATER_LIGHT[2]);
  setPx(png, ox + 10, oy + 8, WATER_LIGHT[0], WATER_LIGHT[1], WATER_LIGHT[2]);

  // Bucket body sides (wooden planks)
  fillRect(png, ox + 4, oy + 9, 8, 4, WOOD);
  // Plank divider lines (dark vertical)
  fillRect(png, ox + 6, oy + 9, 1, 4, WOOD_DARK);
  fillRect(png, ox + 9, oy + 9, 1, 4, WOOD_DARK);
  // Left highlight
  fillRect(png, ox + 4, oy + 9, 1, 4, WOOD_LIGHT);

  // Metal band
  fillRect(png, ox + 3, oy + 11, 10, 1, METAL);
  setPx(png, ox + 4, oy + 11, [180, 180, 190][0], [180, 180, 190][1], [180, 180, 190][2]);

  // Bottom rim
  fillRect(png, ox + 3, oy + 13, 10, 1, WOOD_DARK);
  fillRect(png, ox + 4, oy + 14, 8, 1, WOOD_DARK);
}

function drawBerry(png, ox, oy, main, dark, leaf, leafDark) {
  // Berry body (cluster 3 quả nhỏ)
  // Quả lớn giữa
  fillRect(png, ox + 5, oy + 7, 6, 6, main);
  setPx(png, ox + 5, oy + 7, 0, 0, 0, 0);
  setPx(png, ox + 10, oy + 7, 0, 0, 0, 0);
  setPx(png, ox + 5, oy + 12, 0, 0, 0, 0);
  setPx(png, ox + 10, oy + 12, 0, 0, 0, 0);
  // Highlight glossy
  setPx(png, ox + 6, oy + 8, 255, 255, 255);
  setPx(png, ox + 7, oy + 8, 255, 255, 255, 200);
  // Shadow
  fillRect(png, ox + 6, oy + 12, 4, 1, dark);
  setPx(png, ox + 9, oy + 11, dark[0], dark[1], dark[2]);
  // Leaf (phần cuống xanh)
  setPx(png, ox + 7, oy + 4, leaf[0], leaf[1], leaf[2]);
  setPx(png, ox + 8, oy + 4, leaf[0], leaf[1], leaf[2]);
  setPx(png, ox + 6, oy + 5, leaf[0], leaf[1], leaf[2]);
  setPx(png, ox + 9, oy + 5, leaf[0], leaf[1], leaf[2]);
  setPx(png, ox + 7, oy + 5, leafDark[0], leafDark[1], leafDark[2]);
  setPx(png, ox + 8, oy + 5, leafDark[0], leafDark[1], leafDark[2]);
  setPx(png, ox + 7, oy + 6, leafDark[0], leafDark[1], leafDark[2]);
  setPx(png, ox + 8, oy + 6, leafDark[0], leafDark[1], leafDark[2]);
}

function drawEgg(png, ox, oy) {
  const SHELL = [250, 240, 220];
  const SHADOW = [200, 190, 170];
  const SPECK = [180, 150, 120];
  // Oval shape
  fillRect(png, ox + 6, oy + 4, 4, 1, SHELL);
  fillRect(png, ox + 5, oy + 5, 6, 1, SHELL);
  fillRect(png, ox + 5, oy + 6, 6, 6, SHELL);
  fillRect(png, ox + 5, oy + 12, 6, 1, SHELL);
  fillRect(png, ox + 6, oy + 13, 4, 1, SHELL);
  // Highlight
  setPx(png, ox + 6, oy + 5, 255, 255, 255);
  setPx(png, ox + 6, oy + 6, 255, 255, 255);
  setPx(png, ox + 7, oy + 5, 255, 255, 255);
  // Shadow
  fillRect(png, ox + 7, oy + 12, 3, 1, SHADOW);
  setPx(png, ox + 10, oy + 11, SHADOW[0], SHADOW[1], SHADOW[2]);
  // Specks
  setPx(png, ox + 8, oy + 8, SPECK[0], SPECK[1], SPECK[2]);
  setPx(png, ox + 6, oy + 10, SPECK[0], SPECK[1], SPECK[2]);
}

function drawCoinPickup(png, ox, oy) {
  const GOLD = [255, 215, 0];
  const GOLD_DARK = [180, 130, 0];
  const GOLD_LIGHT = [255, 245, 150];
  // Octagon coin
  fillRect(png, ox + 5, oy + 4, 6, 1, GOLD);
  fillRect(png, ox + 4, oy + 5, 8, 1, GOLD);
  fillRect(png, ox + 4, oy + 6, 8, 6, GOLD);
  fillRect(png, ox + 4, oy + 12, 8, 1, GOLD);
  fillRect(png, ox + 5, oy + 13, 6, 1, GOLD);
  // Outline
  setPx(png, ox + 5, oy + 4, GOLD_DARK[0], GOLD_DARK[1], GOLD_DARK[2]);
  setPx(png, ox + 10, oy + 4, GOLD_DARK[0], GOLD_DARK[1], GOLD_DARK[2]);
  setPx(png, ox + 4, oy + 5, GOLD_DARK[0], GOLD_DARK[1], GOLD_DARK[2]);
  setPx(png, ox + 11, oy + 5, GOLD_DARK[0], GOLD_DARK[1], GOLD_DARK[2]);
  fillRect(png, ox + 4, oy + 12, 1, 1, GOLD_DARK);
  fillRect(png, ox + 11, oy + 12, 1, 1, GOLD_DARK);
  fillRect(png, ox + 5, oy + 13, 1, 1, GOLD_DARK);
  fillRect(png, ox + 10, oy + 13, 1, 1, GOLD_DARK);
  // Shading right/bottom
  fillRect(png, ox + 11, oy + 6, 1, 6, GOLD_DARK);
  fillRect(png, ox + 5, oy + 12, 6, 1, GOLD_DARK);
  // Highlight top-left
  setPx(png, ox + 5, oy + 6, GOLD_LIGHT[0], GOLD_LIGHT[1], GOLD_LIGHT[2]);
  setPx(png, ox + 6, oy + 5, GOLD_LIGHT[0], GOLD_LIGHT[1], GOLD_LIGHT[2]);
  // F glyph
  fillRect(png, ox + 6, oy + 7, 4, 1, GOLD_DARK);
  fillRect(png, ox + 6, oy + 7, 1, 5, GOLD_DARK);
  fillRect(png, ox + 6, oy + 9, 3, 1, GOLD_DARK);
}

// ────────────────────────── 7) CROP SHEET ──────────────────────────
// 4 stage growth × 16x16 → sheet 64x16
// Frame 0: seed (đất ẩm với dot nâu)
// Frame 1: sprout (mầm xanh nhỏ 2 lá)
// Frame 2: growing (cây xanh trung)
// Frame 3: mature (cây + 2-3 quả berry đỏ)
async function buildCropSheet() {
  const png = newPng(64, 16);
  const SOIL = [110, 70, 30];
  const SOIL_DARK = [70, 40, 15];
  const STEM = [60, 130, 50];
  const STEM_DARK = [40, 90, 35];
  const LEAF = [80, 170, 60];
  const LEAF_LIGHT = [120, 200, 90];
  const BERRY = [220, 60, 60];
  const BERRY_DARK = [150, 30, 30];

  // Frame 0 — seed mound
  fillRect(png, 4, 11, 8, 3, SOIL);
  fillRect(png, 5, 11, 6, 1, SOIL_DARK);
  setPx(png, 6, 12, SOIL_DARK[0], SOIL_DARK[1], SOIL_DARK[2]);
  setPx(png, 9, 12, SOIL_DARK[0], SOIL_DARK[1], SOIL_DARK[2]);
  setPx(png, 7, 13, SOIL_DARK[0], SOIL_DARK[1], SOIL_DARK[2]);

  // Frame 1 — sprout
  fillRect(png, 16 + 4, 11, 8, 3, SOIL);
  fillRect(png, 16 + 5, 11, 6, 1, SOIL_DARK);
  // stem
  fillRect(png, 16 + 7, 8, 1, 3, STEM);
  // 2 leaves
  setPx(png, 16 + 6, 8, LEAF[0], LEAF[1], LEAF[2]);
  setPx(png, 16 + 8, 8, LEAF[0], LEAF[1], LEAF[2]);
  setPx(png, 16 + 7, 7, LEAF_LIGHT[0], LEAF_LIGHT[1], LEAF_LIGHT[2]);

  // Frame 2 — growing (taller, more leaves)
  fillRect(png, 32 + 4, 11, 8, 3, SOIL);
  fillRect(png, 32 + 5, 11, 6, 1, SOIL_DARK);
  // stem
  fillRect(png, 32 + 7, 5, 1, 6, STEM);
  fillRect(png, 32 + 8, 6, 1, 5, STEM_DARK);
  // leaves cluster
  fillRect(png, 32 + 5, 6, 2, 2, LEAF);
  fillRect(png, 32 + 9, 7, 2, 2, LEAF);
  fillRect(png, 32 + 6, 4, 3, 2, LEAF);
  setPx(png, 32 + 7, 3, LEAF_LIGHT[0], LEAF_LIGHT[1], LEAF_LIGHT[2]);
  setPx(png, 32 + 5, 6, LEAF_LIGHT[0], LEAF_LIGHT[1], LEAF_LIGHT[2]);

  // Frame 3 — mature (with berries)
  fillRect(png, 48 + 4, 11, 8, 3, SOIL);
  fillRect(png, 48 + 5, 11, 6, 1, SOIL_DARK);
  // stem
  fillRect(png, 48 + 7, 4, 1, 7, STEM);
  fillRect(png, 48 + 8, 5, 1, 6, STEM_DARK);
  // leaves
  fillRect(png, 48 + 5, 7, 2, 2, LEAF);
  fillRect(png, 48 + 9, 8, 2, 2, LEAF);
  fillRect(png, 48 + 4, 5, 2, 2, LEAF);
  fillRect(png, 48 + 10, 6, 2, 2, LEAF);
  setPx(png, 48 + 5, 5, LEAF_LIGHT[0], LEAF_LIGHT[1], LEAF_LIGHT[2]);
  setPx(png, 48 + 11, 6, LEAF_LIGHT[0], LEAF_LIGHT[1], LEAF_LIGHT[2]);
  // berries (3 quả nhỏ)
  fillRect(png, 48 + 6, 2, 2, 2, BERRY);
  fillRect(png, 48 + 9, 3, 2, 2, BERRY);
  fillRect(png, 48 + 4, 8, 2, 2, BERRY);
  setPx(png, 48 + 6, 2, 255, 200, 200);
  setPx(png, 48 + 9, 3, 255, 200, 200);
  setPx(png, 48 + 7, 3, BERRY_DARK[0], BERRY_DARK[1], BERRY_DARK[2]);
  setPx(png, 48 + 10, 4, BERRY_DARK[0], BERRY_DARK[1], BERRY_DARK[2]);
  setPx(png, 48 + 5, 9, BERRY_DARK[0], BERRY_DARK[1], BERRY_DARK[2]);

  await savePng(png, "crop-sheet.png");
}

// ────────────────────────── 8) PORTAL SHEET ──────────────────────────
// 4 frame swirl portal 32x32
async function buildPortalSheet() {
  const png = newPng(128, 32);
  const PURPLE = [156, 39, 176];
  const PURPLE_DARK = [90, 20, 110];
  const PURPLE_LIGHT = [200, 100, 240];
  const WHITE = [255, 255, 255];
  const STAR = [255, 240, 100];

  for (let f = 0; f < 4; f++) {
    const ox = f * 32;
    const cx = 16;
    const cy = 16;
    // Outer ring
    for (let yy = -14; yy <= 14; yy++) {
      for (let xx = -14; xx <= 14; xx++) {
        const d = Math.sqrt(xx * xx + yy * yy);
        if (d > 11 && d <= 14) {
          setPx(png, ox + cx + xx, cy + yy, PURPLE_DARK[0], PURPLE_DARK[1], PURPLE_DARK[2]);
        } else if (d > 7 && d <= 11) {
          // Swirl: rotate angle theo frame
          const angle = Math.atan2(yy, xx) + (f * Math.PI) / 4;
          const swirl = Math.sin(angle * 3 + d * 0.5) > 0;
          setPx(
            png,
            ox + cx + xx,
            cy + yy,
            swirl ? PURPLE_LIGHT[0] : PURPLE[0],
            swirl ? PURPLE_LIGHT[1] : PURPLE[1],
            swirl ? PURPLE_LIGHT[2] : PURPLE[2],
          );
        } else if (d <= 7) {
          // Inner glow
          const angle = Math.atan2(yy, xx) - (f * Math.PI) / 4;
          const inner = Math.sin(angle * 4 + d * 0.8) > 0.3;
          setPx(
            png,
            ox + cx + xx,
            cy + yy,
            inner ? WHITE[0] : PURPLE_LIGHT[0],
            inner ? WHITE[1] : PURPLE_LIGHT[1],
            inner ? WHITE[2] : PURPLE_LIGHT[2],
          );
        }
      }
    }
    // Star sparkles 4 góc xoay
    const sparkles = 4;
    for (let s = 0; s < sparkles; s++) {
      const sa = (s / sparkles) * Math.PI * 2 + (f * Math.PI) / 8;
      const sr = 13;
      const sx = Math.round(Math.cos(sa) * sr);
      const sy = Math.round(Math.sin(sa) * sr);
      setPx(png, ox + cx + sx, cy + sy, STAR[0], STAR[1], STAR[2]);
    }
  }

  await savePng(png, "portal-sheet.png");
}

// ────────────────────────── 9) RAIN DROP TEXTURE ──────────────────────────
async function buildRainDrop() {
  const png = newPng(2, 6);
  const DROP = [180, 200, 230];
  const DROP_DARK = [120, 140, 180];
  fillRect(png, 0, 0, 1, 6, DROP_DARK);
  fillRect(png, 1, 1, 1, 4, DROP);
  await savePng(png, "rain-drop.png");
}

// ────────────────────────── main ──────────────────────────
(async () => {
  console.log("Generating pixel-art assets into", OUT_DIR);
  await buildTileset();
  await buildChickenSheet();
  await saveCloudWrapper();
  await buildUiSheet();
  await buildPlayerSheet();
  await buildAndSavePickup();
  await buildCropSheet();
  await buildPortalSheet();
  await buildRainDrop();
  console.log("Done.");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
