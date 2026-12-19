import { Injectable } from "@nestjs/common";
import { SqliteDatabase } from "../database/sqlite-database.service";
import type { HabitStore } from "./habit-store";
import { HabitDomainError, type Habit } from "./habit.types";

interface HabitRow {
  id: string;
  name: string;
  created_at: string;
}

interface CompletionRow {
  habit_id: string;
}

function mapHabitRow(row: HabitRow): Habit {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
  };
}

function isUniqueConstraintError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("errcode" in error)) {
    return false;
  }

  const errcode = (error as { errcode?: unknown }).errcode;

  // 2067 是 UNIQUE 约束冲突，1555 是主键冲突。
  return errcode === 2067 || errcode === 1555;
}

@Injectable()
export class SqliteHabitStore implements HabitStore {
  constructor(private readonly database: SqliteDatabase) {}

  async listHabits(userId: string): Promise<Habit[]> {
    const rows = this.database.connection
      .prepare(
        `SELECT id, name, created_at
         FROM habits
         WHERE user_id = ?
         ORDER BY created_at ASC, id ASC`,
      )
      .all(userId) as unknown as HabitRow[];

    return rows.map(mapHabitRow);
  }

  async insertHabit(
    userId: string,
    habit: Habit,
    nameKey: string,
  ): Promise<Habit> {
    try {
      this.database.connection
        .prepare(
          `INSERT INTO habits (id, user_id, name, name_key, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(habit.id, userId, habit.name, nameKey, habit.createdAt);
    } catch (error: unknown) {
      // 唯一约束按 (user_id, name_key) 生效，不同用户可拥有同名习惯。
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
      const row = this.database.connection
        .prepare(
          `UPDATE habits
           SET name = ?, name_key = ?
           WHERE id = ? AND user_id = ?
           RETURNING id, name, created_at`,
        )
        .get(name, nameKey, habitId, userId) as unknown as
        | HabitRow
        | undefined;

      return row ? mapHabitRow(row) : null;
    } catch (error: unknown) {
      if (isUniqueConstraintError(error)) {
        throw new HabitDomainError("DUPLICATE_NAME");
      }

      throw error;
    }
  }

  async deleteHabit(userId: string, habitId: string): Promise<boolean> {
    // 归属条件放在同一条 DELETE 中，无法借 ID 删除其他用户的习惯。
    const deletedRow = this.database.connection
      .prepare(
        "DELETE FROM habits WHERE id = ? AND user_id = ? RETURNING id",
      )
      .get(habitId, userId);

    return Boolean(deletedRow);
  }

  async getCompletions(userId: string, date: string): Promise<string[]> {
    // 完成记录不重复存 user_id，而是通过所属习惯统一做用户隔离。
    const rows = this.database.connection
      .prepare(
        `SELECT c.habit_id
         FROM completions c
         JOIN habits h ON h.id = c.habit_id
         WHERE c.date = ? AND h.user_id = ?
         ORDER BY c.completed_at ASC, c.habit_id ASC`,
      )
      .all(date, userId) as unknown as CompletionRow[];

    return rows.map((row) => row.habit_id);
  }

  async setCompletion(
    userId: string,
    habitId: string,
    date: string,
    completed: boolean,
    changedAt: string,
  ): Promise<boolean> {
    // 存在性与归属检查、完成写入处于同一事务，避免越权和孤儿数据。
    return this.database.transaction(() => {
      const ownedHabit = this.database.connection
        .prepare(
          "SELECT 1 AS present FROM habits WHERE id = ? AND user_id = ?",
        )
        .get(habitId, userId);

      if (!ownedHabit) {
        return false;
      }

      if (completed) {
        // 重复打卡是幂等操作：保留第一次完成时间，不产生重复行。
        this.database.connection
          .prepare(
            `INSERT INTO completions (habit_id, date, completed_at)
             VALUES (?, ?, ?)
             ON CONFLICT(habit_id, date) DO NOTHING`,
          )
          .run(habitId, date, changedAt);
      } else {
        this.database.connection
          .prepare("DELETE FROM completions WHERE habit_id = ? AND date = ?")
          .run(habitId, date);
      }

      return true;
    });
  }
}
