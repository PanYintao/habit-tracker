import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { Response } from "express";
import { HabitDomainError } from "../habits/habit.types";

interface ApiErrorBody {
  error: {
    code: string;
    message: string;
  };
}

function mapDomainError(error: HabitDomainError): {
  status: number;
  code: string;
  message: string;
} {
  switch (error.code) {
    case "INVALID_NAME":
      return {
        status: HttpStatus.BAD_REQUEST,
        code: "INVALID_NAME",
        message: "习惯名称不能为空，且不要超过 30 个字",
      };
    case "DUPLICATE_NAME":
      return {
        status: HttpStatus.CONFLICT,
        code: "DUPLICATE_NAME",
        message: "这个习惯已经存在",
      };
    case "NOT_FOUND":
      return {
        status: HttpStatus.NOT_FOUND,
        code: "NOT_FOUND",
        message: "没有找到这个习惯",
      };
    case "INVALID_DATE":
      return {
        status: HttpStatus.BAD_REQUEST,
        code: "INVALID_DATE",
        message: "date 必须使用 YYYY-MM-DD 格式",
      };
  }
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    let body: ApiErrorBody;
    let status: number;

    if (exception instanceof HabitDomainError) {
      const mapped = mapDomainError(exception);
      status = mapped.status;
      body = {
        error: { code: mapped.code, message: mapped.message },
      };
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();
      const message =
        typeof exceptionResponse === "string"
          ? exceptionResponse
          : Array.isArray((exceptionResponse as { message?: unknown }).message)
            ? ((exceptionResponse as { message: string[] }).message.join("；"))
            : typeof (exceptionResponse as { message?: unknown }).message === "string"
              ? (exceptionResponse as { message: string }).message
              : exception.message;

      body = {
        error: {
          code: status === HttpStatus.BAD_REQUEST ? "VALIDATION_ERROR" : "HTTP_ERROR",
          message,
        },
      };
    } else {
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      this.logger.error(
        exception instanceof Error ? exception.stack : String(exception),
      );
      body = {
        error: {
          code: "INTERNAL_ERROR",
          message: "服务器暂时无法处理这个请求",
        },
      };
    }

    response.status(status).json(body);
  }
}
