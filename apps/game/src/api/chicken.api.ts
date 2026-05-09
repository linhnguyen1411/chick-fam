import type { Chicken, ChickenDetail, ChickenLeaderboardItem, FeedResult, LivestreamToken } from "@farm-game/types";
import { get, post } from "./client";

export const chickenApi = {
  getMyChickens: (): Promise<Chicken[]> => get<Chicken[]>("/chickens"),
  getChicken: (id: string): Promise<ChickenDetail> => get<ChickenDetail>(`/chickens/${id}`),
  feedChicken: (id: string): Promise<FeedResult> => post<FeedResult>(`/chickens/${id}/feed`),
  getLivestreamToken: (id: string): Promise<LivestreamToken> => get<LivestreamToken>(`/chickens/${id}/livestream-token`),
  getLeaderboard: (): Promise<ChickenLeaderboardItem[]> => get<ChickenLeaderboardItem[]>("/chickens/public/leaderboard"),
};

