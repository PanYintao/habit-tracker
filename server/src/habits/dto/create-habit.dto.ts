import { IsString, MaxLength, MinLength } from "class-validator";

export class CreateHabitDto {
  @IsString({ message: "习惯名称必须是字符串" })
  @MinLength(1, { message: "习惯名称不能为空" })
  @MaxLength(30, { message: "习惯名称不要超过 30 个字" })
  name!: string;
}
