/** Shared domain types for farm game clients and tooling. */

export type ISODateString = string;
export type UUID = string;

export interface ApiError {
  code: string;
  message: string;
}

export interface ApiEnvelope<T> {
  success: boolean;
  data: T | null;
  error: ApiError | null;
  timestamp: ISODateString;
}

export interface FarmPlot {
  id: string;
  cropId: string | null;
  growthStage: number;
  wateredAt: string | null;
}

export interface PlayerFarmState {
  playerId: string;
  plots: FarmPlot[];
  coins: number;
  updatedAt: ISODateString;
}

export interface AuthTokens {
  access_token: string;
  refresh_token?: string | null;
  token_type?: "bearer";
  expires_in?: number;
}

export type LoginInput =
  | { email: string; password: string }
  | { wallet_address: string; signature: string };

export interface RefreshInput {
  refresh_token: string;
}

export interface Chicken {
  id: UUID;
  nft_token_id: string | null;
  name: string | null;
  health_score: number | null;
  weight_kg: number | null;
  age_days: number | null;
  zone: string | null;
  status: string | null;
  nft_tier: string | null;
  live_cam_url: string | null;
  last_fed_at: ISODateString | null;
  steps_today: number | null;
  owner_since: ISODateString | null;
}

export interface ChickenDetail {
  summary: Chicken;
  history_30d: Array<Record<string, unknown>>;
  achievement_badges: Array<Record<string, unknown>>;
  feeding_schedule: Record<string, unknown> | null;
  blockchain_metadata_url: string | null;
}

export interface FeedResult {
  ftk_earned: number;
  next_feed_available_at: ISODateString;
}

export interface LivestreamToken {
  token: string;
  expires_in_seconds: number;
}

export interface ChickenLeaderboardItem {
  id: UUID;
  nft_token_id: string | null;
  name: string | null;
  health_score: number;
}

export interface GachaTypeInfo {
  type: "common" | "premium" | "legendary";
  name: string;
  cost_ftk: number;
  level_required: number;
  pull_limit_per_month: number;
  pulls_this_month: number;
  rarity_preview: Record<string, number>;
}

export interface GachaPullRequest {
  gacha_type: "common" | "premium" | "legendary";
  quantity: 1 | 10;
}

export interface GachaPullResultItem {
  item_name: string;
  rarity: string;
  quantity: number;
  is_new_item: boolean;
  item_image_url: string | null;
  effect_description: string | null;
}

export interface GachaHistoryItem {
  id: UUID;
  gacha_type: string;
  cost_ftk: number;
  item_received_id: UUID | null;
  item_name: string | null;
  rarity: string | null;
  pulled_at: ISODateString;
  tx_hash: string | null;
}

export interface PityCounter {
  pulls_since_last_rare: number;
  pulls_since_last_legendary: number;
}

export interface MarketSellerInfo {
  user_id: UUID | null;
}

export interface MarketListing {
  id: UUID;
  item_def_id: UUID;
  item_name: string;
  category: string | null;
  rarity: string | null;
  listing_type: "fixed" | "auction";
  price_ftk: number;
  quantity: number;
  status: string;
  created_at: ISODateString;
  expires_at: ISODateString | null;
  seller: MarketSellerInfo;
}

export interface MarketPricePoint {
  completed_at: ISODateString | null;
  price_ftk: number;
  fee_ftk: number;
  burned_ftk: number;
}

export interface MarketListingDetail {
  listing: MarketListing;
  price_history_30d: MarketPricePoint[];
}

export interface CreateListingInput {
  item_def_id: UUID;
  quantity: number;
  price_ftk: number;
  listing_type: "fixed" | "auction";
  duration_hours: number;
}

export interface CreateListingResult {
  listing_id: UUID;
  expires_at: ISODateString;
  escrow_confirmed: boolean;
}

export interface BuyListingPayload {
  // Keep extensible for future buy options.
}

export interface BuyListingResult {
  transaction_id: UUID;
  listing_id: UUID;
  price_ftk: number;
  fee_ftk: number;
  burned_ftk: number;
  dev_fund_ftk: number;
}

export interface CancelListingResult {
  listing_id: UUID;
  returned_quantity: number;
}

export interface Mission {
  mission_id: UUID;
  name: string;
  description: string | null;
  target: number;
  current_progress: number;
  reward_ftk: number;
  reward_exp: number;
  is_completed: boolean;
  reward_claimed: boolean;
}

export interface MissionClaimResult {
  ftk_earned: number;
  exp_earned: number;
  item_earned_if_any: UUID | null;
  new_level_if_leveled_up: number | null;
}

export interface Achievement {
  achievement_id: UUID;
  name: string;
  description: string | null;
  condition_type: string;
  condition_value: number;
  reward_ftk: number;
  reward_exp: number;
  badge_image_url: string | null;
  is_earned: boolean;
  earned_at: ISODateString | null;
}

export interface MissionProgressUpdateInput {
  user_id: UUID;
  event_type: string;
  value: number;
}
