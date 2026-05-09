import type {
  Achievement,
  Mission,
  MissionClaimResult,
  MissionProgressUpdateInput,
} from "@farm-game/types";
import { get, post } from "./client";

export const missionApi = {
  getDaily: (): Promise<Mission[]> => get<Mission[]>("/missions/daily"),
  getWeekly: (): Promise<Mission[]> => get<Mission[]>("/missions/weekly"),
  claim: (missionId: string): Promise<MissionClaimResult> =>
    post<MissionClaimResult>(`/missions/${missionId}/claim`),
  getAchievements: (): Promise<Achievement[]> => get<Achievement[]>("/achievements"),
  // Internal endpoint: should only be called from trusted service context.
  updateProgressInternal: (body: MissionProgressUpdateInput, internalApiKey: string): Promise<{ status: string }> =>
    post<{ status: string }, MissionProgressUpdateInput>("/missions/progress/update", body, {
      headers: { "X-Internal-Api-Key": internalApiKey },
    }),
};

