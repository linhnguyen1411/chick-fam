import type {
  BuyListingPayload,
  BuyListingResult,
  CancelListingResult,
  CreateListingInput,
  CreateListingResult,
  MarketListing,
  MarketListingDetail,
  MarketPricePoint,
} from "@farm-game/types";
import { del, get, post } from "./client";

export const marketApi = {
  getListings: (params?: {
    category?: "item" | "nft" | "food";
    sort?: "price_asc" | "price_desc" | "newest" | "expiring";
    rarity?: "common" | "rare" | "legendary";
    page?: number;
    limit?: number;
  }): Promise<MarketListing[]> => get<MarketListing[]>("/market/listings", { params }),
  getListing: (listingId: string): Promise<MarketListingDetail> =>
    get<MarketListingDetail>(`/market/listings/${listingId}`),
  createListing: (body: CreateListingInput): Promise<CreateListingResult> =>
    post<CreateListingResult, CreateListingInput>("/market/listings", body),
  buyListing: (listingId: string, body?: BuyListingPayload): Promise<BuyListingResult> =>
    post<BuyListingResult, BuyListingPayload | undefined>(`/market/listings/${listingId}/buy`, body),
  cancelListing: (listingId: string): Promise<CancelListingResult> =>
    del<CancelListingResult>(`/market/listings/${listingId}`),
  getMyListings: (): Promise<MarketListing[]> => get<MarketListing[]>("/market/my-listings"),
  getPriceHistory: (itemDefId: string): Promise<MarketPricePoint[]> =>
    get<MarketPricePoint[]>(`/market/price-history/${itemDefId}`),
};

