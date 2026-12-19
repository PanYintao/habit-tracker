import {
  ForbiddenException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import type { Request } from "express";
import { getCorsOrigins } from "./cors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

@Injectable()
export class OriginGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();

    if (SAFE_METHODS.has(request.method.toUpperCase())) {
      return true;
    }

    const origin = request.headers.origin;

    // 非浏览器客户端通常没有 Origin；浏览器跨站写请求必须来自允许的前端来源。
    if (!origin || getCorsOrigins().includes(origin)) {
      return true;
    }

    throw new ForbiddenException("不允许的请求来源");
  }
}
