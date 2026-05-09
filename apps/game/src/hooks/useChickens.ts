import { useEffect } from "react";
import { chickenApi } from "../api/chicken.api";
import { useAuthStore } from "../stores/authStore";
import { useChickenStore } from "../stores/chickenStore";

export function useChickens(): void {
  const accessToken = useAuthStore((s) => s.accessToken);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    void chickenApi
      .getMyChickens()
      .then((chickens) => {
        if (!active) return;
        useChickenStore.getState().setChickens(chickens);
      })
      .catch(() => {
        // Keep last cached state when request fails.
      });
    return () => {
      active = false;
    };
  }, [accessToken]);
}

