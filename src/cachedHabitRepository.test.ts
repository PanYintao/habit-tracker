import { describe, expect, it, vi } from "vitest";
import { createCachedHabitRepository } from "./cachedHabitRepository";
import {
  HabitRepositoryError,
  type HabitRepository,
} from "./habitRepository";
import type { Habit } from "./types";

const habit: Habit = {
  id: "habit-1",
  name: "喝水",
  createdAt: "2026-11-29T00:00:00.000Z",
};

function createRemoteRepository(): HabitRepository {
  return {
    listHabits: vi.fn(async () => [habit]),
    addHabit: vi.fn(async (name: string) => ({ ...habit, name })),
    renameHabit: vi.fn(async (_habitId: string, name: string) => ({
      ...habit,
      name,
    })),
    removeHabit: vi.fn(async () => undefined),
    getCompletions: vi.fn(async () => [habit.id]),
    setCompletion: vi.fn(async () => undefined),
  };
}

describe("cached habit repository", () => {
  it("serves the last successful snapshot when remote reads fail", async () => {
    const remote = createRemoteRepository();
    const repository = createCachedHabitRepository(remote, window.localStorage);

    await repository.listHabits();
    await repository.getCompletions("2026-11-29");
    expect(repository.getSource?.()).toBe("remote");

    vi.mocked(remote.listHabits).mockRejectedValue(
      new HabitRepositoryError("NETWORK_UNAVAILABLE"),
    );
    vi.mocked(remote.getCompletions).mockRejectedValue(
      new HabitRepositoryError("NETWORK_UNAVAILABLE"),
    );

    await expect(repository.listHabits()).resolves.toEqual([habit]);
    await expect(repository.getCompletions("2026-11-29")).resolves.toEqual([
      habit.id,
    ]);
    expect(repository.getSource?.()).toBe("cache");
  });

  it("does not silently persist writes locally when the API fails", async () => {
    const remote = createRemoteRepository();
    const repository = createCachedHabitRepository(remote, window.localStorage);
    await repository.listHabits();

    vi.mocked(remote.addHabit).mockRejectedValue(
      new HabitRepositoryError("NETWORK_UNAVAILABLE"),
    );

    await expect(repository.addHabit("运动")).rejects.toMatchObject({
      code: "NETWORK_UNAVAILABLE",
    });
    await expect(repository.listHabits()).resolves.toEqual([habit]);
  });

  it("isolates cached snapshots by user namespace", async () => {
    const firstRemote = createRemoteRepository();
    const firstUserRepository = createCachedHabitRepository(
      firstRemote,
      window.localStorage,
      "user-a",
    );
    await firstUserRepository.listHabits();

    const secondRemote = createRemoteRepository();
    vi.mocked(secondRemote.listHabits).mockRejectedValue(
      new HabitRepositoryError("NETWORK_UNAVAILABLE"),
    );
    const secondUserRepository = createCachedHabitRepository(
      secondRemote,
      window.localStorage,
      "user-b",
    );

    await expect(secondUserRepository.listHabits()).rejects.toMatchObject({
      code: "NETWORK_UNAVAILABLE",
    });
    await expect(
      createCachedHabitRepository(
        firstRemote,
        window.localStorage,
        "user-a",
      ).listHabits(),
    ).resolves.toEqual([habit]);
  });

  it("updates the cache after successful remote writes", async () => {
    const remote = createRemoteRepository();
    const repository = createCachedHabitRepository(remote, window.localStorage);
    await repository.listHabits();

    await repository.setCompletion(habit.id, "2026-11-29", true);

    vi.mocked(remote.listHabits).mockRejectedValue(
      new HabitRepositoryError("NETWORK_UNAVAILABLE"),
    );
    vi.mocked(remote.getCompletions).mockRejectedValue(
      new HabitRepositoryError("NETWORK_UNAVAILABLE"),
    );

    await expect(repository.getCompletions("2026-11-29")).resolves.toEqual([
      habit.id,
    ]);
  });
});
