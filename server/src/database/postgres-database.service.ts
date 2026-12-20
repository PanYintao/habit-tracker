import { Injectable, Logger, type OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from "pg";

function shouldUseSsl(value: string | undefined): false | { rejectUnauthorized: boolean } {
  if (!value || value === "false") return false;
  if (value === "no-verify") return { rejectUnauthorized: false };
  return { rejectUnauthorized: true };
}

@Injectable()
export class PostgresDatabase implements OnModuleDestroy {
  private readonly logger = new Logger(PostgresDatabase.name);
  private readonly slowQueryThresholdMs: number;
  readonly pool: Pool;

  constructor(configService: ConfigService) {
    const connectionString = configService.getOrThrow<string>("DATABASE_URL");
    this.slowQueryThresholdMs = Number(
      configService.get<string>("SLOW_QUERY_MS") ?? 200,
    );

    this.pool = new Pool({
      connectionString,
      ssl: shouldUseSsl(configService.get<string>("DATABASE_SSL")),
      max: Number(configService.get<string>("DATABASE_POOL_MAX") ?? 10),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });

    this.pool.on("error", (error) => {
      this.logger.error("PostgreSQL 空闲连接发生错误", error.stack);
    });
  }

  async query<T extends QueryResultRow>(
    text: string,
    values: unknown[] = [],
  ): Promise<QueryResult<T>> {
    const startedAt = performance.now();

    try {
      return await this.pool.query<T>(text, values);
    } finally {
      this.logSlowQuery(text, performance.now() - startedAt);
    }
  }

  async transaction<T>(
    operation: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    const startedAt = performance.now();

    try {
      await client.query("BEGIN");
      const result = await operation(client);
      await client.query("COMMIT");
      return result;
    } catch (error: unknown) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
      const durationMs = Math.round(performance.now() - startedAt);

      if (durationMs >= this.slowQueryThresholdMs) {
        this.logger.warn(
          JSON.stringify({ event: "slow_transaction", durationMs }),
        );
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  private logSlowQuery(sql: string, durationMs: number): void {
    if (durationMs < this.slowQueryThresholdMs) return;

    const normalizedSql = sql.replace(/\s+/g, " ").trim().slice(0, 240);
    this.logger.warn(
      JSON.stringify({
        event: "slow_query",
        durationMs: Math.round(durationMs),
        sql: normalizedSql,
      }),
    );
  }
}
