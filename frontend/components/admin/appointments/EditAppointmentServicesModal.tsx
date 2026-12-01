"use client";

import * as React from "react";
import { fetchApi } from "../../../lib/api-client";
import {
  X,
  Check,
  Loader2,
  Scissors,
  Clock,
  DollarSign,
  AlertCircle,
} from "lucide-react";

interface ServiceItem {
  id: string;
  name: string;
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
        guests: unknown[];
      }>(`/api/admin/appointments/${appointmentId}/services`, {
        method: "PATCH",
        body: JSON.stringify({ serviceIds: selectedIds }),
      });

      onSuccess({
        serviceNameSnapshot: result.serviceNameSnapshot,
        priceSnapshot: result.totalPrice,
        durationSnapshot: result.totalDuration,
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
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Scissors className="h-4.5 w-4.5" />
            </div>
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
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Error message */}
        {error && (
          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs border border-rose-200 shrink-0">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
            <span>{error}</span>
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
            <div className="py-10 text-center text-xs text-slate-400">
              No active services found in catalog.
            </div>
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
                      <button
                        type="button"
                        key={svc.id}
                        onClick={() => toggleService(svc.id)}
                        className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          isSelected
                            ? "bg-blue-50/70 border-blue-300 text-slate-900 ring-1 ring-blue-500/20"
                            : "bg-white border-slate-200/80 text-slate-700 hover:bg-slate-50 hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div
                            className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                              isSelected
                                ? "bg-blue-600 text-white"
                                : "border border-slate-300 bg-white"
                            }`}
                          >
                            {isSelected && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {svc.name}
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
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Summary Footer */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 text-xs">
            <div className="flex items-center gap-1 text-slate-500">
              <Scissors className="h-3.5 w-3.5 text-slate-400" />
              <span>
                <strong className="text-slate-900 font-semibold">{selectedIds.length}</strong> selected
              </span>
            </div>
            <div className="flex items-center gap-1 text-slate-500">
              <Clock className="h-3.5 w-3.5 text-slate-400" />
              <span>
                <strong className="text-slate-900 font-semibold">{calculatedDuration}</strong> mins
              </span>
            </div>
            <div className="flex items-center gap-1 text-slate-500">
              <DollarSign className="h-3.5 w-3.5 text-slate-400" />
              <span>
                Total: <strong className="text-blue-600 font-bold">${calculatedTotal.toFixed(2)}</strong>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="py-2 px-3.5 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isSubmitting || selectedIds.length === 0}
              className="py-2 px-4 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer shadow-2xs flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Save Services</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
