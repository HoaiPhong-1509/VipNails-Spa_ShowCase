import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Request } from 'express';

export function validateAppOrigin(
  rawOrigin?: string,
  nodeEnv: string = process.env.NODE_ENV || 'development',
): string | undefined {
  const isProd = nodeEnv === 'production';

  if (!rawOrigin || !rawOrigin.trim()) {
    if (isProd) {
      throw new Error(
        'FATAL: APP_ORIGIN environment variable is required in production',
      );
    }
    return undefined;
  }

  const trimmed = rawOrigin.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('FATAL: APP_ORIGIN is not a valid URL');
  }

  if (isProd && parsed.protocol !== 'https:') {
    throw new Error('FATAL: APP_ORIGIN must use HTTPS in production');
  }

  if (!isProd && !['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('FATAL: APP_ORIGIN must use HTTP or HTTPS protocol');
  }

  if (parsed.username || parsed.password) {
    throw new Error(
      'FATAL: APP_ORIGIN must not contain credentials (username/password)',
    );
  }

  if (parsed.pathname !== '/' && parsed.pathname !== '') {
    throw new Error(
      'FATAL: APP_ORIGIN must not contain a path other than root',
    );
  }

  if (parsed.search) {
    throw new Error('FATAL: APP_ORIGIN must not contain a query string');
  }

  if (parsed.hash) {
    throw new Error('FATAL: APP_ORIGIN must not contain a URL hash/fragment');
  }

  return parsed.origin;
}

@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const method = request.method.toUpperCase();

    if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      return true;
    }

    // Strict exemption for internal system events endpoint (authenticated via X-Internal-Token, no session cookie)
    const rawPath = (
      request.path ||
      request.url ||
      request.originalUrl ||
      ''
    ).split('?')[0];
    if (
      rawPath === '/api/internal/system-events' ||
      rawPath === '/internal/system-events'
    ) {
      return true;
    }

    const nodeEnv = process.env.NODE_ENV || 'development';
    const isProd = nodeEnv === 'production';
    const rawOrigin = process.env.APP_ORIGIN;

    if (!rawOrigin || !rawOrigin.trim()) {
      if (isProd) {
        throw new ForbiddenException(
          'CSRF protection misconfigured: APP_ORIGIN is missing in production',
        );
      }
      return true;
    }

    let appOrigin: string;
    try {
      const validated = validateAppOrigin(rawOrigin, nodeEnv);
      if (!validated) {
        if (isProd) {
          throw new ForbiddenException(
            'CSRF protection misconfigured: APP_ORIGIN is missing in production',
          );
        }
        return true;
      }
      appOrigin = validated;
    } catch {
      throw new ForbiddenException(
        'CSRF protection misconfigured: Invalid APP_ORIGIN',
      );
    }

    const origin = request.headers.origin;
    const referer = request.headers.referer;

    if (!origin && !referer) {
      throw new ForbiddenException('Missing Origin and Referer headers');
    }

    if (origin) {
      if (origin !== appOrigin) {
        throw new ForbiddenException('Cross-Origin Request Blocked');
      }
    } else if (referer) {
      try {
        const refererOrigin = new URL(referer).origin;
        if (refererOrigin !== appOrigin) {
          throw new ForbiddenException('Cross-Origin Request Blocked');
        }
      } catch {
        throw new ForbiddenException('Invalid Referer URL');
      }
    }

    return true;
  }
}
