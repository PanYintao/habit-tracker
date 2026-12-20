import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import type { AuthUser } from "./authClient";

interface AuthPageProps {
  mode: "login" | "register";
  onSubmit: (email: string, password: string) => Promise<AuthUser>;
  onSuccess: (user: AuthUser) => void;
}

export default function AuthPage({
  mode,
  onSubmit,
  onSuccess,
}: AuthPageProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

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
      const user = await onSubmit(email, password);
      onSuccess(user);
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

        <nav className="auth-tabs" aria-label="登录或注册">
          <Link
            to="/login"
            className={mode === "login" ? "is-active" : ""}
            aria-current={mode === "login" ? "page" : undefined}
            onClick={() => setError("")}
          >
            登录
          </Link>
          <Link
            to="/register"
            className={mode === "register" ? "is-active" : ""}
            aria-current={mode === "register" ? "page" : undefined}
            onClick={() => setError("")}
          >
            注册
          </Link>
        </nav>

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
              placeholder={mode === "register" ? "至少 10 位" : "输入你的密码"}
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
