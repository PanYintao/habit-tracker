import {
  Injectable,
  Logger,
  type NestMiddleware,
} from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import { randomUUID } from "node:crypto";

interface RequestWithUser extends Request {
  user?: { id?: string };
}

@Injectable()
export class RequestLoggingMiddleware implements NestMiddleware {
  private readonly logger = new Logger("HTTP");

  use(request: RequestWithUser, response: Response, next: NextFunction): void {
    const startedAt = performance.now();
    const requestId =
      typeof request.headers["x-request-id"] === "string"
        ? request.headers["x-request-id"]
        : randomUUID();

    response.setHeader("x-request-id", requestId);

    response.on("finish", () => {
      const durationMs = Math.round(performance.now() - startedAt);
      const payload = JSON.stringify({
        event: "http_request",
        requestId,
        method: request.method,
        path: request.originalUrl,
        statusCode: response.statusCode,
        durationMs,
        userId: request.user?.id ?? null,
      });

      // 只记录路径和耗时，不记录 Cookie、密码或请求体等敏感内容。
      if (durationMs >= 500 || response.statusCode >= 500) {
        this.logger.warn(payload);
      } else {
        this.logger.log(payload);
      }
    });

    next();
  }
}
