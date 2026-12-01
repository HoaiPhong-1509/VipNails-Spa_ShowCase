import { fetchApi, ApiError } from '../api-client';
import {
  ListNotificationsParams,
  PaginatedNotificationsResult,
  NotificationDetailResponse,
  NotificationPreference,
  VapidPublicKeyResponse,
  PushSubscriptionItem,
  RegisterPushSubscriptionPayload,
} from './types';

export { ApiError };

export const notificationApi = {
  /**
   * 1. Lists notifications for current admin using keyset cursor pagination.
   */
  async listNotifications(
    params: ListNotificationsParams = {},
  ): Promise<PaginatedNotificationsResult> {
    const query = new URLSearchParams();
    if (params.cursor) query.set('cursor', params.cursor);
    if (params.limit) query.set('limit', String(params.limit));
    if (params.category) query.set('category', params.category);
    if (params.unreadOnly !== undefined) {
      query.set('unreadOnly', String(params.unreadOnly));
    }

    const qs = query.toString();
    const endpoint = `/api/admin/notifications${qs ? `?${qs}` : ''}`;
    return fetchApi<PaginatedNotificationsResult>(endpoint);
  },

  /**
   * 2. Returns total unread notification count for current admin.
   */
  async getUnreadCount(): Promise<{ unreadCount: number }> {
    return fetchApi<{ unreadCount: number }>(
      '/api/admin/notifications/unread-count',
    );
  },

  /**
   * 3. Fetches enriched details for a single notification for in-place modal inspection.
   */
  async getNotificationDetail(
    notificationId: string,
  ): Promise<NotificationDetailResponse> {
    return fetchApi<NotificationDetailResponse>(
      `/api/admin/notifications/${encodeURIComponent(notificationId)}/detail`,
    );
  },

  /**
   * 4. Idempotently marks a single notification as read.
   */
  async markNotificationRead(
    notificationId: string,
  ): Promise<{ notificationId: string; isRead: boolean; readAt: string | null }> {
    return fetchApi<{
      notificationId: string;
      isRead: boolean;
      readAt: string | null;
    }>(`/api/admin/notifications/${notificationId}/read`, {
      method: 'PATCH',
    });
  },

  /**
   * 4. Marks all notifications as read, optionally filtered by category.
   */
  async markAllNotificationsRead(
    category?: string,
  ): Promise<{ updatedCount: number }> {
    return fetchApi<{ updatedCount: number }>(
      '/api/admin/notifications/mark-all-read',
      {
        method: 'POST',
        body: JSON.stringify(category ? { category } : {}),
      },
    );
  },

  /**
   * 5. Gets notification category preferences for current admin role.
   */
  async getNotificationPreferences(): Promise<{
    preferences: NotificationPreference[];
  }> {
    return fetchApi<{ preferences: NotificationPreference[] }>(
      '/api/admin/notifications/preferences',
    );
  },

  /**
   * 6. Updates category preferences with role authorization enforcement.
   */
  async updateNotificationPreferences(
    preferences: NotificationPreference[],
  ): Promise<{ preferences: NotificationPreference[] }> {
    return fetchApi<{ preferences: NotificationPreference[] }>(
      '/api/admin/notifications/preferences',
      {
        method: 'PUT',
        body: JSON.stringify({ preferences }),
      },
    );
  },

  /**
   * 7. Fetches public VAPID key for Web Push.
   */
  async getVapidPublicKey(): Promise<VapidPublicKeyResponse> {
    return fetchApi<VapidPublicKeyResponse>(
      '/api/admin/notifications/push/vapid-public-key',
    );
  },

  /**
   * 8. Lists active/registered push devices for current admin.
   */
  async listPushSubscriptions(): Promise<{
    subscriptions: PushSubscriptionItem[];
  }> {
    return fetchApi<{ subscriptions: PushSubscriptionItem[] }>(
      '/api/admin/notifications/push/subscriptions',
    );
  },

  /**
   * 9. Registers or reactivates a Web Push subscription.
   * Enforces Anti-Hijacking (409 Conflict if owned by another admin).
   */
  async registerPushSubscription(
    payload: RegisterPushSubscriptionPayload,
  ): Promise<PushSubscriptionItem> {
    return fetchApi<PushSubscriptionItem>(
      '/api/admin/notifications/push/subscriptions',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  /**
   * 10. Revokes a push subscription.
   */
  async revokePushSubscription(
    id: string,
  ): Promise<{ id: string; status: string; revokedAt: string }> {
    return fetchApi<{ id: string; status: string; revokedAt: string }>(
      `/api/admin/notifications/push/subscriptions/${id}`,
      {
        method: 'DELETE',
      },
    );
  },
};

