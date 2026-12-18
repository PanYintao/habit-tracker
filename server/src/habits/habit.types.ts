export interface Habit {
  id: string;
  name: string;
  createdAt: string;
}

export type HabitDomainErrorCode =
  | "INVALID_NAME"
  | "DUPLICATE_NAME"
  | "NOT_FOUND"
  | "INVALID_DATE";

export class HabitDomainError extends Error {
  constructor(readonly code: HabitDomainErrorCode) {
    super(code);
    this.name = "HabitDomainError";
  }
}
