import {
  Controller,
  Get,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Public } from "../auth/public.decorator";
import { PostgresDatabase } from "../database/postgres-database.service";

@Public()
@Controller("health")
export class HealthController {
  constructor(private readonly database: PostgresDatabase) {}

  @Get("live")
  live() {
    return {
      status: "ok",
      timestamp: new Date().toISOString(),
    };
  }

  @Get("ready")
  async ready() {
    try {
      await this.database.query("SELECT 1");
      return {
        status: "ok",
        database: "up",
        timestamp: new Date().toISOString(),
      };
    } catch {
      throw new ServiceUnavailableException("数据库暂时不可用");
    }
  }
}
