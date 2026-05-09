import { useState } from "react";
import type { CSSProperties, ReactElement } from "react";
import {
  listOnMarket,
  useInventoryStore,
  useItem,
  type Item,
} from "../stores/inventoryStore";

const overlayStyle: CSSProperties = {
  position: "fixed",
  top: "50%",
  left: "50%",
  transform: "translate(-50%, -50%)",
  width: "640px",
  background: "var(--px-bg-panel)",
  border: "2px solid var(--px-border)",
  borderRadius: "0",
  padding: "16px",
  zIndex: 100,
  fontFamily: "var(--px-font)",
  fontSize: "10px",
  color: "var(--px-text)",
  imageRendering: "pixelated",
};

const titleStyle: CSSProperties = {
  color: "var(--px-text-yellow)",
  fontSize: "12px",
  marginBottom: "12px",
  borderBottom: "1px solid var(--px-border-dim)",
  paddingBottom: "8px",
  letterSpacing: "2px",
};

const gridStyle: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(6, 1fr)",
  gap: "4px",
};

const slotStyle: CSSProperties = {
  width: "64px",
  height: "64px",
  background: "var(--px-surface)",
  border: "2px solid var(--px-border-dim)",
  borderRadius: "0",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  cursor: "pointer",
  position: "relative",
};

const slotHoverStyle: CSSProperties = {
  ...slotStyle,
  border: "2px solid var(--px-border)",
  background: "#1f4068",
};

export function Inventory({ onClose }: { onClose: () => void }): ReactElement {
  const items = useInventoryStore((s) => s.items);
  const [hoveredSlot, setHoveredSlot] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<Item | null>(null);

  return (
    <div style={overlayStyle}>
      <div style={titleStyle}>
        [ INVENTORY ]
        <span
          style={{ float: "right", cursor: "pointer", color: "var(--px-text-gray)" }}
          onClick={onClose}
        >
          [X]
        </span>
      </div>

      <div style={gridStyle}>
        {Array.from({ length: 24 }).map((_, i) => {
          const item = items[i];
          const isHovered = hoveredSlot === `slot-${i}`;
          return (
            <div
              key={i}
              style={isHovered ? slotHoverStyle : slotStyle}
              onMouseEnter={() => { setHoveredSlot(`slot-${i}`); }}
              onMouseLeave={() => { setHoveredSlot(null); }}
              onClick={() => item && setSelectedItem(item)}
            >
              {item ? (
                <>
                  <img
                    src={item.image_url}
                    alt={item.name}
                    style={{ width: 40, height: 40, imageRendering: "pixelated" }}
                  />
                  <span
                    style={{ fontSize: 8, color: "var(--px-text-gray)", marginTop: 2 }}
                  >
                    x{item.quantity}
                  </span>
                  <div
                    style={{
                      position: "absolute",
                      top: 2,
                      right: 2,
                      width: 6,
                      height: 6,
                      background: getRarityColor(item.rarity),
                    }}
                  />
                </>
              ) : (
                <span style={{ color: "var(--px-border-dim)", fontSize: 18 }}>+</span>
              )}
            </div>
          );
        })}
      </div>

      {selectedItem && (
        <div
          style={{
            marginTop: 12,
            padding: 12,
            background: "var(--px-surface)",
            border: "1px solid var(--px-border-dim)",
          }}
        >
          <div style={{ color: "var(--px-text-yellow)", marginBottom: 4 }}>
            {selectedItem.name.toUpperCase()}
          </div>
          <div
            style={{
              color: getRarityColor(selectedItem.rarity),
              fontSize: 8,
              marginBottom: 8,
            }}
          >
            [{selectedItem.rarity.toUpperCase()}]
          </div>
          <div style={{ color: "var(--px-text-gray)", lineHeight: 1.8 }}>
            {selectedItem.effect_description}
          </div>
          <div style={{ marginTop: 12, display: "flex", gap: 8 }}>
            <button style={pixelBtn()} onClick={() => { useItem(selectedItem); }}>
              USE
            </button>
            <button
              style={pixelBtn("var(--px-border)")}
              onClick={() => { listOnMarket(selectedItem); }}
            >
              SELL
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function pixelBtn(borderColor = "var(--px-border-dim)"): CSSProperties {
  return {
    fontFamily: "var(--px-font)",
    fontSize: "10px",
    background: "var(--px-surface)",
    color: "var(--px-text)",
    border: `2px solid ${borderColor}`,
    borderRadius: 0,
    padding: "6px 12px",
    cursor: "pointer",
    letterSpacing: "1px",
  };
}

function getRarityColor(rarity: string): string {
  const map: Record<string, string> = {
    common: "#9e9e9e",
    uncommon: "#4caf50",
    rare: "#2196f3",
    ultra: "#9c27b0",
    legendary: "#ff9800",
    unique: "#ff1744",
  };
  return map[rarity] ?? "#9e9e9e";
}
