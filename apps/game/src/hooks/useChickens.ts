import { useEffect } from "react";
import { chickenApi } from "../api/chicken.api";
import { useChickenStore } from "../stores/chickenStore";

export function useChickens(): void {
  useEffect(() => {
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
  }, []);
}

