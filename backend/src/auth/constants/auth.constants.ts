import type { CookieOptions } from 'express';

export const ADMIN_SESSION_COOKIE_NAME = 'vip_admin_session';
export const DEFAULT_ADMIN_SESSION_TTL_DAYS = 7;

export function getAdminSessionTtlDays(): number {
  const parsed = parseInt(process.env.ADMIN_SESSION_TTL_DAYS || '7', 10);
  return Number.isInteger(parsed) && parsed > 0
    ? parsed
    : DEFAULT_ADMIN_SESSION_TTL_DAYS;
}

export function getAdminSessionCookieOptions(): CookieOptions {
  const ttlDays = getAdminSessionTtlDays();
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: ttlDays * 24 * 60 * 60 * 1000,
  };
}

export function getAdminSessionClearCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  };
}

export const OAUTH_STATE_COOKIE_NAME = 'vip_oauth_state';
export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export function getOAuthStateCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: OAUTH_STATE_TTL_MS,
  };
}

export function getOAuthStateClearCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/auth',
  };
}
