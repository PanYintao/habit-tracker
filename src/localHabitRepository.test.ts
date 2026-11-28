import { describe, expect, it } from "vitest";
import { getLocalDateKey } from "./date";
import { createLocalHabitRepository } from "./localHabitRepository";
import { STORAGE_KEY } from "./storage";

describe("local habit repository", () => {
  it("starts empty and returns copies of stored habits", async () => {
    const repository = createLocalHabitRepository(window.localStorage);

    await expect(repository.listHabits()).resolves.toEqual([]);
    await expect(repository.getCompletions("2026-10-09")).resolves.toEqual([]);
  });

  it("creates identity and timestamps inside the repository", async () => {
    const repository = createLocalHabitRepository(window.localStorage);

    const habit = await repository.addHabit("  喝   水  ");

    expect(habit.name).toBe("喝 水");
    expect(habit.id).toBeTruthy();
    expect(Number.isNaN(Date.parse(habit.createdAt))).toBe(false);
    await expect(repository.listHabits()).resolves.toEqual([habit]);
  });

  it("rejects empty, too long, and duplicate names", async () => {
    const repository = createLocalHabitRepository(window.localStorage);
    await repository.addHabit("喝水");

    await expect(repository.addHabit("   ")).rejects.toMatchObject({
      code: "INVALID_NAME",
    });
    await expect(repository.addHabit("a".repeat(31))).rejects.toMatchObject({
      code: "INVALID_NAME",
    });
    await expect(repository.addHabit(" 喝水 ")).rejects.toMatchObject({
      code: "DUPLICATE_NAME",
    });
  });

  it("renames habits and rejects missing habits", async () => {
    const repository = createLocalHabitRepository(window.localStorage);
    const habit = await repository.addHabit("喝水");

    const renamed = await repository.renameHabit(habit.id, "早起喝水");

    expect(renamed).toMatchObject({ id: habit.id, name: "早起喝水" });
    await expect(
      repository.renameHabit("missing", "阅读"),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("removes habit completion records across all dates", async () => {
    const repository = createLocalHabitRepository(window.localStorage);
    const water = await repository.addHabit("喝水");
    const reading = await repository.addHabit("阅读");
    await repository.setCompletion(water.id, "2026-10-09", true);
    await repository.setCompletion(reading.id, "2026-10-09", true);

    await repository.removeHabit(water.id);

    await expect(repository.getCompletions("2026-10-09")).resolves.toEqual([
      reading.id,
    ]);
    await expect(repository.listHabits()).resolves.toEqual([reading]);
  });

  it("sets completion idempotently and keeps dates independent", async () => {
    const repository = createLocalHabitRepository(window.localStorage);
    const habit = await repository.addHabit("喝水");

    await repository.setCompletion(habit.id, "2026-10-09", true);
    await repository.setCompletion(habit.id, "2026-10-09", true);
    await repository.setCompletion(habit.id, "2026-10-10", true);

    await expect(repository.getCompletions("2026-10-09")).resolves.toEqual([
      habit.id,
    ]);
    await expect(repository.getCompletions("2026-10-10")).resolves.toEqual([
      habit.id,
    ]);

    await repository.setCompletion(habit.id, "2026-10-09", false);
    await expect(repository.getCompletions("2026-10-09")).resolves.toEqual([]);
    await expect(repository.getCompletions("2026-10-10")).resolves.toEqual([
      habit.id,
    ]);
  });

  it("persists state across repository instances", async () => {
    const firstRepository = createLocalHabitRepository(window.localStorage);
    const habit = await firstRepository.addHabit("阅读");
    await firstRepository.setCompletion(habit.id, "2026-10-09", true);

    const nextRepository = createLocalHabitRepository(window.localStorage);

    await expect(nextRepository.listHabits()).resolves.toEqual([habit]);
    await expect(nextRepository.getCompletions("2026-10-09")).resolves.toEqual([
      habit.id,
    ]);
  });

  it("serializes concurrent writes without losing habits", async () => {
    const repository = createLocalHabitRepository(window.localStorage);

    await Promise.all(
      ["喝水", "运动", "阅读", "早睡", "散步"].map((name) =>
        repository.addHabit(name),
      ),
    );

    await expect(repository.listHabits()).resolves.toHaveLength(5);
  });

  it("reports storage availability and invalid dates through typed errors", async () => {
    const repository = createLocalHabitRepository(null);

    await expect(repository.listHabits()).resolves.toEqual([]);
    await expect(repository.addHabit("喝水")).rejects.toMatchObject({
      code: "STORAGE_UNAVAILABLE",
    });

    const availableRepository = createLocalHabitRepository(window.localStorage);
    const habit = await availableRepository.addHabit("阅读");
    await expect(
      availableRepository.setCompletion(habit.id, "not-a-date", true),
    ).rejects.toMatchObject({ code: "INVALID_DATE" });
  });

  it("writes the versioned local storage shape", async () => {
    const repository = createLocalHabitRepository(window.localStorage);
    const habit = await repository.addHabit("喝水");
    await repository.setCompletion(habit.id, "2026-10-09", true);

    const storedState = JSON.parse(
      window.localStorage.getItem(STORAGE_KEY) ?? "{}",
    ) as {
      version?: number;
      habits?: unknown[];
      completedByDate?: Record<string, string[]>;
    };

    expect(storedState.version).toBe(1);
    expect(storedState.habits).toHaveLength(1);
    expect(storedState.completedByDate?.["2026-10-09"]).toEqual([habit.id]);
  });
});
