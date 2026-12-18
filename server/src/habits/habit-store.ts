import type { TrackerState } from "./habit.types";

export const HABIT_STORE = Symbol("HABIT_STORE");

export interface StoreMutationResult<T> {
  nextState: TrackerState;
  result: T;
}

export interface HabitStore {
  read(): Promise<TrackerState>;
  update<T>(
    operation: (state: TrackerState) => StoreMutationResult<T>,
  ): Promise<T>;
}
