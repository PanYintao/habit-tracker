import {
  Injectable,
  Logger,
  type OnModuleDestroy,
} from "@nestjs/common";
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  DISABLED_PASSWORD_HASH,
  LEGACY_OWNER_EMAIL_KEY,
  LEGACY_OWNER_ID,
} from "../auth/auth.constants";
import { createHabitNameKey } from "../habits/habit-rules";
import { readLegacyJsonState } from "./legacy-json.reader";

const JSON_IMPORT_MARKER = "json_v1";

@Injectable()
export class SqliteDatabase implements OnModuleDestroy {
  readonly connection: DatabaseSync;
  private readonly logger = new Logger(SqliteDatabase.name);
  private readonly filePath: string;
  private closed = false;

  constructor() {
    const configuredPath = process.env.HABIT_DB_FILE;
    this.filePath =
      configuredPath === ":memory:"
        ? ":memory:"
        : configuredPath
          ? resolve(configuredPath)
          : resolve(__dirname, "..", "..", "data", "habits.sqlite");

    if (this.filePath !== ":memory:") {
      mkdirSync(dirname(this.filePath), { recursive: true });
    }

    this.connection = new DatabaseSync(this.filePath, {
      enableForeignKeyConstraints: true,
    });

    try {
      this.configureConnection();
      this.runMigrations();
      this.importLegacyJsonIfNeeded();
    } catch (error: unknown) {
      this.connection.close();
      throw error;
    }
  }

  onModuleDestroy(): void {
    if (!this.closed) {
      this.connection.close();
      this.closed = true;
    }
  }

  transaction<T>(operation: () => T): T {
    // IMMEDIATE 会在事务开始时就取得写锁，避免并发写入时出现先读后写冲突。
    this.connection.exec("BEGIN IMMEDIATE");

    try {
      const result = operation();
      this.connection.exec("COMMIT");
      return result;
    } catch (error: unknown) {
      try {
        this.connection.exec("ROLLBACK");
      } catch {
        // 保留原始业务错误，回滚失败不应覆盖它。
      }
      throw error;
    }
  }

  private configureConnection(): void {
    // 外键、WAL 和 busy_timeout 是每个 SQLite 连接都必须明确配置的运行参数。
    this.connection.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      PRAGMA synchronous = NORMAL;
    `);
  }

  private runMigrations(): void {
    this.connection.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      ) STRICT;
    `);

    const migrationsDirectory = join(__dirname, "migrations");
    const migrationFiles = readdirSync(migrationsDirectory)
      .filter((fileName) => /^\d+_.+\.sql$/.test(fileName))
      .sort();

    for (const fileName of migrationFiles) {
      const version = Number(fileName.split("_", 1)[0]);
      const alreadyApplied = this.connection
        .prepare("SELECT 1 AS present FROM schema_migrations WHERE version = ?")
        .get(version);

      if (alreadyApplied) {
        continue;
      }

      const sql = readFileSync(join(migrationsDirectory, fileName), "utf8");

      // 结构变更和迁移记录必须一起提交，失败时整个版本都会回滚。
      this.transaction(() => {
        this.connection.exec(sql);
        this.connection
          .prepare(
            "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
          )
          .run(version, fileName, new Date().toISOString());
      });
    }
  }

  private importLegacyJsonIfNeeded(): void {
    const alreadyImported = this.connection
      .prepare("SELECT 1 AS present FROM data_migrations WHERE name = ?")
      .get(JSON_IMPORT_MARKER);

    if (alreadyImported) {
      return;
    }

    const configuredJsonPath = process.env.HABIT_DATA_FILE;
    const jsonPath = configuredJsonPath
      ? resolve(configuredJsonPath)
      : resolve(__dirname, "..", "..", "data", "habits.json");
    const legacyState = readLegacyJsonState(jsonPath);

    if (!legacyState) {
      return;
    }

    const importedAt = new Date().toISOString();

    // 旧数据的习惯、完成记录和导入标记必须同成同败，避免下次启动重复导入。
    this.transaction(() => {
      const existingOwner = this.connection
        .prepare("SELECT 1 AS present FROM users WHERE id = ?")
        .get(LEGACY_OWNER_ID);

      if (!existingOwner) {
        // 新数据库先执行结构迁移、再导入旧 JSON，因此这里补建不可登录的占位用户。
        this.connection
          .prepare(
            `INSERT INTO users (id, email, email_key, password_hash, created_at)
             VALUES (?, ?, ?, ?, ?)`,
          )
          .run(
            LEGACY_OWNER_ID,
            LEGACY_OWNER_EMAIL_KEY,
            LEGACY_OWNER_EMAIL_KEY,
            DISABLED_PASSWORD_HASH,
            importedAt,
          );
      }

      const insertHabit = this.connection.prepare(
        `INSERT INTO habits (id, user_id, name, name_key, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      );
      const insertCompletion = this.connection.prepare(
        `INSERT INTO completions (habit_id, date, completed_at)
         VALUES (?, ?, ?)
         ON CONFLICT(habit_id, date) DO NOTHING`,
      );

      for (const habit of legacyState.habits) {
        insertHabit.run(
          habit.id,
          LEGACY_OWNER_ID,
          habit.name,
          createHabitNameKey(habit.name),
          habit.createdAt,
        );
      }

      let completionCount = 0;
      Object.entries(legacyState.completedByDate).forEach(([date, habitIds]) => {
        for (const habitId of habitIds) {
          // 旧格式没有记录完成时间，因此使用实际导入时间，不伪造历史时间。
          insertCompletion.run(habitId, date, importedAt);
          completionCount += 1;
        }
      });

      this.connection
        .prepare(
          "INSERT INTO data_migrations (name, applied_at) VALUES (?, ?)",
        )
        .run(JSON_IMPORT_MARKER, importedAt);

      this.logger.log(
        `已从旧 JSON 导入 ${legacyState.habits.length} 个习惯和 ${completionCount} 条完成记录`,
      );
    });
  }
}
