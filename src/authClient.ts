export interface AuthUser {
  id: string;
  email: string;
}

export class AuthClientError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "AuthClientError";
  }
}

interface AuthClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

interface ApiErrorPayload {
  error?: {
    code?: unknown;
    message?: unknown;
  };
}

export function createAuthClient({
  baseUrl = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000/api",
  fetchImpl = globalThis.fetch.bind(globalThis),
}: AuthClientOptions = {}) {
  const normalizedBaseUrl = baseUrl.replace(/\/$/, "");

  async function request<T>(
    path: string,
    init: RequestInit = {},
  ): Promise<T> {
    let response: Response;

    try {
      response = await fetchImpl(`${normalizedBaseUrl}${path}`, {
        ...init,
        credentials: "include",
        headers: init.body
          ? { "Content-Type": "application/json", ...init.headers }
          : init.headers,
      });
    } catch {
      throw new AuthClientError(
        "NETWORK_UNAVAILABLE",
        "无法连接服务器，请确认后端已经启动",
        0,
      );
    }

    if (!response.ok) {
      let payload: ApiErrorPayload = {};

      try {
        payload = (await response.json()) as ApiErrorPayload;
      } catch {
        // 非 JSON 错误响应使用通用提示。
      }

      const code =
        typeof payload.error?.code === "string"
          ? payload.error.code
          : "HTTP_ERROR";
      const message =
        typeof payload.error?.message === "string"
          ? payload.error.message
          : "请求没有完成，请稍后再试";

      throw new AuthClientError(code, message, response.status);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return (await response.json()) as T;
  }

  return {
    async getCurrentUser(): Promise<AuthUser | null> {
      try {
        return await request<AuthUser>("/auth/me");
      } catch (error: unknown) {
        if (error instanceof AuthClientError && error.status === 401) {
          return null;
        }
        throw error;
      }
    },

    register(email: string, password: string): Promise<AuthUser> {
      return request<AuthUser>("/auth/register", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
    },

    login(email: string, password: string): Promise<AuthUser> {
      return request<AuthUser>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
    },

    async logout(): Promise<void> {
      await request<void>("/auth/logout", { method: "POST" });
    },
  };
}

export const authClient = createAuthClient();
