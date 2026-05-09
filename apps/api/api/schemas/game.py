from pydantic import BaseModel


class HealthData(BaseModel):
    status: str


class WalletData(BaseModel):
    user_id: str
    ftk_balance: float
    exp_points: int
    level: int


class LoginPayload(BaseModel):
    email: str | None = None
    password: str | None = None
    wallet_address: str | None = None
    signature: str | None = None


class RefreshPayload(BaseModel):
    refresh_token: str


class TokenData(BaseModel):
    access_token: str
    refresh_token: str | None = None
    token_type: str = "bearer"
    expires_in: int


class WalletOverview(BaseModel):
    ftk_balance: float
    exp_points: int
    level: int
    streak: int
    chickens_owned: int
    items_count: int


class WalletTransactionData(BaseModel):
    id: str
    amount: float
    tx_type: str
    reference_id: str | None = None
    reference_type: str | None = None
    balance_before: float
    balance_after: float
    created_at: str
    notes: str | None = None


class DailyCheckinData(BaseModel):
    ftk_earned: float
    streak_day: int
    bonus_multiplier: float
    streak_reward_if_any: str | None = None


class ChickenSummary(BaseModel):
    id: str
    nft_token_id: str | None = None
    name: str | None = None
    health_score: int | None = None
    weight_kg: float | None = None
    age_days: int | None = None
    zone: str | None = None
    status: str | None = None
    nft_tier: str | None = None
    live_cam_url: str | None = None
    last_fed_at: str | None = None
    steps_today: int | None = None
    owner_since: str | None = None


class ChickenHistoryItem(BaseModel):
    # Flexible because we don't enforce exact log table schema here yet.
    type: str | None = None
    created_at: str | None = None
    meta: dict | None = None


class ChickenDetail(BaseModel):
    summary: ChickenSummary
    history_30d: list[dict] = []
    achievement_badges: list[dict] = []
    feeding_schedule: dict | None = None
    blockchain_metadata_url: str | None = None


class FeedResponse(BaseModel):
    ftk_earned: float
    next_feed_available_at: str


class LivestreamTokenData(BaseModel):
    token: str
    expires_in_seconds: int


class ChickenLeaderboardItem(BaseModel):
    id: str
    nft_token_id: str | None = None
    name: str | None = None
    health_score: int


class GachaTypeInfo(BaseModel):
    type: str
    name: str
    cost_ftk: float
    level_required: int
    pull_limit_per_month: int
    pulls_this_month: int
    rarity_preview: dict[str, int]


class GachaPullRequest(BaseModel):
    gacha_type: str
    quantity: int


class GachaPullResultItem(BaseModel):
    item_name: str
    rarity: str
    quantity: int
    is_new_item: bool
    item_image_url: str | None = None
    effect_description: str | None = None


class GachaHistoryItem(BaseModel):
    id: str
    gacha_type: str
    cost_ftk: float
    item_received_id: str | None = None
    item_name: str | None = None
    rarity: str | None = None
    pulled_at: str
    tx_hash: str | None = None


class PityCounterData(BaseModel):
    pulls_since_last_rare: int
    pulls_since_last_legendary: int


class MarketSellerInfo(BaseModel):
    user_id: str | None = None


class MarketListingSummary(BaseModel):
    id: str
    item_def_id: str
    item_name: str
    category: str | None = None
    rarity: str | None = None
    listing_type: str
    price_ftk: float
    quantity: int
    status: str
    created_at: str
    expires_at: str | None = None
    seller: MarketSellerInfo


class MarketListingDetail(BaseModel):
    listing: MarketListingSummary
    price_history_30d: list[dict] = []


class CreateListingRequest(BaseModel):
    item_def_id: str
    quantity: int
    price_ftk: float
    listing_type: str
    duration_hours: int


class CreateListingResponse(BaseModel):
    listing_id: str
    expires_at: str
    escrow_confirmed: bool


class BuyListingResponse(BaseModel):
    transaction_id: str
    listing_id: str
    price_ftk: float
    fee_ftk: float
    burned_ftk: float
    dev_fund_ftk: float


class CancelListingResponse(BaseModel):
    listing_id: str
    returned_quantity: int


class MissionView(BaseModel):
    mission_id: str
    name: str
    description: str | None = None
    target: int
    current_progress: int
    reward_ftk: float
    reward_exp: int
    is_completed: bool
    reward_claimed: bool


class MissionClaimResponse(BaseModel):
    ftk_earned: float
    exp_earned: int
    item_earned_if_any: str | None = None
    new_level_if_leveled_up: int | None = None


class AchievementView(BaseModel):
    achievement_id: str
    name: str
    description: str | None = None
    condition_type: str
    condition_value: int
    reward_ftk: float
    reward_exp: int
    badge_image_url: str | None = None
    is_earned: bool
    earned_at: str | None = None


class MissionProgressUpdateRequest(BaseModel):
    user_id: str
    event_type: str
    value: int = 1

