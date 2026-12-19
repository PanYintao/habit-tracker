import { config } from "dotenv";
import { join, resolve } from "node:path";
import { runMigrations } from "./migration-runner";

async function main(): Promise<void> {
  const serverRoot = resolve(__dirname, "..", "..");
  config({ path: join(serverRoot, ".env.local"), quiet: true });
  config({ path: join(serverRoot, ".env"), quiet: true });

  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error("DATABASE_URL 未配置");
  }

  const applied = await runMigrations(databaseUrl);
  console.log(
    applied.length > 0
      ? `已执行迁移：${applied.join(", ")}`
      : "数据库结构已是最新",
  );
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
