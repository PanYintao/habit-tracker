import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { Response } from "express";
import { AuthDomainError } from "../auth/auth.types";
import { HabitDomainError } from "../habits/habit.types";

interface ApiErrorBody {
  error: {
    code: string;
    message: string;
  };
}

interface MappedError {
  status: number;
  code: string;
  message: string;
}

function mapAuthError(error: AuthDomainError): MappedError {
  switch (error.code) {
    case "EMAIL_TAKEN":
      return {
        status: HttpStatus.CONFLICT,
        code: "EMAIL_TAKEN",
        message: "这个邮箱已经注册",
      };
    case "INVALID_CREDENTIALS":
      return {
        status: HttpStatus.UNAUTHORIZED,
        code: "INVALID_CREDENTIALS",
        message: "邮箱或密码错误",
      };
  }
}

function mapHabitError(error: HabitDomainError): MappedError {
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

function getHttpErrorCode(status: number): string {
  switch (status) {
    case HttpStatus.BAD_REQUEST:
      return "VALIDATION_ERROR";
    case HttpStatus.UNAUTHORIZED:
      return "UNAUTHENTICATED";
    case HttpStatus.FORBIDDEN:
      return "FORBIDDEN";
    case HttpStatus.NOT_FOUND:
      return "NOT_FOUND";
    case HttpStatus.TOO_MANY_REQUESTS:
      return "RATE_LIMITED";
    default:
      return "HTTP_ERROR";
  }
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    let body: ApiErrorBody;
    let status: number;

    if (exception instanceof AuthDomainError) {
      const mapped = mapAuthError(exception);
      status = mapped.status;
      body = { error: { code: mapped.code, message: mapped.message } };
    } else if (exception instanceof HabitDomainError) {
      const mapped = mapHabitError(exception);
      status = mapped.status;
      body = { error: { code: mapped.code, message: mapped.message } };
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();
      const message =
        typeof exceptionResponse === "string"
          ? exceptionResponse
          : Array.isArray((exceptionResponse as { message?: unknown }).message)
            ? (exceptionResponse as { message: string[] }).message.join("；")
            : typeof (exceptionResponse as { message?: unknown }).message === "string"
              ? (exceptionResponse as { message: string }).message
              : exception.message;

      body = {
        error: {
          code: getHttpErrorCode(status),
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
