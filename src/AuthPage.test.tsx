import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import AuthPage from "./AuthPage";

function renderAuthPage(
  mode: "login" | "register",
  onSubmit: (email: string, password: string) => Promise<{
    id: string;
    email: string;
  }>,
  onSuccess = vi.fn(),
) {
  return render(
    <MemoryRouter>
      <AuthPage mode={mode} onSubmit={onSubmit} onSuccess={onSuccess} />
    </MemoryRouter>,
  );
}

describe("AuthPage", () => {
  it("submits credentials and reports the authenticated user", async () => {
    const user = { id: "user-1", email: "owner@example.com" };
    const onSubmit = vi.fn().mockResolvedValue(user);
    const onSuccess = vi.fn();
    renderAuthPage("login", onSubmit, onSuccess);

    fireEvent.change(screen.getByLabelText("邮箱"), {
      target: { value: "owner@example.com" },
    });
    fireEvent.change(screen.getByLabelText("密码"), {
      target: { value: "habit-pass-2026" },
    });
    fireEvent.click(screen.getByRole("button", { name: "登录" }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        "owner@example.com",
        "habit-pass-2026",
      );
      expect(onSuccess).toHaveBeenCalledWith(user);
    });
  });

  it("checks password confirmation before registering", async () => {
    const onSubmit = vi.fn();
    renderAuthPage("register", onSubmit);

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
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
