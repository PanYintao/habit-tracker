import { useEffect, useMemo, useState } from "react";
import App from "./App";
import AuthPage from "./AuthPage";
import { authClient, type AuthUser } from "./authClient";
import { createApiHabitRepository } from "./apiHabitRepository";
import { createCachedHabitRepository } from "./cachedHabitRepository";
import { getBrowserStorage } from "./storage";

type AuthState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "anonymous" }
  | { status: "authenticated"; user: AuthUser };

export default function AuthGate() {
  const [authState, setAuthState] = useState<AuthState>({ status: "loading" });

  const checkSession = async () => {
    setAuthState({ status: "loading" });

    try {
      const user = await authClient.getCurrentUser();
      setAuthState(
        user
          ? { status: "authenticated", user }
          : { status: "anonymous" },
      );
    } catch (error: unknown) {
      setAuthState({
        status: "error",
        message:
          error instanceof Error
            ? error.message
            : "暂时无法检查登录状态",
      });
    }
  };

  useEffect(() => {
    void checkSession();
  }, []);

  const authenticatedUserId =
    authState.status === "authenticated" ? authState.user.id : null;

  const repository = useMemo(() => {
    if (!authenticatedUserId) return null;

    return createCachedHabitRepository(
      createApiHabitRepository({
        onUnauthorized: () => setAuthState({ status: "anonymous" }),
      }),
      getBrowserStorage(),
      authenticatedUserId,
    );
  }, [authenticatedUserId]);

  if (authState.status === "loading") {
    return (
      <main className="auth-page auth-state-page" role="status">
        <span className="loading-spinner" aria-hidden="true" />
        <p>正在检查登录状态...</p>
      </main>
    );
  }

  if (authState.status === "error") {
    return (
      <main className="auth-page auth-state-page">
        <h1>暂时无法连接服务器</h1>
        <p>{authState.message}</p>
        <button type="button" className="retry-button" onClick={() => void checkSession()}>
          再试一次
        </button>
      </main>
    );
  }

  if (authState.status === "anonymous" || !repository) {
    return (
      <AuthPage
        onAuthenticated={(user) =>
          setAuthState({ status: "authenticated", user })
        }
      />
    );
  }

  return (
    <App
      repository={repository}
      currentUser={authState.user}
      onLogout={async () => {
        await authClient.logout();
        setAuthState({ status: "anonymous" });
      }}
    />
  );
}
