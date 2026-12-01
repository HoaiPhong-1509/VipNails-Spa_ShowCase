/**
 * Converts a base64url encoded VAPID public key string into a Uint8Array
 * required by window.pushManager.subscribe({ applicationServerKey }).
 */
export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');

  // Support both browser atob and Node.js Buffer for unit tests
  let rawData: string;
  if (typeof atob === 'function') {
    rawData = atob(base64);
  } else {
    rawData = Buffer.from(base64, 'base64').toString('binary');
  }

  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export type PushEnvironmentStatus =
  | 'unsupported'
  | 'ios_requires_homescreen'
  | 'permission_denied'
  | 'ready';

/**
 * Detects client browser push notification capabilities.
 * Specifically handles iOS 16.4+ standalone requirement (must be added to Home Screen).
 */
export function detectPushEnvironment(): PushEnvironmentStatus {
  if (typeof window === 'undefined') {
    return 'unsupported';
  }

  // Check foundational API support
  const hasServiceWorker = 'serviceWorker' in navigator;
  const hasPushManager = 'PushManager' in window;
  const hasNotification = 'Notification' in window;

  if (!hasServiceWorker || !hasPushManager || !hasNotification) {
    return 'unsupported';
  }

  // Detect iOS / iPadOS
  const userAgent = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/.test(userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  // Check if running in standalone PWA mode
  const isStandalone =
    (window.navigator as unknown as { standalone?: boolean } | undefined)?.standalone === true ||
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches);

  // On iOS Safari, Web Push is ONLY supported when installed to Home Screen (standalone)
  if (isIos && !isStandalone) {
    return 'ios_requires_homescreen';
  }

  // Check permission state
  if (Notification.permission === 'denied') {
    return 'permission_denied';
  }

  return 'ready';
}

/**
 * Sanitizes and validates an Admin navigation URL.
 * Only permits internal paths starting with '/admin'.
 * Blocks external URLs (http/https/protocol-relative) and javascript: XSS.
 */
export function resolveSafeAdminUrl(
  rawUrl?: string | null,
  entityType?: string | null,
): string {
  if (rawUrl && typeof rawUrl === 'string') {
    const trimmed = rawUrl.trim();
    // Must start with '/admin' and must not start with '//' (protocol-relative) or contain protocol
    if (
      trimmed.startsWith('/admin') &&
      !trimmed.startsWith('/admin/..') &&
      !trimmed.startsWith('//') &&
      !/^(https?:|javascript:|data:)/i.test(trimmed)
    ) {
      return trimmed;
    }
  }

  // Fallback based on entityType
  if (entityType) {
    switch (entityType.toUpperCase()) {
      case 'APPOINTMENT':
        return '/admin/appointments';
      case 'ADMIN_USER':
        return '/admin/admin-users';
      case 'SYSTEM_BACKUP':
        return '/admin/monitoring';
    }
  }

  return '/admin/notifications';
}

/**
 * Generates a human-friendly default device label based on the browser's User-Agent string.
 */
export function buildDefaultDeviceLabel(userAgent?: string): string {
  const ua = userAgent || (typeof navigator !== 'undefined' ? navigator.userAgent : '') || '';

  const isStandalone =
    typeof window !== 'undefined' &&
    ((window.navigator as unknown as { standalone?: boolean }).standalone === true ||
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(display-mode: standalone)').matches));

  const pwaSuffix = isStandalone ? ' PWA' : '';

  if (/iPhone/i.test(ua)) {
    return `iPhone${pwaSuffix || ' Safari'}`;
  }
  if (/iPad/i.test(ua)) {
    return `iPad${pwaSuffix || ' Safari'}`;
  }
  if (/Android/i.test(ua)) {
    return `Android${pwaSuffix || ' Chrome'}`;
  }
  if (/Macintosh|Mac OS X/i.test(ua)) {
    if (/Chrome/i.test(ua) && !/Edg/i.test(ua)) return 'Mac Chrome';
    if (/Safari/i.test(ua) && !/Chrome/i.test(ua)) return 'Mac Safari';
    if (/Firefox/i.test(ua)) return 'Mac Firefox';
    return 'Mac';
  }
  if (/Windows/i.test(ua)) {
    if (/Edg/i.test(ua)) return 'Windows Edge';
    if (/Chrome/i.test(ua)) return 'Windows Chrome';
    if (/Firefox/i.test(ua)) return 'Windows Firefox';
    return 'Windows PC';
  }
  if (/Linux/i.test(ua)) {
    return 'Linux Browser';
  }

  return 'Web Browser';
}

/**
 * Extracts base64-encoded p256dh and auth keys from a PushSubscription.
 */
export function getPushSubscriptionKeys(
  subscription: PushSubscription,
): { p256dh: string; auth: string } | null {
  try {
    const p256dhKey = subscription.getKey('p256dh');
    const authKey = subscription.getKey('auth');
    if (!p256dhKey || !authKey) return null;

    const p256dh = btoa(
      String.fromCharCode.apply(null, Array.from(new Uint8Array(p256dhKey))),
    );
    const auth = btoa(
      String.fromCharCode.apply(null, Array.from(new Uint8Array(authKey))),
    );
    return { p256dh, auth };
  } catch {
    return null;
  }
}

