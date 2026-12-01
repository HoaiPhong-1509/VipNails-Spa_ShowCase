"use client";

import * as React from "react";
import { AlertTriangle } from "lucide-react";
import { ConfirmModal } from "../../ui/ConfirmModal";
import { Alert } from "../../ui/Alert";
import { notificationOpsApi } from "../../../lib/notifications/ops-api";
import {
  ACK_REASON_MAX_LENGTH,
  ACK_REASON_MIN_LENGTH,
  classifyOpsError,
  formatMaskedDeliveryTarget,
  formatOpsTimestamp,
  validateAcknowledgeReason,
} from "../../../lib/notifications/ops-state";
import type {
  OpsAcknowledgeDeliveryResponse,
  OpsDeliveryItem,
} from "../../../lib/notifications/ops-types";

export interface AcknowledgeAmbiguousModalProps {
  delivery: OpsDeliveryItem | null;
  onClose: () => void;
  onAcknowledged: (result: OpsAcknowledgeDeliveryResponse) => void | Promise<void>;
  onConflict?: () => void | Promise<void>;
  onUnauthorized?: () => void;
}

export function AcknowledgeAmbiguousModal({
  delivery,
  onClose,
  onAcknowledged,
  onConflict,
  onUnauthorized,
}: AcknowledgeAmbiguousModalProps) {
  if (!delivery) {
    return null;
  }

  return (
    <AcknowledgeAmbiguousModalInner
      key={delivery.id}
      delivery={delivery}
      onClose={onClose}
      onAcknowledged={onAcknowledged}
      onConflict={onConflict}
      onUnauthorized={onUnauthorized}
    />
  );
}

interface AcknowledgeAmbiguousModalInnerProps
  extends Omit<AcknowledgeAmbiguousModalProps, "delivery"> {
  delivery: OpsDeliveryItem;
}

function AcknowledgeAmbiguousModalInner({
  delivery,
  onClose,
  onAcknowledged,
  onConflict,
  onUnauthorized,
}: AcknowledgeAmbiguousModalInnerProps) {
  const [reason, setReason] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [touched, setTouched] = React.useState(false);

  const validation = validateAcknowledgeReason(reason);

  const handleConfirm = async () => {
    if (submitting) return;
    setTouched(true);
    if (!validation.valid) {
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const result = await notificationOpsApi.acknowledgeDelivery(
        delivery.id,
        validation.trimmed,
      );
      await onAcknowledged(result);
    } catch (err: unknown) {
      const classified = classifyOpsError(err);
      if (classified.kind === "unauthorized") {
        onUnauthorized?.();
        return;
      }
      if (classified.kind === "conflict") {
        setErrorMsg(
          "Conflict (409): This ambiguous delivery was already acknowledged or is no longer eligible. The view has been refreshed.",
        );
        await onConflict?.();
        return;
      }
      setErrorMsg(classified.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ConfirmModal
      isOpen={Boolean(delivery)}
      title="Acknowledge Ambiguous Web Push Delivery"
      variant="primary"
      confirmText={submitting ? "Recording..." : "Confirm Acknowledgement"}
      cancelText="Cancel"
      isLoading={submitting}
      confirmDisabled={!validation.valid || submitting}
      onConfirm={handleConfirm}
      onCancel={() => {
        if (!submitting) {
          onClose();
        }
      }}
      message={
        delivery ? (
          <div className="space-y-3.5 text-left">
            <div className="rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-950 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 stroke-[1.8]" />
              <div className="space-y-1">
                <p className="font-semibold text-amber-950">
                  Duplicate Delivery Warning
                </p>
                <p className="leading-relaxed">
                  The push provider may have already received or delivered this notification before the timeout or interruption occurred.
                </p>
                <p className="font-semibold text-amber-900">
                  Acknowledging records manual operator review and does NOT resend the notification.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">
                  {delivery.eventType}
                </span>
                <span className="text-[11px] font-medium text-slate-500">
                  Role: {delivery.recipientRole || "Unknown"}
                </span>
              </div>
              <div className="text-slate-600">
                Target: <span className="font-mono text-[11px] text-slate-800">{formatMaskedDeliveryTarget(delivery)}</span>
                {delivery.deviceLabel ? ` (${delivery.deviceLabel})` : ""}
              </div>
              <div className="text-slate-600">
                Last Attempt: {formatOpsTimestamp(delivery.lastAttemptAt)} • Attempts: {delivery.attemptCount}/{delivery.maxAttempts}
              </div>
              {(delivery.errorCategory || delivery.sanitizedError) && (
                <div className="text-slate-700 pt-1 border-t border-slate-200/80">
                  <span className="font-semibold">{delivery.errorCategory || "AMBIGUOUS"}:</span>{" "}
                  <span>{delivery.sanitizedError || "Ambiguous provider outcome"}</span>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="ack-ambiguous-reason"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Operator Review Reason <span className="text-rose-600">*</span>
                </label>
                <span
                  className={`text-[11px] font-medium ${
                    validation.length > ACK_REASON_MAX_LENGTH
                      ? "text-rose-600"
                      : "text-slate-400"
                  }`}
                >
                  {validation.length}/{ACK_REASON_MAX_LENGTH}
                </span>
              </div>
              <textarea
                id="ack-ambiguous-reason"
                rows={3}
                value={reason}
                disabled={submitting}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (!touched) setTouched(true);
                }}
                onBlur={() => setTouched(true)}
                placeholder="Describe verification steps or why this delivery is safe to mark reviewed (5-300 characters)..."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 disabled:bg-slate-50 disabled:text-slate-500"
              />
              {touched && validation.error ? (
                <p className="text-[11px] font-medium text-rose-600">
                  {validation.error}
                </p>
              ) : (
                <p className="text-[11px] text-slate-500">
                  Required ({ACK_REASON_MIN_LENGTH}-{ACK_REASON_MAX_LENGTH} characters after trimming whitespace).
                </p>
              )}
            </div>

            {errorMsg && (
              <Alert
                type="error"
                title="Acknowledgement Not Recorded"
                message={errorMsg}
              />
            )}
          </div>
        ) : null
      }
    />
  );
}
