import type { Habit } from "./types";

export type HabitRepositoryErrorCode =
  | "INVALID_NAME"
  | "DUPLICATE_NAME"
  | "NOT_FOUND"
  | "INVALID_DATE"
  | "VALIDATION_ERROR"
  | "NETWORK_UNAVAILABLE"
  | "SERVER_ERROR"
  | "STORAGE_UNAVAILABLE"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "RATE_LIMITED";

export type HabitRepositorySource = "local" | "remote" | "cache";

export class HabitRepositoryError extends Error {
  readonly code: HabitRepositoryErrorCode;

  constructor(code: HabitRepositoryErrorCode) {
    super(code);
    this.name = "HabitRepositoryError";
    this.code = code;
  }
}

export function isHabitRepositoryError(
  error: unknown,
): error is HabitRepositoryError {
  return error instanceof HabitRepositoryError;
}

export interface HabitRepository {
  listHabits(): Promise<Habit[]>;
  addHabit(name: string): Promise<Habit>;
  renameHabit(habitId: string, name: string): Promise<Habit>;
  removeHabit(habitId: string): Promise<void>;
  getCompletions(date: string): Promise<string[]>;
  setCompletion(
    habitId: string,
    date: string,
    completed: boolean,
  ): Promise<void>;
  getSource?(): HabitRepositorySource;
}
