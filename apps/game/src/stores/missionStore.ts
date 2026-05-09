import { create } from "zustand";

export interface Mission { id: string; text: string; done: boolean }

interface MissionState {
  dailyMissions: Mission[];
  progressByMissionId: Record<string, { progress: number; completed: boolean }>;
  setDailyMissions: (missions: Mission[]) => void;
  updateProgress: (payload: { missionId: string; progress: number; completed: boolean }) => void;
}

export const useMissionStore = create<MissionState>((set) => ({
  dailyMissions: [],
  progressByMissionId: {},
  setDailyMissions: (missions) => { set({ dailyMissions: missions }); },
  updateProgress: ({ missionId, progress, completed }) =>
    { set((state) => ({
      progressByMissionId: {
        ...state.progressByMissionId,
        [missionId]: { progress, completed },
      },
    })); },
}));
