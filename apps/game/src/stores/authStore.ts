import { create } from "zustand";

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  userId: string | null;
  setAuth: (payload: { accessToken: string; refreshToken?: string | null; userId: string }) => void;
  setAccessToken: (token: string) => void;
  clearAuth: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  refreshToken: null,
  userId: null,
  setAuth: ({ accessToken, refreshToken, userId }) =>
    { set({ accessToken, refreshToken: refreshToken ?? null, userId }); },
  setAccessToken: (token) => { set({ accessToken: token }); },
  clearAuth: () => { set({ accessToken: null, refreshToken: null, userId: null }); },
}));

