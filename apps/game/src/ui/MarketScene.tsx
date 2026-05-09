import type {
  CreateListingInput,
  MarketListing,
  MarketPricePoint,
} from "@farm-game/types";
import type { CSSProperties, ReactElement } from "react";
import { useEffect, useMemo, useState } from "react";
import { marketApi } from "../api/market.api";
import { useMarketStore } from "../stores/marketStore";
import { useWalletStore } from "../stores/walletStore";

type CategoryFilter = "all" | "item" | "nft" | "food";
type SortFilter = "price_asc" | "price_desc" | "newest" | "expiring";
type RarityFilter = "common" | "rare" | "legendary";

type PriceRange = { min: number; max: number };

const VND_PER_FTK = 2500;

const fakeInventory = [
  { id: "item-1", name: "Starter Feed", rarity: "common", quantity: 12 },
  { id: "item-2", name: "Royal Nest", rarity: "legendary", quantity: 1 },
  { id: "item-3", name: "Protein Pack", rarity: "rare", quantity: 5 },
];

export function MarketScene(): ReactElement {
  const [activeScene, setActiveScene] = useState<string | null>(null);
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [sortBy, setSortBy] = useState<SortFilter>("newest");
  const [selectedRarities, setSelectedRarities] = useState<Set<RarityFilter>>(new Set());
  const [priceRange, setPriceRange] = useState<PriceRange>({ min: 0, max: 5000 });
  const [listings, setListings] = useState<MarketListing[]>([]);
  const [myListings, setMyListings] = useState<MarketListing[]>([]);
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const [buyTarget, setBuyTarget] = useState<MarketListing | null>(null);
  const [sellOpen, setSellOpen] = useState(false);
  const [newListing, setNewListing] = useState<CreateListingInput>({
    item_def_id: "",
    quantity: 1,
    price_ftk: 100,
    listing_type: "fixed",
    duration_hours: 24,
  });
  const [priceHistory, setPriceHistory] = useState<MarketPricePoint[]>([]);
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
    if (activeScene !== "MarketScene") return;
    void loadMarket();
    void loadMyListings();
  }, [activeScene, page, category, sortBy, selectedRarities, priceRange]);

  useEffect(() => {
    const onWs = (event: Event): void => {
      const custom = event as CustomEvent<{ type?: string }>;
      if (!custom.detail) return;
      if (custom.detail.type === "market_sold" || custom.detail.type === "market_bought") {
        void loadMarket();
        void loadMyListings();
      }
    };
    window.addEventListener("ws:event", onWs);
    return () => {
      window.removeEventListener("ws:event", onWs);
    };
  }, []);

  const loadMarket = async (): Promise<void> => {
    try {
      const raritySingle = selectedRarities.size === 1 ? [...selectedRarities][0] : undefined;
      const params: {
        category?: "item" | "nft" | "food";
        sort?: "price_asc" | "price_desc" | "newest" | "expiring";
        rarity?: "common" | "rare" | "legendary";
        page?: number;
        limit?: number;
      } = {
        sort: sortBy,
        page,
        limit,
      };
      if (category !== "all") params.category = category;
      if (raritySingle) params.rarity = raritySingle;
      const data = await marketApi.getListings(params);
      setListings(data);
    } catch {
      // fallback fake + existing cached list
      if (listings.length === 0) {
        setListings([
          {
            id: "fake-listing",
            item_def_id: "item-1",
            item_name: "Starter Feed",
            category: "food",
            rarity: "common",
            listing_type: "fixed",
            price_ftk: 95,
            quantity: 3,
            status: "active",
            created_at: new Date().toISOString(),
            expires_at: new Date(Date.now() + 86400 * 1000).toISOString(),
            seller: { user_id: null },
          },
        ]);
      }
    }
  };

  const loadMyListings = async (): Promise<void> => {
    try {
      setMyListings(await marketApi.getMyListings());
    } catch {
      setMyListings([]);
    }
  };

  const filteredListings = useMemo(
    () =>
      listings.filter((listing) => {
        const rarityMatch =
          selectedRarities.size === 0 ||
          (listing.rarity ? selectedRarities.has(listing.rarity as RarityFilter) : false);
        const priceMatch = listing.price_ftk >= priceRange.min && listing.price_ftk <= priceRange.max;
        return rarityMatch && priceMatch;
      }),
    [listings, selectedRarities, priceRange],
  );

  const buyFee = useMemo(() => {
    if (!buyTarget) return null;
    const total = buyTarget.price_ftk * buyTarget.quantity;
    const fee = total * 0.025;
    return {
      total,
      burn: total * 0.015,
      dev: total * 0.01,
      fee,
      after: ftkBalance - total,
    };
  }, [buyTarget, ftkBalance]);

  const toggleRarity = (rarity: RarityFilter): void => {
    setSelectedRarities((prev) => {
      const next = new Set(prev);
      if (next.has(rarity)) next.delete(rarity);
      else next.add(rarity);
      return next;
    });
  };

  const onOpenSell = async (): Promise<void> => {
    setSellOpen(true);
    const firstInventoryItem = fakeInventory[0];
    if (!newListing.item_def_id && firstInventoryItem) {
      setNewListing((prev) => ({ ...prev, item_def_id: firstInventoryItem.id }));
      const history = await marketApi.getPriceHistory(firstInventoryItem.id).catch(() => []);
      setPriceHistory(history);
    }
  };

  const onBuyConfirm = async (): Promise<void> => {
    if (!buyTarget || !buyFee) return;
    try {
      await marketApi.buyListing(buyTarget.id);
      useWalletStore.getState().updateBalance({
        newBalance: buyFee.after,
        change: -buyFee.total,
        reason: "market_buy",
      });
      useMarketStore.getState().pushToast(`Mua thành công: ${buyTarget.item_name}`);
      setBuyTarget(null);
      await loadMarket();
      await loadMyListings();
    } catch {
      useMarketStore.getState().pushToast("Mua thất bại");
    }
  };

  const onCancelListing = async (listingId: string): Promise<void> => {
    try {
      await marketApi.cancelListing(listingId);
      useMarketStore.getState().pushToast("Đã hủy listing");
      await loadMarket();
      await loadMyListings();
    } catch {
      useMarketStore.getState().pushToast("Hủy listing thất bại");
    }
  };

  const onCreateListing = async (): Promise<void> => {
    try {
      await marketApi.createListing(newListing);
      useMarketStore.getState().pushToast("Đăng bán thành công");
      setSellOpen(false);
      await loadMarket();
      await loadMyListings();
    } catch {
      useMarketStore.getState().pushToast("Đăng bán thất bại");
    }
  };

  if (activeScene !== "MarketScene") return <></>;

  return (
    <div style={containerStyle}>
      <aside style={leftColStyle}>
        <h3 style={sectionTitle}>Bộ lọc</h3>
        <label style={labelStyle}>Danh mục</label>
        <div style={chipRow}>
          {[
            ["all", "Tất cả"],
            ["item", "Item"],
            ["nft", "NFT Gà"],
            ["food", "Thực phẩm"],
          ].map(([value, text]) => (
            <button
              key={value}
              style={category === value ? chipActiveStyle : chipStyle}
              onClick={() => setCategory(value as CategoryFilter)}
            >
              {text}
            </button>
          ))}
        </div>

        <label style={labelStyle}>Độ hiếm</label>
        {(["common", "rare", "legendary"] as RarityFilter[]).map((rarity) => (
          <label key={rarity} style={checkboxRow}>
            <input
              type="checkbox"
              checked={selectedRarities.has(rarity)}
              onChange={() => toggleRarity(rarity)}
            />
            {rarity}
          </label>
        ))}

        <label style={labelStyle}>Giá FTK ({priceRange.min} - {priceRange.max})</label>
        <input
          type="range"
          min={0}
          max={5000}
          value={priceRange.max}
          onChange={(e) =>
            setPriceRange((prev) => ({
              ...prev,
              max: Number(e.target.value),
            }))
          }
        />

        <label style={labelStyle}>Sắp xếp</label>
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortFilter)} style={selectStyle}>
          <option value="newest">Mới nhất</option>
          <option value="price_asc">Giá tăng dần</option>
          <option value="price_desc">Giá giảm dần</option>
          <option value="expiring">Sắp hết hạn</option>
        </select>
      </aside>

      <main style={middleColStyle}>
        <h3 style={sectionTitle}>Danh sách bán</h3>
        <div style={gridStyle}>
          {filteredListings.map((listing) => (
            <article key={listing.id} style={cardStyle}>
              <div style={imageStyle} />
              <div style={{ display: "grid", gap: 6 }}>
                <strong>{listing.item_name}</strong>
                <span style={badgeStyle}>{listing.rarity ?? "unknown"}</span>
                <span>{listing.price_ftk.toFixed(2)} FTK</span>
                <span>{Math.round(listing.price_ftk * VND_PER_FTK).toLocaleString("vi-VN")} VND</span>
                <span>Người bán: {listing.seller.user_id ?? "Ẩn danh"}</span>
                <span>Còn lại: {listing.quantity}</span>
              </div>
              <div style={hoverActionsStyle}>
                <button style={ctaButton} onClick={() => setBuyTarget(listing)}>
                  Mua ngay
                </button>
              </div>
            </article>
          ))}
        </div>
        <div style={paginationRow}>
          <button style={smallButton} onClick={() => setPage((p) => Math.max(1, p - 1))}>
            Trước
          </button>
          <span>Trang {page}</span>
          <button style={smallButton} onClick={() => setPage((p) => p + 1)}>
            Sau
          </button>
        </div>
      </main>

      <aside style={rightColStyle}>
        <h3 style={sectionTitle}>Tin đăng của tôi</h3>
        <button style={ctaButton} onClick={() => void onOpenSell()}>
          Đăng bán mới
        </button>
        <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
          {myListings.map((listing) => (
            <div key={listing.id} style={myListingCard}>
              <div>
                <strong>{listing.item_name}</strong>
                <div>{listing.price_ftk.toFixed(2)} FTK</div>
              </div>
              <button style={smallButton} onClick={() => void onCancelListing(listing.id)}>
                Hủy
              </button>
            </div>
          ))}
        </div>
      </aside>

      {buyTarget && buyFee ? (
        <Modal title="Xác nhận mua" onClose={() => setBuyTarget(null)}>
          <p>Vật phẩm: {buyTarget.item_name}</p>
          <p>Giá: {buyFee.total.toFixed(2)} FTK</p>
          <p>Số dư hiện tại: {ftkBalance.toFixed(2)} FTK</p>
          <p>Số dư sau mua: {buyFee.after.toFixed(2)} FTK</p>
          <p>Phí 2.5%: {buyFee.fee.toFixed(2)} FTK</p>
          <p>- Đốt (1.5%): {buyFee.burn.toFixed(2)} FTK</p>
          <p>- Quỹ phát triển (1%): {buyFee.dev.toFixed(2)} FTK</p>
          <div style={buttonRow}>
            <button style={ctaButton} onClick={() => void onBuyConfirm()}>
              Xác nhận
            </button>
            <button style={smallButton} onClick={() => setBuyTarget(null)}>
              Đóng
            </button>
          </div>
        </Modal>
      ) : null}

      {sellOpen ? (
        <Modal title="Đăng bán vật phẩm" onClose={() => setSellOpen(false)}>
          <label style={labelStyle}>Chọn vật phẩm</label>
          <select
            style={selectStyle}
            value={newListing.item_def_id}
            onChange={(e) => setNewListing((s) => ({ ...s, item_def_id: e.target.value }))}
          >
            {fakeInventory.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.rarity}) x{item.quantity}
              </option>
            ))}
          </select>

          <label style={labelStyle}>Giá FTK (gợi ý theo thị trường)</label>
          <input
            style={inputStyle}
            type="number"
            value={newListing.price_ftk}
            onChange={(e) => setNewListing((s) => ({ ...s, price_ftk: Number(e.target.value) }))}
          />

          <label style={labelStyle}>Thời hạn</label>
          <div style={chipRow}>
            {[
              [24, "1 ngày"],
              [72, "3 ngày"],
              [168, "7 ngày"],
            ].map(([hours, text]) => (
              <button
                key={hours}
                style={newListing.duration_hours === hours ? chipActiveStyle : chipStyle}
                onClick={() => setNewListing((s) => ({ ...s, duration_hours: Number(hours) }))}
              >
                {text}
              </button>
            ))}
          </div>

          <label style={labelStyle}>Biểu đồ giá 30 ngày</label>
          <div style={chartStyle}>
            {(priceHistory.length > 0 ? priceHistory : fakeChart()).slice(-20).map((p, idx) => (
              <div
                key={idx}
                style={{
                  width: 8,
                  background: "linear-gradient(180deg, #d3b16b, #7e5a2e)",
                  height: `${Math.max(12, Math.round((p.price_ftk / 300) * 80))}px`,
                  borderRadius: 3,
                }}
              />
            ))}
          </div>

          <div style={buttonRow}>
            <button style={ctaButton} onClick={() => void onCreateListing()}>
              Đăng bán
            </button>
            <button style={smallButton} onClick={() => setSellOpen(false)}>
              Đóng
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function fakeChart(): MarketPricePoint[] {
  return Array.from({ length: 30 }).map((_, index) => ({
    completed_at: new Date(Date.now() - (30 - index) * 86_400_000).toISOString(),
    price_ftk: 90 + Math.random() * 120,
    fee_ftk: 0,
    burned_ftk: 0,
  }));
}

function Modal(props: { title: string; children: ReactElement[] | ReactElement; onClose: () => void }): ReactElement {
  const { title, children, onClose } = props;
  return (
    <div style={modalBackdrop}>
      <div style={modalCard}>
        <div style={titleRow}>
          <h4 style={{ margin: 0 }}>{title}</h4>
          <button style={smallButton} onClick={onClose}>
            x
          </button>
        </div>
        <div style={{ display: "grid", gap: 8 }}>{children}</div>
      </div>
    </div>
  );
}

const containerStyle: CSSProperties = {
  position: "absolute",
  inset: "70px 12px 16px 12px",
  display: "grid",
  gridTemplateColumns: "260px 1fr 320px",
  gap: 12,
  zIndex: 25,
};
const panelBase: CSSProperties = {
  borderRadius: 10,
  background: "rgba(18, 25, 15, 0.82)",
  border: "1px solid rgba(255,255,255,0.15)",
  padding: 12,
  overflow: "auto",
};
const leftColStyle: CSSProperties = { ...panelBase };
const middleColStyle: CSSProperties = { ...panelBase };
const rightColStyle: CSSProperties = { ...panelBase };
const sectionTitle: CSSProperties = { margin: 0, marginBottom: 10 };
const labelStyle: CSSProperties = { fontSize: 12, opacity: 0.85, marginTop: 10, display: "block" };
const chipRow: CSSProperties = { display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 };
const chipStyle: CSSProperties = {
  borderRadius: 999,
  border: "1px solid rgba(255,255,255,0.2)",
  background: "rgba(255,255,255,0.06)",
  color: "#fff",
  padding: "4px 10px",
  fontSize: 12,
  cursor: "pointer",
};
const chipActiveStyle: CSSProperties = {
  ...chipStyle,
  background: "rgba(105, 161, 255, 0.32)",
  border: "1px solid rgba(105, 161, 255, 0.8)",
};
const checkboxRow: CSSProperties = { display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginTop: 6 };
const selectStyle: CSSProperties = {
  marginTop: 6,
  width: "100%",
  background: "rgba(255,255,255,0.08)",
  color: "#fff",
  border: "1px solid rgba(255,255,255,0.25)",
  borderRadius: 8,
  padding: "6px 8px",
};
const inputStyle: CSSProperties = {
  ...selectStyle,
  outline: "none",
};
const gridStyle: CSSProperties = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 };
const cardStyle: CSSProperties = {
  position: "relative",
  borderRadius: 10,
  border: "1px solid rgba(255,255,255,0.15)",
  padding: 10,
  background: "rgba(255,255,255,0.04)",
  display: "grid",
  gridTemplateColumns: "80px 1fr",
  gap: 10,
};
const imageStyle: CSSProperties = {
  width: 80,
  height: 80,
  borderRadius: 8,
  background: "linear-gradient(120deg, #6a8d3b, #b78135)",
};
const badgeStyle: CSSProperties = {
  display: "inline-block",
  width: "fit-content",
  borderRadius: 999,
  padding: "2px 8px",
  background: "rgba(255, 214, 122, 0.28)",
  fontSize: 12,
};
const hoverActionsStyle: CSSProperties = {
  gridColumn: "1 / -1",
  display: "flex",
  justifyContent: "flex-end",
};
const ctaButton: CSSProperties = {
  borderRadius: 8,
  border: "1px solid rgba(255,255,255,0.25)",
  background: "linear-gradient(120deg, #5687d7, #7cb45a)",
  color: "#fff",
  padding: "8px 10px",
  cursor: "pointer",
};
const smallButton: CSSProperties = {
  borderRadius: 8,
  border: "1px solid rgba(255,255,255,0.25)",
  background: "rgba(255,255,255,0.08)",
  color: "#fff",
  padding: "6px 8px",
  cursor: "pointer",
};
const myListingCard: CSSProperties = {
  borderRadius: 8,
  padding: 8,
  background: "rgba(255,255,255,0.05)",
  border: "1px solid rgba(255,255,255,0.15)",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 8,
};
const paginationRow: CSSProperties = {
  marginTop: 12,
  display: "flex",
  justifyContent: "center",
  gap: 8,
  alignItems: "center",
};
const modalBackdrop: CSSProperties = {
  position: "absolute",
  inset: 0,
  background: "rgba(0,0,0,0.52)",
  display: "grid",
  placeItems: "center",
  zIndex: 50,
};
const modalCard: CSSProperties = {
  width: 520,
  maxWidth: "90vw",
  maxHeight: "80vh",
  overflow: "auto",
  borderRadius: 12,
  padding: 14,
  border: "1px solid rgba(255,255,255,0.2)",
  background: "#1f2a1a",
};
const titleRow: CSSProperties = { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 };
const buttonRow: CSSProperties = { display: "flex", gap: 8, marginTop: 8 };
const chartStyle: CSSProperties = {
  marginTop: 8,
  height: 110,
  borderRadius: 8,
  border: "1px solid rgba(255,255,255,0.2)",
  background: "rgba(255,255,255,0.04)",
  display: "flex",
  alignItems: "flex-end",
  gap: 4,
  padding: "8px",
};

