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

  async listHabits(): Promise<Habit[]> {
    const rows = this.database.connection
      .prepare(
        "SELECT id, name, created_at FROM habits ORDER BY created_at ASC, id ASC",
      )
      .all() as unknown as HabitRow[];

    return rows.map(mapHabitRow);
  }

  async insertHabit(habit: Habit, nameKey: string): Promise<Habit> {
    try {
      this.database.connection
        .prepare(
          "INSERT INTO habits (id, name, name_key, created_at) VALUES (?, ?, ?, ?)",
        )
        .run(habit.id, habit.name, nameKey, habit.createdAt);
    } catch (error: unknown) {
      // 数据库唯一约束是重名判断的最终防线，应用层检查不能替代它。
      if (isUniqueConstraintError(error)) {
        throw new HabitDomainError("DUPLICATE_NAME");
      }

      throw error;
    }

    return { ...habit };
  }

  async updateHabitName(
    habitId: string,
    name: string,
    nameKey: string,
  ): Promise<Habit | null> {
    try {
      const row = this.database.connection
        .prepare(
          `UPDATE habits
           SET name = ?, name_key = ?
           WHERE id = ?
           RETURNING id, name, created_at`,
        )
        .get(name, nameKey, habitId) as unknown as HabitRow | undefined;

      return row ? mapHabitRow(row) : null;
    } catch (error: unknown) {
      if (isUniqueConstraintError(error)) {
        throw new HabitDomainError("DUPLICATE_NAME");
      }

      throw error;
    }
  }

  async deleteHabit(habitId: string): Promise<boolean> {
    // 完成记录通过外键 ON DELETE CASCADE 与习惯在同一条语句中原子删除。
    const deletedRow = this.database.connection
      .prepare("DELETE FROM habits WHERE id = ? RETURNING id")
      .get(habitId);

    return Boolean(deletedRow);
  }

  async getCompletions(date: string): Promise<string[]> {
    const rows = this.database.connection
      .prepare(
        `SELECT habit_id
         FROM completions
         WHERE date = ?
         ORDER BY completed_at ASC, habit_id ASC`,
      )
      .all(date) as unknown as CompletionRow[];

    return rows.map((row) => row.habit_id);
  }

  async setCompletion(
    habitId: string,
    date: string,
    completed: boolean,
    changedAt: string,
  ): Promise<boolean> {
    // 存在性检查与写入必须处于同一事务，避免并发删除习惯后留下孤儿记录。
    return this.database.transaction(() => {
      const habitExists = this.database.connection
        .prepare("SELECT 1 AS present FROM habits WHERE id = ?")
        .get(habitId);

      if (!habitExists) {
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
