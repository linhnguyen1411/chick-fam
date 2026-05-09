import { useEffect } from "react";
import { marketApi } from "../api/market.api";
import { useAuthStore } from "../stores/authStore";

export function useMarket(): void {
  const accessToken = useAuthStore((s) => s.accessToken);

  useEffect(() => {
    if (!accessToken) return;
    void marketApi.getListings();
  }, [accessToken]);
}

