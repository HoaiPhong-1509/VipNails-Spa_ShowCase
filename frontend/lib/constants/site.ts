/**
 * Single source of truth for the public Showcase site origin.
 *
 * Defaults to the Vercel showcase deployment URL. Custom origins may be
 * supplied via NEXT_PUBLIC_SITE_URL as long as they are valid non-www origins
 * (HTTPS required outside local development).
 */

export const SHOWCASE_SITE_ORIGIN = "https://vip-nails-spa-show-case-ywi6.vercel.app";

type SiteOriginOptions = {
  configuredValue?: string | null;
};

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1", "[::1]"]);

export function resolveSiteOrigin(options: SiteOriginOptions = {}): string {
  const configuredValue = options.configuredValue?.trim();

  if (!configuredValue) {
    return SHOWCASE_SITE_ORIGIN;
  }

  let parsed: URL;
  try {
    parsed = new URL(configuredValue);
  } catch {
    throw new Error("[seo] NEXT_PUBLIC_SITE_URL must be a valid absolute URL.");
  }

  if (parsed.username || parsed.password) {
    throw new Error("[seo] NEXT_PUBLIC_SITE_URL must not contain credentials.");
  }

  if (parsed.pathname !== "/" || parsed.search || parsed.hash) {
    throw new Error("[seo] NEXT_PUBLIC_SITE_URL must contain only an origin (no path, query, or hash).");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("[seo] NEXT_PUBLIC_SITE_URL must use HTTP or HTTPS.");
  }

  const hostname = parsed.hostname.toLowerCase();
  if (hostname.startsWith("www.")) {
    throw new Error("[seo] NEXT_PUBLIC_SITE_URL must use the non-www canonical host.");
  }

  const isLocalHostname = LOCAL_HOSTNAMES.has(hostname);
  if (parsed.protocol === "http:" && !isLocalHostname) {
    throw new Error("[seo] NEXT_PUBLIC_SITE_URL must use HTTPS outside local development.");
  }

  return parsed.origin;
}

export const SITE_ORIGIN = resolveSiteOrigin({
  configuredValue: process.env.NEXT_PUBLIC_SITE_URL,
});
