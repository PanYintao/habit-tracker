import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { HABIT_STORE, type HabitStore } from "./habit-store";
import {
  createHabitNameKey,
  getHabitNameLength,
  isValidDateKey,
  MAX_HABIT_NAME_LENGTH,
  normalizeHabitName,
} from "./habit-rules";
import { HabitDomainError, type Habit } from "./habit.types";

function assertValidName(name: string): void {
  if (!name || getHabitNameLength(name) > MAX_HABIT_NAME_LENGTH) {
    throw new HabitDomainError("INVALID_NAME");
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

  listHabits(userId: string): Promise<Habit[]> {
    return this.store.listHabits(userId);
  }

  addHabit(userId: string, rawName: string): Promise<Habit> {
    const name = normalizeHabitName(rawName);
    assertValidName(name);

    const habit: Habit = {
      id: randomUUID(),
      name,
      createdAt: new Date().toISOString(),
    };

    return this.store.insertHabit(
      userId,
      habit,
      createHabitNameKey(name),
    );
  }

  async renameHabit(
    userId: string,
    habitId: string,
    rawName: string,
  ): Promise<Habit> {
    const name = normalizeHabitName(rawName);
    assertValidName(name);

    const updatedHabit = await this.store.updateHabitName(
      userId,
      habitId,
      name,
      createHabitNameKey(name),
    );

    if (!updatedHabit) {
      throw new HabitDomainError("NOT_FOUND");
    }

    return updatedHabit;
  }

  async removeHabit(userId: string, habitId: string): Promise<void> {
    const removed = await this.store.deleteHabit(userId, habitId);

    if (!removed) {
      throw new HabitDomainError("NOT_FOUND");
    }
  }

  async getCompletions(userId: string, date: string): Promise<string[]> {
    assertValidDate(date);
    return this.store.getCompletions(userId, date);
  }

  async setCompletion(
    userId: string,
    habitId: string,
    date: string,
    completed: boolean,
  ): Promise<void> {
    assertValidDate(date);

    const updated = await this.store.setCompletion(
      userId,
      habitId,
      date,
      completed,
      new Date().toISOString(),
    );

    if (!updated) {
      throw new HabitDomainError("NOT_FOUND");
    }
  }
}
