import { useEffect } from "react";
import { marketApi } from "../api/market.api";

export function useMarket(): void {
  useEffect(() => {
    void marketApi.getListings();
  }, []);
}

