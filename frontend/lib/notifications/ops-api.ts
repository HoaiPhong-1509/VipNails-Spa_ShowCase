import { fetchApi } from '../api-client';
import type {
  ListOpsDeliveriesParams,
  ListOpsEventsParams,
  ListOpsOutboxParams,
  OpsAcknowledgeDeliveryResponse,
  OpsDeliveriesResponse,
  OpsEventsResponse,
  OpsOutboxResponse,
  OpsRetentionResponse,
  OpsSummaryResponse,
  OpsWorkersResponse,
} from './ops-types';

function buildQuery(entries: Record<string, string | number | boolean | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined && value !== '') {
      params.set(key, String(value));
    }
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export const notificationOpsApi = {
  getSummary(): Promise<OpsSummaryResponse> {
    return fetchApi<OpsSummaryResponse>('/api/admin/notifications/ops/summary');
  },

  getWorkers(): Promise<OpsWorkersResponse> {
    return fetchApi<OpsWorkersResponse>('/api/admin/notifications/ops/workers');
  },

  listOutbox(params: ListOpsOutboxParams = {}): Promise<OpsOutboxResponse> {
    const qs = buildQuery({
      cursor: params.cursor,
      limit: params.limit,
      status: params.status,
      expiredLeaseOnly: params.expiredLeaseOnly ? 'true' : undefined,
      retryingOnly: params.retryingOnly ? 'true' : undefined,
      eventType: params.eventType?.trim() || undefined,
      sortOrder: params.sortOrder,
    });
    return fetchApi<OpsOutboxResponse>(`/api/admin/notifications/ops/outbox${qs}`);
  },

  listDeliveries(
    params: ListOpsDeliveriesParams = {},
  ): Promise<OpsDeliveriesResponse> {
    const qs = buildQuery({
      cursor: params.cursor,
      limit: params.limit,
      status: params.status,
      ambiguousOnly: params.ambiguousOnly ? 'true' : undefined,
      unacknowledgedAmbiguousOnly: params.unacknowledgedAmbiguousOnly
        ? 'true'
        : undefined,
      failedType: params.failedType,
      eventType: params.eventType?.trim() || undefined,
      sortOrder: params.sortOrder,
    });
    return fetchApi<OpsDeliveriesResponse>(
      `/api/admin/notifications/ops/deliveries${qs}`,
    );
  },

  listEvents(params: ListOpsEventsParams = {}): Promise<OpsEventsResponse> {
    const qs = buildQuery({
      limit: params.limit,
      workerName: params.workerName,
      severity: params.severity,
    });
    return fetchApi<OpsEventsResponse>(`/api/admin/notifications/ops/events${qs}`);
  },

  getRetention(): Promise<OpsRetentionResponse> {
    return fetchApi<OpsRetentionResponse>(
      '/api/admin/notifications/ops/retention',
    );
  },

  acknowledgeDelivery(
    deliveryId: string,
    reason: string,
  ): Promise<OpsAcknowledgeDeliveryResponse> {
    return fetchApi<OpsAcknowledgeDeliveryResponse>(
      `/api/admin/notifications/ops/deliveries/${encodeURIComponent(deliveryId)}/acknowledge`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      },
    );
  },
};
