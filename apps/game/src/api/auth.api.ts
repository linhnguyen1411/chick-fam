import type { AuthTokens, LoginInput, RefreshInput } from "@farm-game/types";
import { post } from "./client";

export const authApi = {
  login: (input: LoginInput): Promise<AuthTokens> => post<AuthTokens, LoginInput>("/auth/login", input),
  refresh: (input: RefreshInput): Promise<AuthTokens> =>
    post<AuthTokens, RefreshInput>("/auth/refresh", input),
};

