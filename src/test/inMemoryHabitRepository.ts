import {
  HabitRepositoryError,
  type HabitRepository,
} from "../habitRepository";
import {
  getHabitNameFormatError,
  normalizeHabitName,
} from "../habitRules";
import type { Habit } from "../types";

function createHabitNameKey(name: string): string {
  return name.normalize("NFKC").toLocaleLowerCase();
}

export function createInMemoryHabitRepository(): HabitRepository {
  const habits: Habit[] = [];
  const completionsByDate = new Map<string, Set<string>>();

  function assertName(rawName: string, ignoredId?: string): string {
    const name = normalizeHabitName(rawName);

    if (getHabitNameFormatError(name)) {
      throw new HabitRepositoryError("INVALID_NAME");
    }

    const nameKey = createHabitNameKey(name);
    const duplicate = habits.some(
      (habit) =>
        habit.id !== ignoredId &&
        createHabitNameKey(habit.name) === nameKey,
    );

    if (duplicate) {
      throw new HabitRepositoryError("DUPLICATE_NAME");
    }

    return name;
  }

  return {
    async listHabits() {
      return habits.map((habit) => ({ ...habit }));
    },

    async addHabit(rawName) {
      const name = assertName(rawName);
      const habit: Habit = {
        id: globalThis.crypto.randomUUID(),
        name,
        createdAt: new Date().toISOString(),
      };
      habits.push(habit);
      return { ...habit };
    },

    async renameHabit(habitId, rawName) {
      const habit = habits.find((item) => item.id === habitId);

      if (!habit) {
        throw new HabitRepositoryError("NOT_FOUND");
      }

      const name = assertName(rawName, habitId);
      habit.name = name;
      return { ...habit };
    },

    async removeHabit(habitId) {
      const index = habits.findIndex((habit) => habit.id === habitId);

      if (index === -1) {
        throw new HabitRepositoryError("NOT_FOUND");
      }

      habits.splice(index, 1);
      completionsByDate.forEach((ids) => ids.delete(habitId));
    },

    async getCompletions(date) {
      return Array.from(completionsByDate.get(date) ?? []);
    },

    async setCompletion(habitId, date, completed) {
      if (!habits.some((habit) => habit.id === habitId)) {
        throw new HabitRepositoryError("NOT_FOUND");
      }

      const ids = completionsByDate.get(date) ?? new Set<string>();

      if (completed) {
        ids.add(habitId);
      } else {
        ids.delete(habitId);
      }

      if (ids.size === 0) {
        completionsByDate.delete(date);
      } else {
        completionsByDate.set(date, ids);
      }
    },
  };
}
