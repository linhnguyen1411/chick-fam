import type { CSSProperties, ReactElement } from "react";
import { useEffect, useMemo, useState } from "react";
import type { GachaPullResultItem } from "@farm-game/types";
import { gachaApi } from "../api/gacha.api";
import { useMarketStore } from "../stores/marketStore";
import { useWalletStore } from "../stores/walletStore";

type TabType = "common" | "premium" | "legendary";

const TAB_CONFIG: Record<TabType, { label: string; cost: number; rarityText: string }> = {
  common: { label: "Thường", cost: 50, rarityText: "Common 60% | Uncommon 28% | Rare 10% | Ultra 2%" },
  premium: { label: "Cao cấp", cost: 200, rarityText: "Common 40% | Rare 35% | Very Rare 20% | Legendary 5%" },
  legendary: {
    label: "Huyền thoại",
    cost: 1000,
    rarityText: "Rare 50% | Very Rare 35% | Legendary 13% | Unique 2%",
  },
};

export function GachaUI(): ReactElement {
  const [activeScene, setActiveScene] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabType>("common");
  const [showRarity, setShowRarity] = useState(false);
  const [pityCounter, setPityCounter] = useState<number>(50);
  const [loading, setLoading] = useState(false);
  const [lastResults, setLastResults] = useState<GachaPullResultItem[]>([]);
  const ftkBalance = useWalletStore((s) => s.ftkBalance);

  useEffect(() => {
    const onScene = (event: Event): void => {
      const custom = event as CustomEvent<{ key?: string }>;
      setActiveScene(custom.detail?.key ?? null);
    };
    window.addEventListener("scene:active", onScene);
    return () => {
      window.removeEventListener("scene:active", onScene);
    };
  }, []);

  useEffect(() => {
    if (activeScene !== "GachaScene") return;
    void gachaApi
      .getPityCounter()
      .then((data) => {
        setPityCounter(Math.max(0, 50 - data.pulls_since_last_rare));
      })
      .catch(() => {
        setPityCounter(50);
      });
  }, [activeScene]);

  const current = TAB_CONFIG[activeTab];
  const costX1 = current.cost;
  const costX10 = Math.floor(current.cost * 10 * 0.9);
  const insufficient = ftkBalance < costX1;

  const pull = async (quantity: 1 | 10): Promise<void> => {
    if (loading) return;
    const cost = quantity === 10 ? costX10 : costX1;
    if (ftkBalance < cost) {
      useMarketStore.getState().pushToast("Không đủ FTK để quay");
      return;
    }
    setLoading(true);
    try {
      const items = await gachaApi.pull({
        gacha_type: activeTab,
        quantity,
      });
      setLastResults(items);
      useWalletStore.getState().updateBalance({
        newBalance: Math.max(0, ftkBalance - cost),
        change: -cost,
        reason: "gacha_pull",
      });
      window.dispatchEvent(
        new CustomEvent("gacha:play-open", {
          detail: { gachaType: activeTab, items },
        }),
      );
      const pity = await gachaApi.getPityCounter();
      setPityCounter(Math.max(0, 50 - pity.pulls_since_last_rare));
    } catch {
      useMarketStore.getState().pushToast("Quay gacha thất bại");
    } finally {
      setLoading(false);
    }
  };

  const resultSummary = useMemo(() => {
    if (lastResults.length === 0) return "Chưa có kết quả";
    const legendary = lastResults.filter((r) => /legendary|unique/i.test(r.rarity)).length;
    return `Nhận ${lastResults.length} vật phẩm (${legendary} legendary/unique)`;
  }, [lastResults]);

  if (activeScene !== "GachaScene") return <></>;

  return (
    <section style={panelStyle}>
      <div style={titleRow}>
        <h3 style={{ margin: 0 }}>Gacha</h3>
        <button style={iconButton} onClick={() => setShowRarity((v) => !v)}>
          i
        </button>
      </div>

      <div style={tabsRow}>
        {(Object.keys(TAB_CONFIG) as TabType[]).map((tab) => (
          <button
            key={tab}
            style={tab === activeTab ? activeTabStyle : tabStyle}
            onClick={() => setActiveTab(tab)}
          >
            {TAB_CONFIG[tab].label} ({TAB_CONFIG[tab].cost} FTK)
          </button>
        ))}
      </div>

      {showRarity ? <p style={minorText}>{current.rarityText}</p> : null}
      <p style={minorText}>Pity counter: Sau {pityCounter} lần sẽ đảm bảo Rare</p>
      <p style={minorText}>FTK hiện tại: {ftkBalance.toFixed(0)}</p>
      {insufficient ? <p style={warnText}>Không đủ FTK</p> : null}

      <div style={buttonRow}>
        <button style={ctaStyle} disabled={loading} onClick={() => void pull(1)}>
          Kéo x1 ({costX1})
        </button>
        <button style={ctaStyle} disabled={loading} onClick={() => void pull(10)}>
          Kéo x10 ({costX10})
        </button>
      </div>

      <p style={minorText}>{resultSummary}</p>
      <div style={buttonRow}>
        <button style={secondaryButton} onClick={() => useMarketStore.getState().pushToast("Nhận tất cả")}>
          Nhận tất cả
        </button>
        <button style={secondaryButton} onClick={() => void pull(1)}>
          Kéo tiếp
        </button>
      </div>
    </section>
  );
}

const panelStyle: CSSProperties = {
  position: "absolute",
  left: "50%",
  top: 86,
  transform: "translateX(-50%)",
  width: 520,
  padding: 14,
  borderRadius: 12,
  background: "rgba(32, 20, 54, 0.88)",
  border: "1px solid rgba(255,255,255,0.2)",
  backdropFilter: "blur(4px)",
  zIndex: 30,
};

const titleRow: CSSProperties = { display: "flex", justifyContent: "space-between", alignItems: "center" };
const tabsRow: CSSProperties = { marginTop: 12, display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 };
const buttonRow: CSSProperties = { display: "flex", gap: 8, marginTop: 10 };
const tabStyle: CSSProperties = {
  background: "rgba(255,255,255,0.08)",
  color: "#f3e7ff",
  border: "1px solid rgba(255,255,255,0.2)",
  borderRadius: 8,
  padding: "8px 10px",
  cursor: "pointer",
  fontSize: 12,
};
const activeTabStyle: CSSProperties = {
  ...tabStyle,
  background: "rgba(183, 130, 255, 0.25)",
  border: "1px solid rgba(200,160,255,0.85)",
};
const iconButton: CSSProperties = {
  ...tabStyle,
  width: 28,
  height: 28,
  padding: 0,
  borderRadius: 14,
  textAlign: "center",
};
const minorText: CSSProperties = { margin: "8px 0 0", fontSize: 12, opacity: 0.92 };
const warnText: CSSProperties = { margin: "6px 0 0", color: "#ff9494", fontSize: 12 };
const ctaStyle: CSSProperties = {
  flex: 1,
  borderRadius: 8,
  border: "1px solid rgba(255,255,255,0.25)",
  background: "linear-gradient(120deg, #744fd8, #b98b2f)",
  color: "#fffbe7",
  padding: "8px 10px",
  fontWeight: 600,
  cursor: "pointer",
};
const secondaryButton: CSSProperties = {
  ...tabStyle,
  flex: 1,
};

