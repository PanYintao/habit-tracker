import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";

const MIGRATION_LOCK_ID = 7_102_026;

export async function runMigrations(
  connectionString: string,
  migrationsDirectory = join(__dirname, "postgres-migrations"),
): Promise<string[]> {
  const client = new Client({ connectionString });
  await client.connect();

  try {
    // 咨询锁保证多个发布实例同时启动时也只有一个进程执行迁移。
    await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_ID]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const files = readdirSync(migrationsDirectory)
      .filter((fileName) => /^\d+_.+\.sql$/.test(fileName))
      .sort();
    const appliedRows = await client.query<{ version: string }>(
      "SELECT version FROM schema_migrations",
    );
    const appliedVersions = new Set(appliedRows.rows.map((row) => row.version));
    const newlyApplied: string[] = [];

    for (const fileName of files) {
      const version = fileName.split("_", 1)[0];

      if (appliedVersions.has(version)) {
        continue;
      }

      const sql = readFileSync(join(migrationsDirectory, fileName), "utf8");

      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations (version, name) VALUES ($1, $2)",
          [version, fileName],
        );
        await client.query("COMMIT");
        newlyApplied.push(fileName);
      } catch (error: unknown) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      }
    }

    return newlyApplied;
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_ID]).catch(() => undefined);
    await client.end();
  }
}
