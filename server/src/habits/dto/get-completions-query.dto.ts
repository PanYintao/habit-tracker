import { Matches } from "class-validator";

export class GetCompletionsQueryDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: "date 必须使用 YYYY-MM-DD 格式",
  })
  date!: string;
}
