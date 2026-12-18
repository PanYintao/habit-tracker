import { Module } from "@nestjs/common";
import { CompletionsController } from "./completions.controller";
import { HABIT_STORE } from "./habit-store";
import { HabitsController } from "./habits.controller";
import { HabitsService } from "./habits.service";
import { JsonHabitStore } from "./json-habit.store";

@Module({
  controllers: [HabitsController, CompletionsController],
  providers: [
    HabitsService,
    JsonHabitStore,
    {
      provide: HABIT_STORE,
      useExisting: JsonHabitStore,
    },
  ],
})
export class HabitsModule {}
