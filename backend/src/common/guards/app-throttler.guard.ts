import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: Record<string, unknown>): Promise<string> {
    const headers =
      req.headers && typeof req.headers === 'object'
        ? (req.headers as Record<string, unknown>)
        : undefined;

    const cfConnectingIp = headers?.['cf-connecting-ip'];
    if (
      typeof cfConnectingIp === 'string' &&
      cfConnectingIp.trim().length > 0
    ) {
      return Promise.resolve(cfConnectingIp.trim());
    }
    const xRealIp = headers?.['x-real-ip'];
    if (typeof xRealIp === 'string' && xRealIp.trim().length > 0) {
      return Promise.resolve(xRealIp.trim());
    }
    const xForwardedFor = headers?.['x-forwarded-for'];
    if (typeof xForwardedFor === 'string' && xForwardedFor.trim().length > 0) {
      return Promise.resolve(xForwardedFor.split(',')[0].trim());
    }
    const ip = typeof req.ip === 'string' && req.ip.length > 0 ? req.ip : null;
    const socket =
      req.socket && typeof req.socket === 'object'
        ? (req.socket as { remoteAddress?: unknown })
        : undefined;
    const remoteAddress =
      typeof socket?.remoteAddress === 'string' &&
      socket.remoteAddress.length > 0
        ? socket.remoteAddress
        : null;
    return Promise.resolve(ip || remoteAddress || '127.0.0.1');
  }
}
