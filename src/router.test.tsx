import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AuthProvider } from "./AuthContext";
import { authClient } from "./authClient";
import { AppRoutes } from "./router";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("应用路由", () => {
  it("未登录访问主页时跳转到登录页", async () => {
    vi.spyOn(authClient, "getCurrentUser").mockResolvedValue(null);
    renderAt("/");

    expect(
      await screen.findByRole("heading", { name: "欢迎回来" }),
    ).toBeInTheDocument();
  });

  it("已登录时进入主页并显示当前账号", async () => {
    vi.spyOn(authClient, "getCurrentUser").mockResolvedValue({
      id: "user-1",
      email: "owner@example.com",
    });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);

      if (url.endsWith("/habits")) {
        return new Response(
          JSON.stringify([
            {
              id: "habit-1",
              name: "喝水",
              createdAt: "2026-12-20T00:00:00.000Z",
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      const date = new URL(url).searchParams.get("date") ?? "2026-12-20";
      return new Response(
        JSON.stringify({ date, completedHabitIds: [] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    renderAt("/");

    expect(
      await screen.findByRole("button", { name: "标记完成：喝水" }),
    ).toBeInTheDocument();
    expect(screen.getByText("owner@example.com")).toBeInTheDocument();
  });

  it("未知路径显示 404 页面", async () => {
    vi.spyOn(authClient, "getCurrentUser").mockResolvedValue(null);
    renderAt("/not-a-real-page");

    expect(
      await screen.findByRole("heading", { name: "这个页面不存在" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "返回首页" }),
    ).toHaveAttribute("href", "/login");
  });
});
