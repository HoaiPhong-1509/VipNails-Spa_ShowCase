import { BadRequestException } from '@nestjs/common';

export interface CheckInCursorPayload {
  checkedInAt: string;
  id: string;
}

export interface DecodedCheckInCursor {
  checkedInAt: Date;
  id: string;
}

const BASE64URL_REGEX = /^[A-Za-z0-9_-]+$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_UTC_TIMESTAMP_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

/**
 * Encodes a (checkedInAt, id) tuple into an opaque Base64URL keyset cursor.
 */
export function encodeCheckInCursor(checkedInAt: Date, id: string): string {
  const payload: CheckInCursorPayload = {
    checkedInAt: checkedInAt.toISOString(),
    id,
  };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

/**
 * Validates an ISO-8601 UTC timestamp string (compatible with PostgreSQL TIMESTAMP(3))
 * and rejects calendar overflows such as 2026-02-30.
 */
export function parseStrictIsoUtcTimestamp(raw: string): Date | null {
  if (!ISO_UTC_TIMESTAMP_REGEX.test(raw)) {
    return null;
  }
  const parsed = new Date(raw);
  if (isNaN(parsed.getTime())) {
    return null;
  }
  // Ensure the calendar date did not roll over (e.g. Feb 30 -> Mar 2)
  if (parsed.toISOString().slice(0, 10) !== raw.slice(0, 10)) {
    return null;
  }
  return parsed;
}

/**
 * Decodes and strictly validates a Base64URL check-in keyset cursor.
 * Throws BadRequestException (HTTP 400) on any malformed input.
 */
export function decodeCheckInCursor(cursorStr: string): DecodedCheckInCursor {
  if (typeof cursorStr !== 'string') {
    throw new BadRequestException('Invalid cursor format');
  }
  const trimmed = cursorStr.trim();
  if (!trimmed || !BASE64URL_REGEX.test(trimmed)) {
    throw new BadRequestException('Invalid cursor format');
  }

  let parsed: unknown;
  try {
    const json = Buffer.from(trimmed, 'base64url').toString('utf8');
    parsed = JSON.parse(json);
  } catch {
    throw new BadRequestException('Invalid cursor format');
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    Array.isArray(parsed) ||
    Object.keys(parsed).length !== 2
  ) {
    throw new BadRequestException('Invalid cursor format');
  }

  const record = parsed as Record<string, unknown>;
  if (typeof record.checkedInAt !== 'string' || typeof record.id !== 'string') {
    throw new BadRequestException('Invalid cursor format');
  }

  const checkedInAt = parseStrictIsoUtcTimestamp(record.checkedInAt);
  if (!checkedInAt || !UUID_REGEX.test(record.id)) {
    throw new BadRequestException('Invalid cursor format');
  }

  return {
    checkedInAt,
    id: record.id,
  };
}
