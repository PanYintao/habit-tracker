import { describe, expect, it, vi } from "vitest";
import { AuthClientError, createAuthClient } from "./authClient";

const user = { id: "user-1", email: "owner@example.com" };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("auth client", () => {
  it("returns null for an unauthenticated session check", async () => {
    const client = createAuthClient({
      baseUrl: "http://localhost:3000/api",
      fetchImpl: vi.fn<typeof fetch>().mockResolvedValue(
        jsonResponse(
          { error: { code: "UNAUTHENTICATED", message: "请先登录" } },
          401,
        ),
      ),
    });

    await expect(client.getCurrentUser()).resolves.toBeNull();
  });

  it("sends cookies and JSON credentials when logging in", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(user))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const client = createAuthClient({
      baseUrl: "http://localhost:3000/api",
      fetchImpl,
    });

    await expect(
      client.login("owner@example.com", "habit-pass-2026"),
    ).resolves.toEqual(user);
    await client.logout();

    expect(fetchImpl).toHaveBeenNthCalledWith(
      1,
      "http://localhost:3000/api/auth/login",
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        body: JSON.stringify({
          email: "owner@example.com",
          password: "habit-pass-2026",
        }),
      }),
    );
    expect(fetchImpl).toHaveBeenNthCalledWith(
      2,
      "http://localhost:3000/api/auth/logout",
      expect.objectContaining({
        method: "POST",
        credentials: "include",
      }),
    );
  });

  it("preserves server authentication error details", async () => {
    const client = createAuthClient({
      baseUrl: "http://localhost:3000/api",
      fetchImpl: vi.fn<typeof fetch>().mockResolvedValue(
        jsonResponse(
          {
            error: {
              code: "INVALID_CREDENTIALS",
              message: "邮箱或密码错误",
            },
          },
          401,
        ),
      ),
    });

    const error = await client
      .login("owner@example.com", "wrong-password")
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(AuthClientError);
    expect(error).toMatchObject({
      code: "INVALID_CREDENTIALS",
      message: "邮箱或密码错误",
      status: 401,
    });
  });
});
