import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { HabitStore, StoreMutationResult } from "./habit-store";
import type { Habit, TrackerState } from "./habit.types";

function createEmptyState(): TrackerState {
  return {
    version: 1,
    habits: [],
    completedByDate: {},
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === code
  );
}

function isHabit(value: unknown): value is Habit {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.name === "string" &&
    value.name.trim().length > 0 &&
    typeof value.createdAt === "string"
  );
}

function parseState(value: unknown): TrackerState {
  if (!isRecord(value) || value.version !== 1) {
    throw new Error("Invalid habit data file version");
  }

  const habits = Array.isArray(value.habits) ? value.habits.filter(isHabit) : [];
  const knownHabitIds = new Set(habits.map((habit) => habit.id));
  const completedByDate: Record<string, string[]> = {};

  if (isRecord(value.completedByDate)) {
    Object.entries(value.completedByDate).forEach(([date, ids]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Array.isArray(ids)) {
        return;
      }

      const validIds = Array.from(
        new Set(
          ids.filter(
            (id): id is string =>
              typeof id === "string" && knownHabitIds.has(id),
          ),
        ),
      );

      if (validIds.length > 0) {
        completedByDate[date] = validIds;
      }
    });
  }

  return {
    version: 1,
    habits,
    completedByDate,
  };
}

@Injectable()
export class JsonHabitStore implements HabitStore {
  private readonly filePath: string;
  private mutationQueue: Promise<void> = Promise.resolve();

  constructor() {
    const configuredPath = process.env.HABIT_DATA_FILE;
    this.filePath = configuredPath
      ? resolve(configuredPath)
      : resolve(process.cwd(), "data", "habits.json");
  }

  async read(): Promise<TrackerState> {
    await this.mutationQueue;
    return this.readFile();
  }

  update<T>(
    operation: (state: TrackerState) => StoreMutationResult<T>,
  ): Promise<T> {
    const task = this.mutationQueue.then(async () => {
      const currentState = await this.readFile();
      const { nextState, result } = operation(currentState);
      await this.writeFile(nextState);
      return result;
    });

    this.mutationQueue = task.then(
      () => undefined,
      () => undefined,
    );

    return task;
  }

  private async readFile(): Promise<TrackerState> {
    try {
      const fileContent = await readFile(this.filePath, "utf8");
      return parseState(JSON.parse(fileContent) as unknown);
    } catch (error: unknown) {
      if (hasErrorCode(error, "ENOENT")) {
        return createEmptyState();
      }

      throw error;
    }
  }

  private async writeFile(state: TrackerState): Promise<void> {
    const directory = dirname(this.filePath);
    const temporaryPath = `${this.filePath}.${process.pid}.${randomUUID()}.tmp`;

    await mkdir(directory, { recursive: true });

    try {
      await writeFile(temporaryPath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
      await rename(temporaryPath, this.filePath);
    } finally {
      await rm(temporaryPath, { force: true }).catch(() => undefined);
    }
  }
}

