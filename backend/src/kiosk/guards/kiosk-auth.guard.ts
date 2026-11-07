import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { KioskService } from '../kiosk.service';
import type { Request } from 'express';
import type { KioskDevice } from '@prisma/client';

export interface RequestWithKiosk extends Request {
  kioskDevice?: KioskDevice;
}

@Injectable()
export class KioskAuthGuard implements CanActivate {
  constructor(private readonly kioskService: KioskService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithKiosk>();
    const cookies = request.cookies as Record<string, string> | undefined;
    const sessionToken = cookies?.['vip_kiosk_session'];

    if (!sessionToken) {
      throw new UnauthorizedException('Kiosk authentication required');
    }

    const device = await this.kioskService.validateSession(sessionToken);

    if (!device) {
      throw new UnauthorizedException('Invalid or revoked kiosk session');
    }

    request.kioskDevice = device;

    return true;
  }
}
