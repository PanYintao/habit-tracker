import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module";
import { CompletionsController } from "./completions.controller";
import { HABIT_STORE } from "./habit-store";
import { HabitsController } from "./habits.controller";
import { HabitsService } from "./habits.service";
import { PostgresHabitStore } from "./postgres-habit.store";

@Module({
  imports: [DatabaseModule],
  controllers: [HabitsController, CompletionsController],
  providers: [
    HabitsService,
    PostgresHabitStore,
    {
      provide: HABIT_STORE,
      useExisting: PostgresHabitStore,
    },
  ],
})
export class HabitsModule {}
