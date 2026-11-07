import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from '../auth.service';
import type { Request } from 'express';
import type { AuthenticatedAdmin } from '../types/authenticated-admin';
import { ADMIN_SESSION_COOKIE_NAME } from '../constants/auth.constants';

export interface RequestWithUser extends Request {
  user?: AuthenticatedAdmin;
}

@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const cookies = request.cookies as Record<string, string> | undefined;
    const sessionToken = cookies?.[ADMIN_SESSION_COOKIE_NAME];

    if (!sessionToken) {
      throw new UnauthorizedException();
    }

    const user = await this.authService.validateSession(sessionToken);

    if (!user) {
      throw new UnauthorizedException();
    }

    request.user = user;

    return true;
  }
}
