// Service Worker for Admin Web Push Notifications - VIP Nails & Spa
// Specification: docs/architecture/admin-notification-implementation-plan.md (v2.0.0)

self.addEventListener('install', () => {
  // Activate immediately without waiting for old clients to unload
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // Claim all active clients immediately so push messages and navigations work without reload
  event.waitUntil(self.clients.claim());
});

/**
 * Validates and sanitizes destination URL.
 * Only relative internal admin URLs starting with '/admin' (and not '//') are permitted.
 * Any unsafe or external destination falls back to '/admin/notifications'.
 */
function sanitizeAdminUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '/admin/notifications';
  var trimmed = rawUrl.trim();
  if (
    (trimmed === '/admin' || trimmed.startsWith('/admin/')) &&
    !trimmed.startsWith('//') &&
    !trimmed.includes('..') &&
    !trimmed.includes('\\') &&
    !/^(https?:|javascript:|data:)/i.test(trimmed)
  ) {
    return trimmed;
  }
  return '/admin/notifications';
}

// Listen for incoming Web Push events
self.addEventListener('push', (event) => {
  var data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      try {
        data = { body: event.data.text() };
      } catch {
        data = {};
      }
    }
  }

  var title = data.title || 'VIP Nails & Spa Notification';
  var body = data.body || 'You have a new update in VIP Nails & Spa.';
  var safeUrl = sanitizeAdminUrl(data.url);
  var notificationId = data.notificationId || null;

  var options = {
    body: body,
    icon: '/icons/icon-192x192.png',
    badge: '/icons/icon-192x192.png',
    tag: data.tag || (notificationId ? 'admin-notification-' + notificationId : 'admin-notification-general'),
    renotify: true,
    data: {
      url: safeUrl,
      notificationId: notificationId,
      timestamp: Date.now()
    }
  };

  event.waitUntil(
    Promise.all([
      // 1. Display OS notification banner
      self.registration.showNotification(title, options),
      // 2. Broadcast message to all active client windows to update unread badge / inbox
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
        clientList.forEach((client) => {
          client.postMessage({
            type: 'ADMIN_PUSH_RECEIVED',
            notificationId: notificationId,
            url: safeUrl,
            timestamp: Date.now()
          });
        });
      })
    ])
  );
});

// Handle click on OS notification banner
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  var rawUrl = (event.notification.data && event.notification.data.url) || '/admin/notifications';
  var targetUrl = sanitizeAdminUrl(rawUrl);

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // Prefer focusing an existing /admin tab rather than navigating a customer or kiosk tab
      for (var i = 0; i < clientList.length; i++) {
        var client = clientList[i];
        var isAdminClient = false;
        try {
          isAdminClient = new URL(client.url).pathname.startsWith('/admin');
        } catch {
          isAdminClient = false;
        }
        if (isAdminClient && 'focus' in client) {
          return client.focus().then((focusedClient) => {
            if (focusedClient && 'navigate' in focusedClient) {
              return focusedClient.navigate(targetUrl);
            }
          });
        }
      }
      // If no /admin window is currently open, open a new one with the target URL
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

// Listen for subscription changes or browser rotations (P2-4)
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    self.registration.pushManager
      .subscribe(
        event.oldSubscription
          ? event.oldSubscription.options
          : { userVisibleOnly: true }
      )
      .then((newSubscription) => {
        if (!newSubscription) return;
        var jsonKeys =
          typeof newSubscription.toJSON === 'function'
            ? (newSubscription.toJSON().keys || {})
            : {};
        var p256dh = jsonKeys.p256dh || '';
        var auth = jsonKeys.auth || '';

        if (!p256dh || !auth) {
          var p256dhKey = newSubscription.getKey('p256dh');
          var authKey = newSubscription.getKey('auth');
          p256dh = p256dhKey
            ? btoa(String.fromCharCode.apply(null, Array.from(new Uint8Array(p256dhKey))))
            : '';
          auth = authKey
            ? btoa(String.fromCharCode.apply(null, Array.from(new Uint8Array(authKey))))
            : '';
        }

        if (!newSubscription.endpoint || !p256dh || !auth) return;

        return fetch('/api/admin/notifications/push/subscriptions', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            endpoint: newSubscription.endpoint,
            keys: {
              p256dh: p256dh,
              auth: auth,
            },
            userAgent: navigator.userAgent,
          }),
        });
      })
      .catch((err) => {
        console.warn('Failed to resubscribe after pushsubscriptionchange:', err);
      })
  );
});


