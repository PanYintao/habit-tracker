import { useState, type FormEvent } from "react";
import { authClient, type AuthUser } from "./authClient";

interface AuthPageProps {
  onAuthenticated: (user: AuthUser) => void;
}

type AuthMode = "login" | "register";

export default function AuthPage({ onAuthenticated }: AuthPageProps) {
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError("");
    setConfirmPassword("");
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    if (mode === "register" && password !== confirmPassword) {
      setError("两次输入的密码不一致");
      return;
    }

    setIsSubmitting(true);
    setError("");

    try {
      const user =
        mode === "login"
          ? await authClient.login(email, password)
          : await authClient.register(email, password);
      onAuthenticated(user);
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "请求没有完成，请稍后再试",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand">
          <span className="auth-brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="m5 12 4.2 4.2L19 6.5" />
            </svg>
          </span>
          <div>
            <p className="eyebrow">MY HABITS</p>
            <p className="brand-name">今日习惯</p>
          </div>
        </div>

        <div className="auth-heading">
          <p className="section-kicker">
            {mode === "login" ? "WELCOME BACK" : "START TODAY"}
          </p>
          <h1 id="auth-title">
            {mode === "login" ? "欢迎回来" : "创建你的账号"}
          </h1>
          <p>
            {mode === "login"
              ? "登录后继续记录今天的每一个小坚持。"
              : "账号创建后，你的习惯会安全地保存在服务器中。"}
          </p>
        </div>

        <div className="auth-tabs" role="tablist" aria-label="登录或注册">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            className={mode === "login" ? "is-active" : ""}
            onClick={() => switchMode("login")}
          >
            登录
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "register"}
            className={mode === "register" ? "is-active" : ""}
            onClick={() => switchMode("register")}
          >
            注册
          </button>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="auth-field">
            <span>邮箱</span>
            <input
              type="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (error) setError("");
              }}
              placeholder="name@example.com"
              autoComplete="email"
              required
              disabled={isSubmitting}
            />
          </label>

          <label className="auth-field">
            <span>密码</span>
            <input
              type="password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (error) setError("");
              }}
              placeholder={
                mode === "register" ? "至少 10 位" : "输入你的密码"
              }
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              minLength={mode === "register" ? 10 : 1}
              maxLength={128}
              required
              disabled={isSubmitting}
            />
          </label>

          {mode === "register" && (
            <label className="auth-field">
              <span>确认密码</span>
              <input
                type="password"
                value={confirmPassword}
                onChange={(event) => {
                  setConfirmPassword(event.target.value);
                  if (error) setError("");
                }}
                placeholder="再输入一次密码"
                autoComplete="new-password"
                minLength={10}
                maxLength={128}
                required
                disabled={isSubmitting}
              />
            </label>
          )}

          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}

          <button className="auth-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting
              ? "请稍候..."
              : mode === "login"
                ? "登录"
                : "创建账号"}
          </button>
        </form>

        <p className="auth-privacy">
          登录状态保存在安全的 HttpOnly Cookie 中，不会存入浏览器本地存储。
        </p>
      </section>
    </main>
  );
}
