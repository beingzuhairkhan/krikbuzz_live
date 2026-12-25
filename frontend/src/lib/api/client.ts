import type {
  AuthResponse,
  ChatPage,
  ChatMessage,
  Commentary,
  Delivery,
  InningsSummary,
  LeaderboardEntry,
  MatchSnapshot,
  ScorecardResponse,
} from "@/types/api";
import { useAuthStore } from "@/stores/auth.store";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL?.trim() ||
  (process.env.NODE_ENV === "production"
    ? "https://krikbuzz-live-1-6pp9.onrender.com"
    : "http://localhost:3000")
)
  .trim()
  .replace(/\/+$/, "");
const REQUEST_TIMEOUT_MS = 12_000;
const AUTH_REQUEST_TIMEOUT_MS = 90_000;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly requestId?: string,
    readonly retryAfter?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface RequestOptions extends RequestInit {
  token?: string | null;
  timeoutMs?: number;
}

async function request<T>(
  path: string,
  {
    token,
    timeoutMs = REQUEST_TIMEOUT_MS,
    signal,
    headers,
    ...init
  }: RequestOptions = {},
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const abortFromCaller = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener("abort", abortFromCaller, { once: true });

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...init,
      signal: controller.signal,
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
    });

    const body =
      response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) {
      if (token && response.status === 401) useAuthStore.getState().logout();
      const errorBody = body as {
        error?: string;
        message?: string | string[];
        requestId?: string;
      } | null;
      const message = Array.isArray(errorBody?.message)
        ? errorBody.message.join(", ")
        : (errorBody?.message ?? `Request failed (${response.status})`);
      throw new ApiError(
        message,
        response.status,
        errorBody?.error,
        errorBody?.requestId,
        response.headers.get("Retry-After") ?? undefined,
      );
    }
    return body as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (controller.signal.aborted) {
      throw new ApiError(
        "Request timed out. Check your connection and retry.",
        0,
      );
    }
    throw new ApiError(
      error instanceof Error
        ? error.message
        : "Unable to reach the match service.",
      0,
    );
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abortFromCaller);
  }
}

const encode = encodeURIComponent;

export const api = {
  health: () => request<{ status: string }>("/api/health"),
  matches: () => request<MatchSnapshot[]>("/api/matches"),
  match: (id: string, signal?: AbortSignal) =>
    request<MatchSnapshot>(`/api/matches/${encode(id)}`, { signal }),
  balls: async (id: string, since: number, signal?: AbortSignal) => {
    const result = await request<{ balls: Delivery[] }>(
      `/api/matches/${encode(id)}/balls?since=${since}`,
      { signal },
    );
    return result.balls;
  },
  scorecard: (id: string, signal?: AbortSignal) =>
    request<ScorecardResponse>(`/api/matches/${encode(id)}/scorecard`, {
      signal,
    }),
  commentary: (id: string, signal?: AbortSignal) =>
    request<Commentary[]>(`/api/matches/${encode(id)}/commentary`, { signal }),
  inningsSummary: (id: string, signal?: AbortSignal) =>
    request<InningsSummary[]>(`/api/matches/${encode(id)}/innings-summary`, {
      signal,
    }),
  leaderboard: (id: string, signal?: AbortSignal) =>
    request<LeaderboardEntry[]>(`/api/matches/${encode(id)}/leaderboard`, {
      signal,
    }),
  chatHistory: (id: string, before?: string, signal?: AbortSignal) => {
    const query = before ? `?before=${encode(before)}` : "";
    return request<ChatPage>(`/api/matches/${encode(id)}/chat${query}`, {
      signal,
    });
  },
  signup: (input: { name: string; email: string; password: string }) =>
    request<AuthResponse>("/api/auth/signup", {
      method: "POST",
      timeoutMs: AUTH_REQUEST_TIMEOUT_MS,
      body: JSON.stringify(input),
    }),
  login: (input: { email: string; password: string }) =>
    request<AuthResponse>("/api/auth/login", {
      method: "POST",
      timeoutMs: AUTH_REQUEST_TIMEOUT_MS,
      body: JSON.stringify(input),
    }),
  me: (token: string) =>
    request<{ id: string; name: string; email: string; role: "fan" | "admin" }>(
      "/api/users/me",
      { token },
    ),
  predict: (
    id: string,
    token: string,
    input: { innings: number; over: number; bucket: "0-5" | "6-10" | "11+" },
    idempotencyKey: string,
  ) =>
    request<{
      id: string;
      matchId: string;
      cycle: number;
      innings: number;
      over: number;
      bucket: string;
    }>(`/api/matches/${encode(id)}/predictions`, {
      method: "POST",
      token,
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(input),
    }),
  myPredictions: (id: string, token: string, signal?: AbortSignal) =>
    request<Array<Record<string, unknown>>>(
      `/api/matches/${encode(id)}/predictions/me`,
      { token, signal },
    ),
  sendChat: (id: string, token: string, text: string, idempotencyKey: string) =>
    request<Omit<ChatMessage, "matchId" | "userId" | "userName">>(
      `/api/matches/${encode(id)}/chat`,
      {
        method: "POST",
        token,
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({ text }),
      },
    ),
  deleteChat: (id: string, token: string, messageId: string) =>
    request<{ deleted: true }>(`/api/matches/${encode(id)}/chat/${encode(messageId)}`, {
      method: "DELETE",
      token,
    }),
  startSimulator: (token: string) =>
    request<{ running: true }>("/api/admin/simulator/start", { method: "POST", token }),
  stopSimulator: (token: string) =>
    request<{ running: false }>("/api/admin/simulator/stop", { method: "POST", token }),
  startCycle: (id: string, token: string) =>
    request<{ cycle: number }>(`/api/admin/matches/${encode(id)}/cycle`, { method: "POST", token }),
  ask: (id: string, question: string) =>
    request<{ answer: string }>(`/api/matches/${encode(id)}/ask`, {
      method: "POST",
      body: JSON.stringify({ question }),
    }),
};

export function getWebSocketUrl(matchId: string, since: number): string {
  const configured = process.env.NEXT_PUBLIC_WS_URL?.trim();
  const base = configured
    ? configured.replace(/\/+$/, "")
    : API_BASE.replace(/^http:/, "ws:").replace(/^https:/, "wss:");
  return `${base}/ws?matchId=${encode(matchId)}&since=${since}`;
}
