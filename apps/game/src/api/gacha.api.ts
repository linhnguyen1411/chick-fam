import type { GachaHistoryItem, GachaPullRequest, GachaPullResultItem, GachaTypeInfo, PityCounter } from "@farm-game/types";
import { get, post } from "./client";

export const gachaApi = {
  getTypes: (): Promise<GachaTypeInfo[]> => get<GachaTypeInfo[]>("/gacha/types"),
  pull: (body: GachaPullRequest): Promise<GachaPullResultItem[]> =>
    post<GachaPullResultItem[], GachaPullRequest>("/gacha/pull", body),
  getHistory: (params?: { page?: number; limit?: number }): Promise<GachaHistoryItem[]> =>
    get<GachaHistoryItem[]>("/gacha/history", { params }),
  getPityCounter: (): Promise<PityCounter> => get<PityCounter>("/gacha/pity-counter"),
};

