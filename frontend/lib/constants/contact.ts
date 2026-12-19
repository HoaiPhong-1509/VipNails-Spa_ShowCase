export const MESSENGER_URL = "https://m.me/example-vip-nails-spa";

/**
 * Confirmed salon line, used only when the database value is missing or unusable.
 * The canonical value lives in `BusinessSettings.phone` served by
 * `/api/public/business`.
 */
export const FALLBACK_PHONE = "+15550100199";

/** Human-readable fallback shown in the accessible label. */
export const FALLBACK_PHONE_DISPLAY = "(555) 010-0199";

/**
 * Normalizes a stored phone number into an E.164-style value for a `tel:` href.
 * Mirrors the backend `normalizePhone` utility so both sides behave the same.
 */
export function toTelHref(raw?: string | null): string {
  if (!raw) return "";

  const digits = String(raw).replace(/\D/g, "");
  if (!digits) return "";

  if (digits.length === 10) {
    return `+1${digits}`;
  }

  if (digits.length === 11 && digits.startsWith("1")) {
    return `+${digits}`;
  }

  return `+${digits}`;
}
