import { create } from "zustand";
import type { Chicken } from "@farm-game/types";

interface ChickenState {
  selectedChickenId: string | null;
  chickens: Chicken[];
  healthScores: Record<string, { score: number; trend: string }>;
  alerts: { chickenId: string; alertType: string; message: string; at: number }[];
  setSelectedChickenId: (id: string | null) => void;
  setChickens: (chickens: Chicken[]) => void;
  updateScore: (payload: { chickenId: string; score: number; trend: string }) => void;
  pushAlert: (payload: { chickenId: string; alertType: string; message: string }) => void;
}

export const useChickenStore = create<ChickenState>((set) => ({
  selectedChickenId: null,
  chickens: [],
  healthScores: {},
  alerts: [],
  setSelectedChickenId: (id) => { set({ selectedChickenId: id }); },
  setChickens: (chickens) => { set({ chickens }); },
  updateScore: ({ chickenId, score, trend }) =>
    { set((state) => ({
      healthScores: {
        ...state.healthScores,
        [chickenId]: { score, trend },
      },
    })); },
  pushAlert: ({ chickenId, alertType, message }) =>
    { set((state) => ({
      alerts: [
        { chickenId, alertType, message, at: Date.now() },
        ...state.alerts.slice(0, 19),
      ],
    })); },
}));

