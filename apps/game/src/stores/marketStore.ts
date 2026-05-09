import { create } from "zustand";
import { useToastStore } from "./toastStore";

interface MarketState {
  lastNotification: string | null;
  setLastNotification: (message: string | null) => void;
  pushToast: (message: string) => void;
}

export const useMarketStore = create<MarketState>((set) => ({
  lastNotification: null,
  setLastNotification: (message) => { set({ lastNotification: message }); },
  pushToast: (message) => {
    set({ lastNotification: message });
    useToastStore.getState().pushToast({ type: "info", message });
  },
}));
