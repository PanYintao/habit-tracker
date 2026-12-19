import type { Habit } from "./habit.types";

export const HABIT_STORE = Symbol("HABIT_STORE");

export interface HabitStore {
  listHabits(userId: string): Promise<Habit[]>;
  insertHabit(
    userId: string,
    habit: Habit,
    nameKey: string,
  ): Promise<Habit>;
  updateHabitName(
    userId: string,
    habitId: string,
    name: string,
    nameKey: string,
  ): Promise<Habit | null>;
  deleteHabit(userId: string, habitId: string): Promise<boolean>;
  getCompletions(userId: string, date: string): Promise<string[]>;
  setCompletion(
    userId: string,
    habitId: string,
    date: string,
    completed: boolean,
    changedAt: string,
  ): Promise<boolean>;
}
