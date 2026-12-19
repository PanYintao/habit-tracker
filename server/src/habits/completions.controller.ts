import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Put,
  Query,
} from "@nestjs/common";
import type { AuthenticatedUser } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { GetCompletionsQueryDto } from "./dto/get-completions-query.dto";
import { HabitsService } from "./habits.service";

@Controller("completions")
export class CompletionsController {
  constructor(private readonly habitsService: HabitsService) {}

  @Get()
  async getCompletions(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: GetCompletionsQueryDto,
  ) {
    const completedHabitIds = await this.habitsService.getCompletions(
      user.id,
      query.date,
    );
    return { date: query.date, completedHabitIds };
  }

  @Put(":date/:habitId")
  @HttpCode(204)
  async completeHabit(
    @CurrentUser() user: AuthenticatedUser,
    @Param("date") date: string,
    @Param("habitId") habitId: string,
  ): Promise<void> {
    await this.habitsService.setCompletion(
      user.id,
      habitId,
      date,
      true,
    );
  }

  @Delete(":date/:habitId")
  @HttpCode(204)
  async uncompleteHabit(
    @CurrentUser() user: AuthenticatedUser,
    @Param("date") date: string,
    @Param("habitId") habitId: string,
  ): Promise<void> {
    await this.habitsService.setCompletion(
      user.id,
      habitId,
      date,
      false,
    );
  }
}
