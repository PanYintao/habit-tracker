import type { Habit, TrackerState } from "./types";

export const STORAGE_KEY = "habit-tracker:v1";

function createEmptyTrackerState(): TrackerState {
  return {
    version: 1,
    habits: [],
    completedByDate: {},
  };
}

export function getBrowserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isHabit(value: unknown): value is Habit {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.name === "string" &&
    value.name.trim().length > 0 &&
    typeof value.createdAt === "string"
  );
}

function sanitizeStoredState(value: unknown): TrackerState {
  if (!isRecord(value) || value.version !== 1) {
    return createEmptyTrackerState();
  }

  const habits = Array.isArray(value.habits)
    ? value.habits.filter(isHabit).map((habit) => ({
        id: habit.id,
        name: habit.name.trim(),
        createdAt: habit.createdAt,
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
        new Set(ids.filter((id): id is string => typeof id === "string" && knownHabitIds.has(id))),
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

export function loadTrackerState(storage: Storage | null = getBrowserStorage()): TrackerState {
  if (!storage) {
    return createEmptyTrackerState();
  }

  try {
    const rawState = storage.getItem(STORAGE_KEY);

    if (!rawState) {
      return createEmptyTrackerState();
    }

    return sanitizeStoredState(JSON.parse(rawState) as unknown);
  } catch {
    return createEmptyTrackerState();
  }
}

export function saveTrackerState(
  state: TrackerState,
  storage: Storage | null = getBrowserStorage(),
): boolean {
  if (!storage) {
    return false;
  }

  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
