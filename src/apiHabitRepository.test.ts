import { describe, expect, it, vi } from "vitest";
import { createApiHabitRepository } from "./apiHabitRepository";
import { HabitRepositoryError } from "./habitRepository";
import type { Habit } from "./types";

const habit: Habit = {
  id: "habit-1",
  name: "喝水",
  createdAt: "2026-11-29T00:00:00.000Z",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("api habit repository", () => {
  it("loads habits and parses completion responses", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse([habit]))
      .mockResolvedValueOnce(
        jsonResponse({
          date: "2026-11-29",
          completedHabitIds: [habit.id],
        }),
      );

    const repository = createApiHabitRepository({
      baseUrl: "http://localhost:3000/api/",
      fetchImpl,
    });

    await expect(repository.listHabits()).resolves.toEqual([habit]);
    await expect(repository.getCompletions("2026-11-29")).resolves.toEqual([
      habit.id,
    ]);

    expect(fetchImpl).toHaveBeenNthCalledWith(
      1,
      "http://localhost:3000/api/habits",
      expect.objectContaining({
        credentials: "include",
        headers: expect.objectContaining({
          "Content-Type": "application/json",
        }),
      }),
    );
    expect(fetchImpl).toHaveBeenNthCalledWith(
      2,
      "http://localhost:3000/api/completions?date=2026-11-29",
      expect.any(Object),
    );
  });

  it("maps repository writes to the REST API", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(habit, 201))
      .mockResolvedValueOnce(jsonResponse({ ...habit, name: "早起喝水" }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const repository = createApiHabitRepository({
      baseUrl: "http://localhost:3000/api",
      fetchImpl,
    });

    await repository.addHabit("喝水");
    await repository.renameHabit(habit.id, "早起喝水");
    await repository.removeHabit(habit.id);
    await repository.setCompletion(habit.id, "2026-11-29", true);
    await repository.setCompletion(habit.id, "2026-11-29", false);

    expect(fetchImpl.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
      ["http://localhost:3000/api/habits", "POST"],
      ["http://localhost:3000/api/habits/habit-1", "PATCH"],
      ["http://localhost:3000/api/habits/habit-1", "DELETE"],
      ["http://localhost:3000/api/completions/2026-11-29/habit-1", "PUT"],
      ["http://localhost:3000/api/completions/2026-11-29/habit-1", "DELETE"],
    ]);
  });

  it("maps API and network failures to typed repository errors", async () => {
    const onUnauthorized = vi.fn();
    const unauthorizedRepository = createApiHabitRepository({
      baseUrl: "http://localhost:3000/api",
      fetchImpl: vi.fn<typeof fetch>().mockResolvedValue(
        jsonResponse(
          {
            error: {
              code: "UNAUTHENTICATED",
              message: "请先登录",
            },
          },
          401,
        ),
      ),
      onUnauthorized,
    });

    await expect(unauthorizedRepository.listHabits()).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
    expect(onUnauthorized).toHaveBeenCalledOnce();
    const duplicateFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(
          {
            error: {
              code: "DUPLICATE_NAME",
              message: "这个习惯已经存在",
            },
          },
          409,
        ),
      );

    const duplicateRepository = createApiHabitRepository({
      baseUrl: "http://localhost:3000/api",
      fetchImpl: duplicateFetch,
    });

    await expect(duplicateRepository.addHabit("喝水")).rejects.toMatchObject({
      code: "DUPLICATE_NAME",
    });

    const networkRepository = createApiHabitRepository({
      baseUrl: "http://localhost:3000/api",
      fetchImpl: vi.fn<typeof fetch>().mockRejectedValue(new TypeError("offline")),
    });

    const error = await networkRepository.listHabits().catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(HabitRepositoryError);
    expect(error).toMatchObject({ code: "NETWORK_UNAVAILABLE" });
  });
});
