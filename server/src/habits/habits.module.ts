import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module";
import { CompletionsController } from "./completions.controller";
import { HABIT_STORE } from "./habit-store";
import { HabitsController } from "./habits.controller";
import { HabitsService } from "./habits.service";
import { SqliteHabitStore } from "./sqlite-habit.store";

@Module({
  imports: [DatabaseModule],
  controllers: [HabitsController, CompletionsController],
  providers: [
    HabitsService,
    SqliteHabitStore,
    {
      provide: HABIT_STORE,
      useExisting: SqliteHabitStore,
    },
  ],
})
export class HabitsModule {}
