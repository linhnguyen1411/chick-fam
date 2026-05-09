import { QueryClient } from "@tanstack/react-query";
import axios, { AxiosError, type AxiosRequestConfig } from "axios";
import { useAuthStore } from "../stores/authStore";

type ApiErrorPayload = {
  code: string;
  message: string;
};

type ApiEnvelope<T> = {
  success: boolean;
  data: T | null;
  error: ApiErrorPayload | null;
  timestamp: string;
};

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000";
const API_PREFIX = "/api/v1";

export const apiClient = axios.create({
  baseURL: `${API_BASE}${API_PREFIX}`,
  timeout: 15000,
});

let refreshPromise: Promise<string | null> | null = null;

const shouldSkipAuth = (config?: AxiosRequestConfig): boolean =>
  String(config?.url ?? "").includes("/game/auth/login") ||
  String(config?.url ?? "").includes("/game/auth/refresh");

apiClient.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token && !shouldSkipAuth(config)) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

async function refreshAccessToken(): Promise<string | null> {
  const { refreshToken, clearAuth, setAccessToken } = useAuthStore.getState();
  if (!refreshToken) return null;
  try {
    const response = await axios.post<ApiEnvelope<{ access_token: string }>>(
      `${API_BASE}${API_PREFIX}/game/auth/refresh`,
      { refresh_token: refreshToken },
      { timeout: 15000 },
    );
    const newAccessToken = response.data.data?.access_token ?? null;
    if (newAccessToken) {
      setAccessToken(newAccessToken);
      return newAccessToken;
    }
    clearAuth();
    return null;
  } catch {
    clearAuth();
    return null;
  }
}

apiClient.interceptors.response.use(
  (response) => {
    const envelope = response.data as ApiEnvelope<unknown>;
    if (envelope && typeof envelope === "object" && "success" in envelope) {
      if (!envelope.success) {
        const message = envelope.error?.message ?? "Request failed";
        return Promise.reject(new Error(message));
      }
      return envelope.data;
    }
    return response.data;
  },
  async (error: AxiosError<ApiEnvelope<unknown>>) => {
    const status = error.response?.status;
    const originalConfig = error.config;

    if (status === 401 && originalConfig && !shouldSkipAuth(originalConfig)) {
      const retried = (originalConfig as AxiosRequestConfig & { _retried?: boolean })._retried;
      if (!retried) {
        (originalConfig as AxiosRequestConfig & { _retried?: boolean })._retried = true;
        if (!refreshPromise) {
          refreshPromise = refreshAccessToken().finally(() => {
            refreshPromise = null;
          });
        }
        const nextToken = await refreshPromise;
        if (nextToken) {
          originalConfig.headers = originalConfig.headers ?? {};
          originalConfig.headers.Authorization = `Bearer ${nextToken}`;
          return apiClient.request(originalConfig);
        }
      }

      useAuthStore.getState().clearAuth();
      window.location.assign("/login");
      return Promise.reject(new Error("Unauthorized"));
    }

    const message = error.response?.data?.error?.message ?? error.message;
    return Promise.reject(new Error(message || "Request failed"));
  },
);

export async function get<TResponse>(url: string, config?: AxiosRequestConfig): Promise<TResponse> {
  return apiClient.get<never, TResponse>(`/game${url}`, config);
}

export async function post<TResponse, TBody = unknown>(
  url: string,
  body?: TBody,
  config?: AxiosRequestConfig,
): Promise<TResponse> {
  return apiClient.post<never, TResponse, TBody>(`/game${url}`, body, config);
}

export async function put<TResponse, TBody = unknown>(
  url: string,
  body?: TBody,
  config?: AxiosRequestConfig,
): Promise<TResponse> {
  return apiClient.put<never, TResponse, TBody>(`/game${url}`, body, config);
}

export async function del<TResponse>(url: string, config?: AxiosRequestConfig): Promise<TResponse> {
  return apiClient.delete<never, TResponse>(`/game${url}`, config);
}

const defaultStaleTime = 30_000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: defaultStaleTime,
      retry: 2,
      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 10_000),
    },
  },
});

export const queryStaleTimes = {
  default: defaultStaleTime,
  balanceAndHealth: 5_000,
} as const;

