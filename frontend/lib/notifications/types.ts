export type NotificationCategory = 'APPOINTMENT' | 'SECURITY' | 'SYSTEM';

export type SubscriptionStatus = 'ACTIVE' | 'REVOKED' | 'EXPIRED';

export interface NotificationItem {
  id: string; // recipientId
  notificationId: string;
  eventType: string;
  category: NotificationCategory;
  title: string;
  body: string;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationAppointmentDetail {
  id: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  status: string;
  source: string;
  partySize: number;
  startAt: string;
  endAt: string;
  checkedInAt: string | null;
  notes: string | null;
  totalDuration: number;
  serviceDuration?: number;
  bufferMinutes?: number;
  totalPrice: string;
  guests: Array<{
    guestIndex: number;
    totalDuration: number;
    serviceDuration?: number;
    bufferMinutes?: number;
    totalPrice: string;
    services: Array<{
      serviceName: string;
      variantName?: string | null;
      categoryName?: string | null;
      price: string;
      duration: number;
    }>;
  }>;
}

export interface NotificationSecurityDetail {
  adminUserId: string | null;
  email: string | null;
  currentRole: string | null;
  isActive: boolean | null;
  failedLoginAttempts: number | null;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  previousRole: string | null;
  newRole: string | null;
  occurredAt: string | null;
}

export interface NotificationSystemDetail {
  runId: string | null;
  reason: string | null;
  occurredAt: string | null;
  details: Record<string, string | number | boolean | null> | null;
}

export interface NotificationDetailResponse extends NotificationItem {
  appointment?: NotificationAppointmentDetail | null;
  security?: NotificationSecurityDetail | null;
  system?: NotificationSystemDetail | null;
}

export interface PaginatedNotificationsResult {
  items: NotificationItem[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface ListNotificationsParams {
  cursor?: string;
  limit?: number;
  category?: NotificationCategory;
  unreadOnly?: boolean;
}

export interface NotificationPreference {
  category: NotificationCategory;
  inAppEnabled: boolean;
  pushEnabled: boolean;
}

export interface PushSubscriptionItem {
  id: string;
  adminUserId: string;
  endpoint: string;
  userAgent?: string | null;
  deviceLabel?: string | null;
  status: SubscriptionStatus;
  lastDeliveredAt?: string | null;
  revokedAt?: string | null;
  expiredAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VapidPublicKeyResponse {
  enabled: boolean;
  publicKey: string | null;
}

export interface RegisterPushSubscriptionPayload {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  deviceLabel?: string;
  userAgent?: string;
}

export interface CategoryFilterOption {
  value: 'ALL' | NotificationCategory;
  label: string;
}

/**
 * Returns category filter options permitted for the given admin role.
 * SYSTEM category filter is strictly hidden for non-SUPER_ADMIN roles (ADMIN, MANAGER).
 */
export function getInboxCategoryFilterOptions(
  role?: string | null,
): CategoryFilterOption[] {
  const options: CategoryFilterOption[] = [
    { value: 'ALL', label: 'All Categories' },
    { value: 'APPOINTMENT', label: 'Appointments' },
    { value: 'SECURITY', label: 'Security Alerts' },
  ];
  if (role === 'SUPER_ADMIN') {
    options.push({ value: 'SYSTEM', label: 'System Alerts' });
  }
  return options;
}

