export const MAX_HABIT_NAME_LENGTH = 30;

export function normalizeHabitName(rawName: string): string {
  return rawName.trim().replace(/\s+/g, " ");
}

export function getHabitNameLength(name: string): number {
  return Array.from(name).length;
}

export function isValidDateKey(date: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(date);
}
