import type Phaser from "phaser";

const fonts = {
  pixel: "Be Vietnam Pro",
  mono: "Courier New",
  size: {
    xs: 10,
    sm: 12,
    md: 14,
    lg: 18,
    xl: 24,
  },
} as const;

export const PixelTheme = {
  // ── PALETTE ──────────────────────────────────────────
  // Giới hạn 24 màu, lấy cảm hứng từ Pixels.xyz
  colors: {
    // Backgrounds
    bgDeep: 0x0d0d1a, // nền ngoài game, tối nhất
    bgPanel: 0x1a1a2e, // panel UI, sidebar
    bgTile: 0x16213e, // tile ground mặc định
    bgDirt: 0x8b6914, // tile đất nâu khu vườn
    bgGrass: 0x2d5a1b, // tile cỏ xanh
    bgGrassLight: 0x3d7a28, // tile cỏ sáng (checker)
    bgWater: 0x1a4a7a, // tile nước

    // UI Surfaces
    surfaceDark: 0x0f3460, // card/panel dark
    surfaceMid: 0x16213e, // card/panel mid
    surfaceLight: 0x1f4068, // card/panel hover

    // Borders
    borderBright: 0x4a9eff, // border highlight, selected
    borderMid: 0x2a5a8a, // border thường
    borderDim: 0x1a3a5a, // border mờ

    // Text
    textWhite: 0xffffff,
    textYellow: 0xffd700, // tên player, coin, highlight
    textGreen: 0x4caf50, // health cao, thành công
    textOrange: 0xff8c00, // warning, mid health
    textRed: 0xff4444, // danger, low health
    textGray: 0x8899aa, // secondary text

    // Accent / Rarity
    rarityCommon: 0x9e9e9e, // xám
    rarityUncommon: 0x4caf50, // xanh lá
    rarityRare: 0x2196f3, // xanh dương
    rarityUltra: 0x9c27b0, // tím
    rarityLegendary: 0xff9800, // cam vàng
    rarityUnique: 0xff1744, // đỏ rực

    // Token
    ftkGold: 0xffd700,
    ftkBg: 0x2a2000,

    // NFT Tier
    tierBronze: 0xcd7f32,
    tierSilver: 0xc0c0c0,
    tierGold: 0xffd700,
    tierDiamond: 0x00e5ff,
  },

  // ── TYPOGRAPHY ───────────────────────────────────────
  // Tất cả text trong Phaser scenes dùng config này
  fonts,

  // ── TILE SIZES ───────────────────────────────────────
  tile: {
    size: 32, // tile cơ bản 32x32px
    chickenSize: 32, // sprite gà thường
    nftChickenSize: 48, // sprite gà NFT (to hơn)
  },

  // ── UI CONSTANTS ─────────────────────────────────────
  ui: {
    hudHeight: 40, // thanh HUD trên cùng
    navHeight: 48, // nav bar dưới cùng
    panelPadding: 12,
    borderWidth: 2, // border pixel art (luôn dùng số chẵn)
    borderRadius: 0, // KHÔNG bo góc — pixel art thuần túy
  },

  // ── HELPER FUNCTIONS ─────────────────────────────────

  // Text style cho Phaser GameObjects.Text
  // Prefer Be Vietnam Pro for full Vietnamese diacritics.
  textStyle(
    size: keyof (typeof fonts)["size"] = "sm",
    color?: number,
  ): Phaser.Types.GameObjects.Text.TextStyle {
    const c = color ?? PixelTheme.colors.textWhite;
    return {
      fontFamily: `'Be Vietnam Pro', 'Pixelify Sans', sans-serif`,
      fontSize: `${PixelTheme.fonts.size[size]}px`,
      color: "#" + c.toString(16).padStart(6, "0"),
      resolution: 2,
    };
  },

  // Màu rarity theo string
  rarityColor(rarity: string): number {
    const map: Record<string, number> = {
      common: PixelTheme.colors.rarityCommon,
      uncommon: PixelTheme.colors.rarityUncommon,
      rare: PixelTheme.colors.rarityRare,
      ultra: PixelTheme.colors.rarityUltra,
      legendary: PixelTheme.colors.rarityLegendary,
      unique: PixelTheme.colors.rarityUnique,
    };
    return map[rarity] ?? PixelTheme.colors.rarityCommon;
  },

  // Màu health score
  healthColor(score: number): number {
    if (score >= 85) return PixelTheme.colors.textGreen;
    if (score >= 70) return PixelTheme.colors.textOrange;
    return PixelTheme.colors.textRed;
  },

  // Màu tier NFT
  tierColor(tier: string): number {
    const map: Record<string, number> = {
      bronze: PixelTheme.colors.tierBronze,
      silver: PixelTheme.colors.tierSilver,
      gold: PixelTheme.colors.tierGold,
      diamond: PixelTheme.colors.tierDiamond,
    };
    return map[tier] ?? PixelTheme.colors.tierBronze;
  },
};

// CSS variables cho React UI components (HUD, panels overlay)
// Inject vào index.html hoặc main.tsx
export const PixelCSSVars = `
  :root {
    --px-bg-deep:     #0d0d1a;
    --px-bg-panel:    #1a1a2e;
    --px-surface:     #0f3460;
    --px-border:      #4a9eff;
    --px-border-mid:  #2a5a8a;
    --px-border-dim:  #1a3a5a;
    --px-text:        #ffffff;
    --px-text-yellow: #ffd700;
    --px-text-green:  #4caf50;
    --px-text-gray:   #8899aa;
    --px-ftk-gold:    #ffd700;
    --px-ftk-bg:      #2a2000;
    --px-font:        'Be Vietnam Pro', 'Pixelify Sans', sans-serif;
    --px-font-size:   12px;
    --px-border-w:    2px;
    --px-radius:      0px;
  }

  * { image-rendering: auto; }

  body {
    background: #0d0d1a;
    font-family: var(--px-font);
    font-size: var(--px-font-size);
  }

  @keyframes slideIn {
    from { opacity: 0; transform: translateX(20px); }
    to   { opacity: 1; transform: translateX(0); }
  }

  @keyframes pixelPulse {
    0%, 100% { opacity: 1; }
    50%       { opacity: 0.6; }
  }

  ::-webkit-scrollbar { width: 8px; }
  ::-webkit-scrollbar-track { background: var(--px-bg-deep); }
  ::-webkit-scrollbar-thumb {
    background: var(--px-border-mid);
    border: 1px solid var(--px-border-dim);
  }

  canvas {
    cursor: crosshair;
    image-rendering: pixelated;
    image-rendering: crisp-edges;
  }
  button { cursor: pointer; }
`;
