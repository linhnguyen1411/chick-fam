import { create } from "zustand";

interface WalletState {
  ftkBalance: number;
  level: number;
  streak: number;
  setWallet: (payload: { ftkBalance: number; level: number; streak: number }) => void;
  updateBalance: (payload: { newBalance: number; change: number; reason?: string }) => void;
}

export const useWalletStore = create<WalletState>((set) => ({
  ftkBalance: 0,
  level: 1,
  streak: 0,
  setWallet: (payload) =>
    { set({
      ftkBalance: payload.ftkBalance,
      level: payload.level,
      streak: payload.streak,
    }); },
  updateBalance: (payload) =>
    { set({
      ftkBalance: payload.newBalance,
    }); },
}));

