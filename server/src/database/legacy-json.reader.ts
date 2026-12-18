import { existsSync, readFileSync } from "node:fs";
import { normalizeHabitName } from "../habits/habit-rules";
import type { Habit } from "../habits/habit.types";

export interface LegacyTrackerState {
  version: 1;
  habits: Habit[];
  completedByDate: Record<string, string[]>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

function parseLegacyState(value: unknown): LegacyTrackerState {
  if (!isRecord(value) || value.version !== 1) {
    throw new Error("旧 JSON 数据版本无效，无法导入 SQLite");
  }

  const habits = Array.isArray(value.habits)
    ? value.habits.filter(isHabit).map((habit) => ({
        ...habit,
        name: normalizeHabitName(habit.name),
      }))
    : [];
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

  return { version: 1, habits, completedByDate };
}

export function readLegacyJsonState(
  filePath: string,
): LegacyTrackerState | null {
  if (!existsSync(filePath)) {
    return null;
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(readFileSync(filePath, "utf8")) as unknown;
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`无法解析旧 JSON 数据文件：${detail}`);
  }

  return parseLegacyState(parsed);
}
