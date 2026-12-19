import {
  HabitRepositoryError,
  type HabitRepository,
  type HabitRepositoryErrorCode,
} from "./habitRepository";
import type { Habit } from "./types";

interface ApiErrorPayload {
  error?: {
    code?: unknown;
    message?: unknown;
  };
}

interface ApiHabitRepositoryOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  onUnauthorized?: () => void;
}

interface CompletionsResponse {
  date: string;
  completedHabitIds: string[];
}

function mapApiErrorCode(code: unknown): HabitRepositoryErrorCode {
  switch (code) {
    case "INVALID_NAME":
    case "DUPLICATE_NAME":
    case "NOT_FOUND":
    case "INVALID_DATE":
    case "VALIDATION_ERROR":
    case "UNAUTHENTICATED":
    case "FORBIDDEN":
    case "RATE_LIMITED":
      return code;
    default:
      return "SERVER_ERROR";
  }
}

async function readErrorPayload(response: Response): Promise<ApiErrorPayload> {
  try {
    return (await response.json()) as ApiErrorPayload;
  } catch {
    return {};
  }
}

export function createApiHabitRepository({
  baseUrl = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000/api",
  fetchImpl = globalThis.fetch.bind(globalThis),
  onUnauthorized,
}: ApiHabitRepositoryOptions = {}): HabitRepository {
  const normalizedBaseUrl = baseUrl.replace(/\/$/, "");

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    let response: Response;

    try {
      response = await fetchImpl(`${normalizedBaseUrl}${path}`, {
        ...init,
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...init.headers,
        },
      });
    } catch {
      throw new HabitRepositoryError("NETWORK_UNAVAILABLE");
    }

    if (!response.ok) {
      if (response.status === 401) {
        onUnauthorized?.();
      }

      const payload = await readErrorPayload(response);
      throw new HabitRepositoryError(mapApiErrorCode(payload.error?.code));
    }

    if (response.status === 204) {
      return undefined as T;
    }

    try {
      return (await response.json()) as T;
    } catch {
      throw new HabitRepositoryError("SERVER_ERROR");
    }
  }

  return {
    getSource() {
      return "remote" as const;
    },

    listHabits() {
      return request<Habit[]>("/habits");
    },

    addHabit(name) {
      return request<Habit>("/habits", {
        method: "POST",
        body: JSON.stringify({ name }),
      });
    },

    renameHabit(habitId, name) {
      return request<Habit>(`/habits/${encodeURIComponent(habitId)}`, {
        method: "PATCH",
        body: JSON.stringify({ name }),
      });
    },

    removeHabit(habitId) {
      return request<void>(`/habits/${encodeURIComponent(habitId)}`, {
        method: "DELETE",
      });
    },

    async getCompletions(date) {
      const result = await request<CompletionsResponse>(
        `/completions?date=${encodeURIComponent(date)}`,
      );
      return result.completedHabitIds;
    },

    setCompletion(habitId, date, completed) {
      const completionPath = `/completions/${encodeURIComponent(date)}/${encodeURIComponent(habitId)}`;
      return request<void>(completionPath, {
        method: completed ? "PUT" : "DELETE",
      });
    },
  };
}
