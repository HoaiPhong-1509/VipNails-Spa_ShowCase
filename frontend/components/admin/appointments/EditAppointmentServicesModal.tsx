"use client";

import * as React from "react";
import { fetchApi } from "../../../lib/api-client";
import { Alert } from "../../ui/Alert";
import { Button } from "../../ui/Button";
import { Checkbox } from "../../ui/Checkbox";
import { EmptyState } from "../../ui/EmptyState";
import {
  X,
  Loader2,
  Scissors,
  Clock,
} from "lucide-react";

interface ServiceItem {
  id: string;
  name: string;
  variantName?: string | null;
  price: string | number;
  durationMinutes: number | null;
  isActive: boolean;
  category?: {
    id: string;
    name: string;
  };
}

interface EditAppointmentServicesModalProps {
  isOpen: boolean;
  onClose: () => void;
  appointmentId: string;
  appointmentCustomerName?: string;
  currentServices?: Array<{ serviceId?: string | null; serviceNameSnapshot: string }>;
  onSuccess: (updated: {
    serviceNameSnapshot: string;
    priceSnapshot: string;
    durationSnapshot: number;
    serviceDuration?: number;
    bufferMinutes?: number;
    guests: unknown[];
  }) => void;
}

export function EditAppointmentServicesModal({
  isOpen,
  onClose,
  appointmentId,
  appointmentCustomerName,
  currentServices = [],
  onSuccess,
}: EditAppointmentServicesModalProps) {
  const [services, setServices] = React.useState<ServiceItem[]>([]);
  const [isLoadingServices, setIsLoadingServices] = React.useState(true);
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Load available active services
  React.useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;

    const loadServices = async () => {
      try {
        const res = await fetchApi<{ data?: ServiceItem[] } | ServiceItem[]>("/api/admin/services");
        if (!isMounted) return;
        const list = Array.isArray(res) ? res : res.data || [];
        const activeOnly = list.filter((s) => s.isActive);
        setServices(activeOnly);

        // Map initial selected ids
        const initialIds: string[] = [];
        if (currentServices && currentServices.length > 0) {
          currentServices.forEach((cs) => {
            if (cs.serviceId) {
              initialIds.push(cs.serviceId);
            } else {
              // Match by name if serviceId is missing
              const matched = activeOnly.find(
                (s) => s.name.toLowerCase() === cs.serviceNameSnapshot.toLowerCase()
              );
              if (matched) initialIds.push(matched.id);
            }
          });
        }
        setSelectedIds(initialIds);
      } catch (err: unknown) {
        if (!isMounted) return;
        setError(err instanceof Error ? err.message : "Failed to load services");
      } finally {
        if (isMounted) setIsLoadingServices(false);
      }
    };

    loadServices();

    return () => {
      isMounted = false;
    };
  }, [isOpen, appointmentId, currentServices]);

  if (!isOpen) return null;

  const toggleService = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectedServices = services.filter((s) => selectedIds.includes(s.id));
  const calculatedTotal = selectedServices.reduce(
    (sum, s) => sum + Number(s.price || 0),
    0
  );
  const calculatedDuration = selectedServices.reduce(
    (sum, s) => sum + (s.durationMinutes || 30),
    0
  );

  // Group services by category
  const categoriesMap = new Map<string, ServiceItem[]>();
  services.forEach((s) => {
    const catName = s.category?.name || "General Services";
    const group = categoriesMap.get(catName) || [];
    group.push(s);
    categoriesMap.set(catName, group);
  });

  const handleSave = async () => {
    if (selectedIds.length === 0) {
      setError("Please select at least one service.");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const result = await fetchApi<{
        serviceNameSnapshot: string;
        totalPrice: string;
        totalDuration: number;
        serviceDuration?: number;
        bufferMinutes?: number;
        guests: unknown[];
      }>(`/api/admin/appointments/${appointmentId}/services`, {
        method: "PATCH",
        body: JSON.stringify({ serviceIds: selectedIds }),
      });

      onSuccess({
        serviceNameSnapshot: result.serviceNameSnapshot,
        priceSnapshot: result.totalPrice,
        durationSnapshot: result.totalDuration,
        serviceDuration: result.serviceDuration ?? result.totalDuration,
        bufferMinutes: result.bufferMinutes ?? 0,
        guests: result.guests,
      });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to update appointment services.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-[100] flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl p-4 sm:p-6 max-w-lg w-full shadow-2xl border border-slate-200/90 space-y-4 animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 shrink-0">
          <div>
            <h3 className="font-bold text-sm sm:text-base text-slate-900">
              Add / Edit Services
            </h3>
            <p className="text-xs text-slate-500">
              {appointmentCustomerName
                ? `For client: ${appointmentCustomerName}`
                : "Update services and calculate total pricing"}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="w-8 px-0 text-slate-400 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Error message */}
        {error && (
          <div className="shrink-0">
            <Alert type="error" message={error} />
          </div>
        )}

        {/* Modal Body: Services List */}
        <div className="flex-1 overflow-y-auto space-y-4 pr-1 min-h-[180px]">
          {isLoadingServices ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-400 text-xs gap-2">
              <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
              <span>Loading services menu...</span>
            </div>
          ) : services.length === 0 ? (
            <EmptyState
              icon={<Scissors className="h-5 w-5" />}
              title="No active services found in catalog."
            />
          ) : (
            Array.from(categoriesMap.entries()).map(([categoryName, items]) => (
              <div key={categoryName} className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                  {categoryName}
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {items.map((svc) => {
                    const isSelected = selectedIds.includes(svc.id);
                    return (
                      <div
                        key={svc.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => toggleService(svc.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            toggleService(svc.id);
                          }
                        }}
                        className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          isSelected
                            ? "bg-blue-50/70 border-blue-300 text-slate-900 ring-1 ring-blue-500/20"
                            : "bg-white border-slate-200/80 text-slate-700 hover:bg-slate-50 hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span className="pointer-events-none shrink-0">
                            <Checkbox
                              checked={isSelected}
                              tabIndex={-1}
                              aria-hidden="true"
                            />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                              <span className="truncate">{svc.name}</span>
                              {svc.variantName && (
                                <span className="text-[10px] font-medium text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded shrink-0">
                                  {svc.variantName}
                                </span>
                              )}
                            </div>
                            {svc.durationMinutes && (
                              <div className="text-[10px] text-slate-400 flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                <span>{svc.durationMinutes} mins</span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="font-bold text-xs text-slate-900 shrink-0 pl-2">
                          ${Number(svc.price).toFixed(2)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Summary Footer */}
        <div className="pt-3 border-t border-slate-100 flex flex-col gap-3 shrink-0">
          <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3.5 py-2.5 border border-slate-200/70 text-xs">
            <div className="flex items-center gap-3.5 flex-wrap text-slate-500">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <Scissors className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <span>
                  <strong className="text-slate-900 font-semibold tabular-nums">
                    {selectedIds.length}
                  </strong>{" "}
                  selected
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <span>
                  <strong className="text-slate-900 font-semibold tabular-nums">
                    {calculatedDuration}
                  </strong>{" "}
                  mins
                </span>
              </span>
            </div>

            <div className="inline-flex items-baseline gap-1.5 whitespace-nowrap shrink-0">
              <span className="text-slate-500 font-medium">Total</span>
              <strong className="text-sm font-bold text-blue-600 tabular-nums">
                ${calculatedTotal.toFixed(2)}
              </strong>
            </div>
          </div>

          <div className="flex items-center gap-2 justify-end">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="accent"
              size="sm"
              isLoading={isSubmitting}
              onClick={handleSave}
              disabled={isSubmitting || selectedIds.length === 0}
            >
              Save Services
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
