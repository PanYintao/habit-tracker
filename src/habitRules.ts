export const MAX_HABIT_NAME_LENGTH = 30;

export function normalizeHabitName(rawName: string): string {
  return rawName.trim().replace(/\s+/g, " ");
}

export function getHabitNameLength(name: string): number {
  return Array.from(name).length;
}

export function getHabitNameFormatError(name: string): string | null {
  if (!name) {
    return "先写下一个想坚持的习惯吧";
  }

  if (getHabitNameLength(name) > MAX_HABIT_NAME_LENGTH) {
    return `习惯名称不要超过 ${MAX_HABIT_NAME_LENGTH} 个字`;
  }

  return null;
}
