import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AuthPage from "./AuthPage";
import { authClient } from "./authClient";

describe("AuthPage", () => {
  it("logs in and reports the authenticated user", async () => {
    const loginSpy = vi.spyOn(authClient, "login").mockResolvedValue({
      id: "user-1",
      email: "owner@example.com",
    });
    const onAuthenticated = vi.fn();
    render(<AuthPage onAuthenticated={onAuthenticated} />);

    fireEvent.change(screen.getByLabelText("邮箱"), {
      target: { value: "owner@example.com" },
    });
    fireEvent.change(screen.getByLabelText("密码"), {
      target: { value: "habit-pass-2026" },
    });
    fireEvent.click(screen.getByRole("button", { name: "登录" }));

    await waitFor(() => {
      expect(loginSpy).toHaveBeenCalledWith(
        "owner@example.com",
        "habit-pass-2026",
      );
      expect(onAuthenticated).toHaveBeenCalledWith({
        id: "user-1",
        email: "owner@example.com",
      });
    });
  });

  it("checks password confirmation before registering", async () => {
    const registerSpy = vi.spyOn(authClient, "register");
    render(<AuthPage onAuthenticated={vi.fn()} />);

    fireEvent.click(screen.getByRole("tab", { name: "注册" }));
    fireEvent.change(screen.getByLabelText("邮箱"), {
      target: { value: "new@example.com" },
    });
    fireEvent.change(screen.getByLabelText("密码"), {
      target: { value: "habit-pass-2026" },
    });
    fireEvent.change(screen.getByLabelText("确认密码"), {
      target: { value: "different-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "创建账号" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "两次输入的密码不一致",
    );
    expect(registerSpy).not.toHaveBeenCalled();
  });
});
