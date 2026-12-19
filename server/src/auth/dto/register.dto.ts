import { Transform } from "class-transformer";
import { IsEmail, IsString, MaxLength, MinLength } from "class-validator";

export class RegisterDto {
  @Transform(({ value }) =>
    typeof value === "string" ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: "请输入有效的邮箱地址" })
  @MaxLength(254, { message: "邮箱地址过长" })
  email!: string;

  @IsString({ message: "密码必须是字符串" })
  @MinLength(10, { message: "密码至少需要 10 位" })
  @MaxLength(128, { message: "密码不能超过 128 位" })
  password!: string;
}
