import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { authClient, type AuthUser } from "./authClient";

type AuthStatus = "loading" | "anonymous" | "authenticated" | "error";

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  error: string;
  refresh: () => Promise<void>;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  markUnauthenticated: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setStatus("loading");
    setError("");

    try {
      const currentUser = await authClient.getCurrentUser();

      if (currentUser) {
        setUser(currentUser);
        setStatus("authenticated");
      } else {
        setUser(null);
        setStatus("anonymous");
      }
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "暂时无法检查登录状态",
      );
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(async (email: string, password: string) => {
    const authenticatedUser = await authClient.login(email, password);
    setUser(authenticatedUser);
    setStatus("authenticated");
    setError("");
    return authenticatedUser;
  }, []);

  const register = useCallback(async (email: string, password: string) => {
    const authenticatedUser = await authClient.register(email, password);
    setUser(authenticatedUser);
    setStatus("authenticated");
    setError("");
    return authenticatedUser;
  }, []);

  const logout = useCallback(async () => {
    await authClient.logout();
    setUser(null);
    setStatus("anonymous");
  }, []);

  const markUnauthenticated = useCallback(() => {
    setUser(null);
    setStatus("anonymous");
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      error,
      refresh,
      login,
      register,
      logout,
      markUnauthenticated,
    }),
    [status, user, error, refresh, login, register, logout, markUnauthenticated],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth 必须在 AuthProvider 内使用");
  }

  return context;
}
