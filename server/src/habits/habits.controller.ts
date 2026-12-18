import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from "@nestjs/common";
import { CreateHabitDto } from "./dto/create-habit.dto";
import { RenameHabitDto } from "./dto/rename-habit.dto";
import { HabitsService } from "./habits.service";

@Controller("habits")
export class HabitsController {
  constructor(private readonly habitsService: HabitsService) {}

  @Get()
  listHabits() {
    return this.habitsService.listHabits();
  }

  @Post()
  addHabit(@Body() body: CreateHabitDto) {
    return this.habitsService.addHabit(body.name);
  }

  @Patch(":id")
  renameHabit(@Param("id") habitId: string, @Body() body: RenameHabitDto) {
    return this.habitsService.renameHabit(habitId, body.name);
  }

  @Delete(":id")
  @HttpCode(204)
  async removeHabit(@Param("id") habitId: string): Promise<void> {
    await this.habitsService.removeHabit(habitId);
  }
}
