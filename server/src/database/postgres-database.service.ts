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
  readonly pool: Pool;

  constructor(configService: ConfigService) {
    const connectionString = configService.getOrThrow<string>("DATABASE_URL");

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

  query<T extends QueryResultRow>(
    text: string,
    values: unknown[] = [],
  ): Promise<QueryResult<T>> {
    return this.pool.query<T>(text, values);
  }

  async transaction<T>(
    operation: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();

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
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
