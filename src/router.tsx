import { useMemo } from "react";
import {
  Link,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import App from "./App";
import AuthPage from "./AuthPage";
import { useAuth } from "./AuthContext";
import { createApiHabitRepository } from "./apiHabitRepository";

function AuthStatusScreen({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <main className="auth-page auth-state-page">
      <h1>{title}</h1>
      <p>{message}</p>
      <button type="button" className="retry-button" onClick={onRetry}>
        再试一次
      </button>
    </main>
  );
}

function PublicOnlyRoute() {
  const auth = useAuth();

  if (auth.status === "loading") {
    return (
      <main className="auth-page auth-state-page" role="status">
        <span className="loading-spinner" aria-hidden="true" />
        <p>正在检查登录状态...</p>
      </main>
    );
  }

  if (auth.status === "error") {
    return (
      <AuthStatusScreen
        title="暂时无法连接服务器"
        message={auth.error}
        onRetry={() => void auth.refresh()}
      />
    );
  }

  if (auth.status === "authenticated") {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}

function ProtectedRoute() {
  const auth = useAuth();
  const location = useLocation();

  if (auth.status === "loading") {
    return (
      <main className="auth-page auth-state-page" role="status">
        <span className="loading-spinner" aria-hidden="true" />
        <p>正在检查登录状态...</p>
      </main>
    );
  }

  if (auth.status === "error") {
    return (
      <AuthStatusScreen
        title="暂时无法连接服务器"
        message={auth.error}
        onRetry={() => void auth.refresh()}
      />
    );
  }

  if (auth.status !== "authenticated") {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  return <Outlet />;
}

function usePostLoginDestination(): string {
  const location = useLocation();
  const state = location.state as { from?: unknown } | null;
  return typeof state?.from === "string" && state.from.startsWith("/")
    ? state.from
    : "/";
}

function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const destination = usePostLoginDestination();

  return (
    <AuthPage
      mode="login"
      onSubmit={auth.login}
      onSuccess={() => navigate(destination, { replace: true })}
    />
  );
}

function RegisterPage() {
  const auth = useAuth();
  const navigate = useNavigate();

  return (
    <AuthPage
      mode="register"
      onSubmit={auth.register}
      onSuccess={() => navigate("/", { replace: true })}
    />
  );
}

function HabitWorkspace() {
  const auth = useAuth();
  const repository = useMemo(
    () =>
      createApiHabitRepository({
        onUnauthorized: auth.markUnauthenticated,
      }),
    [auth.markUnauthenticated],
  );

  if (!auth.user) {
    return null;
  }

  return (
    <App
      repository={repository}
      currentUser={auth.user}
      onLogout={auth.logout}
    />
  );
}

function NotFoundPage() {
  const auth = useAuth();
  const destination = auth.user ? "/" : "/login";

  return (
    <main className="auth-page auth-state-page">
      <p className="section-kicker">404</p>
      <h1>这个页面不存在</h1>
      <p>链接可能已经失效，回到熟悉的地方继续打卡吧。</p>
      <Link className="retry-button not-found-link" to={destination}>
        返回首页
      </Link>
    </main>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<HabitWorkspace />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
