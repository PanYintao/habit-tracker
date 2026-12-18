import { Inject, Injectable } from "@nestjs/common";
import { HABIT_STORE, type HabitStore } from "./habit-store";
import {
  getHabitNameLength,
  isValidDateKey,
  MAX_HABIT_NAME_LENGTH,
  normalizeHabitName,
} from "./habit-rules";
import {
  HabitDomainError,
  type Habit,
  type TrackerState,
} from "./habit.types";
import { randomUUID } from "node:crypto";

function assertValidName(name: string, habits: Habit[], ignoredId?: string): void {
  if (!name || getHabitNameLength(name) > MAX_HABIT_NAME_LENGTH) {
    throw new HabitDomainError("INVALID_NAME");
  }

  const duplicate = habits.some(
    (habit) =>
      habit.id !== ignoredId &&
      habit.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
  );

  if (duplicate) {
    throw new HabitDomainError("DUPLICATE_NAME");
  }
}

function assertValidDate(date: string): void {
  if (!isValidDateKey(date)) {
    throw new HabitDomainError("INVALID_DATE");
  }
}

@Injectable()
export class HabitsService {
  constructor(@Inject(HABIT_STORE) private readonly store: HabitStore) {}

  listHabits(): Promise<Habit[]> {
    return this.store.read().then((state) =>
      state.habits.map((habit) => ({ ...habit })),
    );
  }

  addHabit(rawName: string): Promise<Habit> {
    return this.store.update((state) => {
      const name = normalizeHabitName(rawName);
      assertValidName(name, state.habits);

      const habit: Habit = {
        id: randomUUID(),
        name,
        createdAt: new Date().toISOString(),
      };

      return {
        nextState: {
          ...state,
          habits: [...state.habits, habit],
        },
        result: { ...habit },
      };
    });
  }

  renameHabit(habitId: string, rawName: string): Promise<Habit> {
    return this.store.update((state) => {
      const existingHabit = state.habits.find((habit) => habit.id === habitId);

      if (!existingHabit) {
        throw new HabitDomainError("NOT_FOUND");
      }

      const name = normalizeHabitName(rawName);
      assertValidName(name, state.habits, habitId);

      const updatedHabit: Habit = { ...existingHabit, name };

      return {
        nextState: {
          ...state,
          habits: state.habits.map((habit) =>
            habit.id === habitId ? updatedHabit : habit,
          ),
        },
        result: { ...updatedHabit },
      };
    });
  }

  removeHabit(habitId: string): Promise<void> {
    return this.store.update((state) => {
      if (!state.habits.some((habit) => habit.id === habitId)) {
        throw new HabitDomainError("NOT_FOUND");
      }

      const completedByDate = Object.fromEntries(
        Object.entries(state.completedByDate)
          .map(
            ([date, ids]) =>
              [date, ids.filter((id) => id !== habitId)] as const,
          )
          .filter(([, ids]) => ids.length > 0),
      );

      return {
        nextState: {
          ...state,
          habits: state.habits.filter((habit) => habit.id !== habitId),
          completedByDate,
        },
        result: undefined,
      };
    });
  }

  async getCompletions(date: string): Promise<string[]> {
    assertValidDate(date);
    const state = await this.store.read();
    const knownHabitIds = new Set(state.habits.map((habit) => habit.id));

    return (state.completedByDate[date] ?? []).filter((id) =>
      knownHabitIds.has(id),
    );
  }

  setCompletion(
    habitId: string,
    date: string,
    completed: boolean,
  ): Promise<void> {
    return this.store.update((state) => {
      assertValidDate(date);

      if (!state.habits.some((habit) => habit.id === habitId)) {
        throw new HabitDomainError("NOT_FOUND");
      }

      const currentIds = new Set(state.completedByDate[date] ?? []);

      if (completed) {
        currentIds.add(habitId);
      } else {
        currentIds.delete(habitId);
      }

      const completedByDate = { ...state.completedByDate };

      if (currentIds.size === 0) {
        delete completedByDate[date];
      } else {
        completedByDate[date] = Array.from(currentIds);
      }

      const nextState: TrackerState = {
        ...state,
        completedByDate,
      };

      return { nextState, result: undefined };
    });
  }
}
