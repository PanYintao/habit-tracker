import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { AuthService } from "./auth.service";
import type { AuthenticatedRequest } from "./current-user.decorator";
import { IS_PUBLIC_KEY } from "./public.decorator";
import { readSessionToken } from "./session-cookie";

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest & Request>();
    const token = readSessionToken(request);

    if (!token) {
      throw new UnauthorizedException("请先登录");
    }

    const user = await this.authService.authenticateSession(token);

    if (!user) {
      throw new UnauthorizedException("登录状态已失效，请重新登录");
    }

    request.user = user;
    return true;
  }
}
