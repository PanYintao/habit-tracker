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
import type { AuthenticatedUser } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { CreateHabitDto } from "./dto/create-habit.dto";
import { RenameHabitDto } from "./dto/rename-habit.dto";
import { HabitsService } from "./habits.service";

@Controller("habits")
export class HabitsController {
  constructor(private readonly habitsService: HabitsService) {}

  @Get()
  listHabits(@CurrentUser() user: AuthenticatedUser) {
    return this.habitsService.listHabits(user.id);
  }

  @Post()
  addHabit(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateHabitDto,
  ) {
    return this.habitsService.addHabit(user.id, body.name);
  }

  @Patch(":id")
  renameHabit(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id") habitId: string,
    @Body() body: RenameHabitDto,
  ) {
    return this.habitsService.renameHabit(user.id, habitId, body.name);
  }

  @Delete(":id")
  @HttpCode(204)
  async removeHabit(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id") habitId: string,
  ): Promise<void> {
    await this.habitsService.removeHabit(user.id, habitId);
  }
}
