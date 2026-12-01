import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { Request } from 'express';
import * as crypto from 'crypto';

@Injectable()
export class InternalTokenGuard implements CanActivate {
  private readonly logger = new Logger(InternalTokenGuard.name);

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();

    const expectedToken = process.env.INTERNAL_SYSTEM_EVENT_TOKEN;
    if (
      !expectedToken ||
      typeof expectedToken !== 'string' ||
      expectedToken.trim().length < 16
    ) {
      this.logger.warn(
        'INTERNAL_SYSTEM_EVENT_TOKEN is not configured or is shorter than 16 characters. Rejecting internal request (fail-closed).',
      );
      throw new UnauthorizedException(
        'Internal endpoint is not configured or disabled',
      );
    }

    const rawHeader = req.headers['x-internal-token'];
    if (!rawHeader || typeof rawHeader !== 'string' || !rawHeader.trim()) {
      throw new UnauthorizedException('Missing X-Internal-Token header');
    }

    // Hash both tokens to SHA-256 (32 bytes fixed length) before timingSafeEqual
    // to prevent length leakage and avoid RangeError on unequal lengths
    const expectedHash = crypto
      .createHash('sha256')
      .update(expectedToken.trim(), 'utf8')
      .digest();
    const providedHash = crypto
      .createHash('sha256')
      .update(rawHeader.trim(), 'utf8')
      .digest();

    const isMatch = crypto.timingSafeEqual(expectedHash, providedHash);
    if (!isMatch) {
      throw new UnauthorizedException('Invalid X-Internal-Token');
    }

    return true;
  }
}
