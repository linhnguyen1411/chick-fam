import { create } from "zustand";
import { pushToast } from "./toastStore";

export interface Item {
  id: string;
  name: string;
  image_url: string;
  quantity: number;
  rarity: string;
  effect_description: string;
}

interface InventoryState {
  items: Item[];
  setItems: (items: Item[]) => void;
  consume: (itemId: string) => void;
}

export const useInventoryStore = create<InventoryState>((set) => ({
  items: [],
  setItems: (items) => { set({ items }); },
  consume: (itemId) =>
    { set((state) => ({
      items: state.items
        .map((it) => (it.id === itemId ? { ...it, quantity: it.quantity - 1 } : it))
        .filter((it) => it.quantity > 0),
    })); },
}));

export function useItem(item: Item): void {
  useInventoryStore.getState().consume(item.id);
  pushToast({ type: "success", message: `Used ${item.name}` });
}

export function listOnMarket(item: Item): void {
  pushToast({ type: "info", message: `Listed ${item.name} on market` });
}
