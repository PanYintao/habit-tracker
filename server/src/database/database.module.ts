import { Global, Module } from "@nestjs/common";
import { PostgresDatabase } from "./postgres-database.service";

@Global()
@Module({
  providers: [PostgresDatabase],
  exports: [PostgresDatabase],
})
export class DatabaseModule {}
