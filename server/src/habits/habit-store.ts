import type { Habit } from "./habit.types";

export const HABIT_STORE = Symbol("HABIT_STORE");

export interface HabitStore {
  listHabits(): Promise<Habit[]>;
  insertHabit(habit: Habit, nameKey: string): Promise<Habit>;
  updateHabitName(
    habitId: string,
    name: string,
    nameKey: string,
  ): Promise<Habit | null>;
  deleteHabit(habitId: string): Promise<boolean>;
  getCompletions(date: string): Promise<string[]>;
  setCompletion(
    habitId: string,
    date: string,
    completed: boolean,
    changedAt: string,
  ): Promise<boolean>;
}
