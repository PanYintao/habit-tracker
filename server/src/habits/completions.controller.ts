import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Put,
  Query,
} from "@nestjs/common";
import { GetCompletionsQueryDto } from "./dto/get-completions-query.dto";
import { HabitsService } from "./habits.service";

@Controller("completions")
export class CompletionsController {
  constructor(private readonly habitsService: HabitsService) {}

  @Get()
  async getCompletions(@Query() query: GetCompletionsQueryDto) {
    const completedHabitIds = await this.habitsService.getCompletions(
      query.date,
    );
    return { date: query.date, completedHabitIds };
  }

  @Put(":date/:habitId")
  @HttpCode(204)
  async completeHabit(
    @Param("date") date: string,
    @Param("habitId") habitId: string,
  ): Promise<void> {
    await this.habitsService.setCompletion(habitId, date, true);
  }

  @Delete(":date/:habitId")
  @HttpCode(204)
  async uncompleteHabit(
    @Param("date") date: string,
    @Param("habitId") habitId: string,
  ): Promise<void> {
    await this.habitsService.setCompletion(habitId, date, false);
  }
}
