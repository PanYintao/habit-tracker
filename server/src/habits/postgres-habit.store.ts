import { Injectable } from "@nestjs/common";
import type { QueryResultRow } from "pg";
import { PostgresDatabase } from "../database/postgres-database.service";
import type { HabitStore } from "./habit-store";
import { HabitDomainError, type Habit } from "./habit.types";

interface HabitRow extends QueryResultRow {
  id: string;
  name: string;
  created_at: Date | string;
}

interface CompletionRow extends QueryResultRow {
  habit_id: string;
}

function mapHabitRow(row: HabitRow): Habit {
  return {
    id: row.id,
    name: row.name,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}

@Injectable()
export class PostgresHabitStore implements HabitStore {
  constructor(private readonly database: PostgresDatabase) {}

  async listHabits(userId: string): Promise<Habit[]> {
    const result = await this.database.query<HabitRow>(
      `SELECT id, name, created_at
       FROM habits
       WHERE user_id = $1
       ORDER BY created_at ASC, id ASC`,
      [userId],
    );

    return result.rows.map(mapHabitRow);
  }

  async insertHabit(
    userId: string,
    habit: Habit,
    nameKey: string,
  ): Promise<Habit> {
    try {
      await this.database.query(
        `INSERT INTO habits (id, user_id, name, name_key, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [habit.id, userId, habit.name, nameKey, habit.createdAt],
      );
    } catch (error: unknown) {
      if (isUniqueConstraintError(error)) {
        throw new HabitDomainError("DUPLICATE_NAME");
      }

      throw error;
    }

    return { ...habit };
  }

  async updateHabitName(
    userId: string,
    habitId: string,
    name: string,
    nameKey: string,
  ): Promise<Habit | null> {
    try {
      const result = await this.database.query<HabitRow>(
        `UPDATE habits
         SET name = $1, name_key = $2
         WHERE id = $3 AND user_id = $4
         RETURNING id, name, created_at`,
        [name, nameKey, habitId, userId],
      );

      return result.rows[0] ? mapHabitRow(result.rows[0]) : null;
    } catch (error: unknown) {
      if (isUniqueConstraintError(error)) {
        throw new HabitDomainError("DUPLICATE_NAME");
      }

      throw error;
    }
  }

  async deleteHabit(userId: string, habitId: string): Promise<boolean> {
    const result = await this.database.query(
      "DELETE FROM habits WHERE id = $1 AND user_id = $2",
      [habitId, userId],
    );

    return (result.rowCount ?? 0) > 0;
  }

  async getCompletions(userId: string, date: string): Promise<string[]> {
    const result = await this.database.query<CompletionRow>(
      `SELECT c.habit_id
       FROM completions c
       JOIN habits h ON h.id = c.habit_id
       WHERE c.date = $1 AND h.user_id = $2
       ORDER BY c.completed_at ASC, c.habit_id ASC`,
      [date, userId],
    );

    return result.rows.map((row) => row.habit_id);
  }

  async setCompletion(
    userId: string,
    habitId: string,
    date: string,
    completed: boolean,
    changedAt: string,
  ): Promise<boolean> {
    return this.database.transaction(async (client) => {
      const ownershipResult = await client.query(
        "SELECT 1 FROM habits WHERE id = $1 AND user_id = $2",
        [habitId, userId],
      );

      if (!ownershipResult.rowCount) {
        return false;
      }

      if (completed) {
        await client.query(
          `INSERT INTO completions (habit_id, date, completed_at)
           VALUES ($1, $2, $3)
           ON CONFLICT (habit_id, date) DO NOTHING`,
          [habitId, date, changedAt],
        );
      } else {
        await client.query(
          "DELETE FROM completions WHERE habit_id = $1 AND date = $2",
          [habitId, date],
        );
      }

      return true;
    });
  }
}
