"use client";

import * as React from "react";
import { fetchApi } from "../../../lib/api-client";
import {
  X,
  Calendar,
  Clock,
  User,
  Phone,
  Mail,
  Users,
  Scissors,
  Tag,
  Radio,
  ChevronDown,
} from "lucide-react";
import { parseISO, format } from "date-fns";
import { fromZonedTime, toZonedTime, formatInTimeZone } from "date-fns-tz";
import { useSalonTimezone } from "../SalonTimezoneContext";
import { Alert } from "../../ui/Alert";
import { Button } from "../../ui/Button";
import { Checkbox } from "../../ui/Checkbox";
import { EmptyState } from "../../ui/EmptyState";
import { Input } from "../../ui/Input";
import { SearchField } from "../../ui/SearchField";
import { Select } from "../../ui/Select";
import { Textarea } from "../../ui/Textarea";
import { MiniCalendarModal } from "../../ui/MiniCalendar";
import { TimePickerInput } from "../../ui/TimePicker";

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

interface CreateAppointmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialDate?: string;
  initialTime?: string;
  onSuccess: () => void;
}

export function CreateAppointmentModal({
  isOpen,
  onClose,
  initialDate,
  initialTime,
  onSuccess,
}: CreateAppointmentModalProps) {
  const { timezone, todayStr } = useSalonTimezone();

  // Customer state
  const [customerName, setCustomerName] = React.useState("");
  const [customerPhone, setCustomerPhone] = React.useState("");
  const [customerEmail, setCustomerEmail] = React.useState("");
  const [partySize, setPartySize] = React.useState(1);

  // Schedule state
  const [date, setDate] = React.useState(() => initialDate || todayStr);
  const [isDatePickerOpen, setIsDatePickerOpen] = React.useState(false);
  const [time, setTime] = React.useState(() => {
    if (initialTime) return initialTime;
    const nowZoned = toZonedTime(new Date(), timezone);
    const pad = (n: number) => n.toString().padStart(2, "0");
    return `${pad(nowZoned.getHours())}:${pad(nowZoned.getMinutes())}`;
  });
  const [source, setSource] = React.useState<"ONLINE" | "WALK_IN">("ONLINE");
  const [status, setStatus] = React.useState<"CONFIRMED" | "PENDING" | "CHECKED_IN">("CONFIRMED");

  // Services state
  const [services, setServices] = React.useState<ServiceItem[]>([]);
  const [isLoadingServices, setIsLoadingServices] = React.useState(true);
  const [selectedServiceIds, setSelectedServiceIds] = React.useState<string[]>([]);
  const [serviceSearch, setServiceSearch] = React.useState("");

  const [notes, setNotes] = React.useState("");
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
        setServices(list.filter((s) => s.isActive));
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
  }, [isOpen]);

  // Allow closing with Escape key when not submitting or picking a date
  React.useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting && !isDatePickerOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, isDatePickerOpen, onClose]);

  if (!isOpen) return null;

  const toggleService = (id: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, "");
    let formatted = val;
    if (val.length > 6) {
      formatted = `(${val.slice(0, 3)}) ${val.slice(3, 6)}-${val.slice(6, 10)}`;
    } else if (val.length > 3) {
      formatted = `(${val.slice(0, 3)}) ${val.slice(3)}`;
    }
    setCustomerPhone(formatted);
    if (error) setError(null);
  };

  const handleSetToNow = () => {
    const nowZoned = toZonedTime(new Date(), timezone);
    const pad = (n: number) => n.toString().padStart(2, "0");
    setDate(formatInTimeZone(new Date(), timezone, "yyyy-MM-dd"));
    setTime(`${pad(nowZoned.getHours())}:${pad(nowZoned.getMinutes())}`);
  };

  const selectedServices = services.filter((s) => selectedServiceIds.includes(s.id));
  const calculatedTotal = selectedServices.reduce(
    (sum, s) => sum + Number(s.price || 0),
    0
  );
  const calculatedDuration = selectedServices.reduce(
    (sum, s) => sum + (Number(s.durationMinutes) || 0),
    0
  );

  // Filter & group services
  const filteredServices = services.filter((s) =>
    s.name.toLowerCase().includes(serviceSearch.toLowerCase()) ||
    s.variantName?.toLowerCase().includes(serviceSearch.toLowerCase()) ||
    s.category?.name.toLowerCase().includes(serviceSearch.toLowerCase())
  );

  const categoriesMap = new Map<string, ServiceItem[]>();
  filteredServices.forEach((s) => {
    const catName = s.category?.name || "General Services";
    const group = categoriesMap.get(catName) || [];
    group.push(s);
    categoriesMap.set(catName, group);
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) {
      setError("Please enter customer name.");
      return;
    }
    const rawDigits = customerPhone.replace(/\D/g, "");
    if (rawDigits.length < 10) {
      setError("Please enter a valid phone number (at least 10 digits).");
      return;
    }
    if (!date) {
      setError("Please select an appointment date.");
      return;
    }
    if (!time) {
      setError("Please select an appointment time.");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      // Convert salon local date+time string into ISO timestamp
      const localDateTimeStr = `${date}T${time}:00`;
      const startAtDate = fromZonedTime(localDateTimeStr, timezone);
      const startAt = startAtDate.toISOString();

      await fetchApi("/api/admin/appointments", {
        method: "POST",
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          customerEmail: customerEmail.trim() || undefined,
          partySize: Number(partySize) || 1,
          serviceIds: selectedServiceIds,
          startAt,
          status,
          source,
          notes: notes.trim() || undefined,
        }),
      });

      onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to create appointment. Please check inputs and try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-appointment-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div className="bg-white rounded-xl shadow-xl border border-slate-200/80 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 shrink-0">
          <h2
            id="create-appointment-modal-title"
            className="text-base font-bold text-slate-900"
          >
            New Appointment
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            disabled={isSubmitting}
            className="w-8 px-0 text-slate-400 hover:text-slate-600"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <Alert type="error" message={error} />
          )}

          {/* Section 1: Customer Details */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
              <User className="h-3.5 w-3.5 text-blue-600" />
              Customer Information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Customer Name <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none z-10" />
                  <Input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Jane Smith"
                    className="pl-9 pr-3 text-xs sm:text-sm font-medium"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Phone Number <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none z-10" />
                  <Input
                    type="tel"
                    required
                    maxLength={14}
                    value={customerPhone}
                    onChange={handlePhoneChange}
                    placeholder="(555) 234-5678"
                    className="pl-9 pr-3 text-xs sm:text-sm font-medium"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email Address <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none z-10" />
                  <Input
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="e.g. jane@example.com"
                    className="pl-9 pr-3 text-xs sm:text-sm font-medium"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Party Size
                </label>
                <div className="relative">
                  <Users className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none z-10" />
                  <Input
                    type="number"
                    min={1}
                    max={10}
                    value={partySize}
                    onChange={(e) => setPartySize(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="pl-9 pr-3 text-xs sm:text-sm font-medium"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Date, Time & Status */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-blue-600" />
                Schedule & Booking Details
              </h3>
              <button
                type="button"
                onClick={handleSetToNow}
                className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
              >
                Set to Now (Current Time)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Date <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setIsDatePickerOpen(true)}
                  className="w-full flex items-center justify-between px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-200/80 bg-slate-50/50 hover:bg-white focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 font-medium text-slate-900 transition-all cursor-pointer text-left"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">
                      {date
                        ? (() => {
                            try {
                              return format(parseISO(date), "EEE, MMM d, yyyy");
                            } catch {
                              return date;
                            }
                          })()
                        : "Select date"}
                    </span>
                  </div>
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                </button>
                <MiniCalendarModal
                  isOpen={isDatePickerOpen}
                  onClose={() => setIsDatePickerOpen(false)}
                  selectedDate={date}
                  onChange={(newDate) => setDate(newDate)}
                  todayDateStr={todayStr}
                  title="Select Appointment Date"
                />
              </div>

              <div>
                <TimePickerInput
                  label="Time"
                  required
                  value={time}
                  onChange={(val) => setTime(val)}
                  onSetToNow={handleSetToNow}
                  title="Select Appointment Time"
                />
              </div>

              <div>
                <Select
                  label="Source Channel"
                  value={source}
                  onValueChange={(val) => setSource(val as "ONLINE" | "WALK_IN")}
                  icon={Radio}
                  options={[
                    { value: "ONLINE", label: "Online / Phone Booking" },
                    { value: "WALK_IN", label: "Walk-in" },
                  ]}
                  className="rounded-lg border-slate-200/80 bg-slate-50/50 hover:bg-white text-xs sm:text-sm font-medium text-slate-900"
                />
              </div>

              <div>
                <Select
                  label="Initial Status"
                  value={status}
                  onValueChange={(val) => setStatus(val as "CONFIRMED" | "PENDING" | "CHECKED_IN")}
                  icon={Tag}
                  options={[
                    { value: "CONFIRMED", label: "Confirmed" },
                    { value: "PENDING", label: "Pending" },
                    { value: "CHECKED_IN", label: "Checked In" },
                  ]}
                  className="rounded-lg border-slate-200/80 bg-slate-50/50 hover:bg-white text-xs sm:text-sm font-medium text-slate-900"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Select Services */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Scissors className="h-3.5 w-3.5 text-blue-600" />
                Select Services ({selectedServiceIds.length})
              </h3>
              <SearchField
                wrapperClassName="w-full sm:w-48"
                aria-label="Search services"
                placeholder="Search services..."
                value={serviceSearch}
                onValueChange={setServiceSearch}
                className="text-xs"
              />
            </div>

            {isLoadingServices ? (
              <div className="p-8 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                <Clock className="h-4 w-4 animate-pulse text-blue-600" />
                Loading salon services...
              </div>
            ) : services.length === 0 ? (
              <EmptyState
                icon={<Scissors className="h-5 w-5" />}
                title="No active services configured in salon settings."
              />
            ) : (
              <div className="max-h-56 overflow-y-auto space-y-3 p-1 rounded-lg border border-slate-100 bg-slate-50/30">
                {Array.from(categoriesMap.entries()).map(([catName, items]) => (
                  <div key={catName} className="space-y-1.5">
                    <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-2 pt-1">
                      {catName}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 px-1">
                      {items.map((svc) => {
                        const isSelected = selectedServiceIds.includes(svc.id);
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
                            className={`w-full text-left p-2.5 rounded-lg border transition-all flex items-center justify-between cursor-pointer ${
                              isSelected
                                ? "bg-blue-50/80 border-blue-400 text-blue-900 shadow-2xs"
                                : "bg-white border-slate-200/80 hover:border-slate-300 text-slate-700"
                            }`}
                          >
                            <div className="min-w-0 pr-2">
                              <div className="text-xs font-semibold flex items-center gap-1.5 flex-wrap">
                                <span className="truncate">{svc.name}</span>
                                {svc.variantName && (
                                  <span className="text-[10px] font-medium text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded shrink-0">
                                    {svc.variantName}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {svc.durationMinutes && svc.durationMinutes > 0
                                  ? `${svc.durationMinutes} mins • $${Number(svc.price).toFixed(2)}`
                                  : `$${Number(svc.price).toFixed(2)}`}
                              </div>
                            </div>
                            <span className="pointer-events-none shrink-0">
                              <Checkbox
                                checked={isSelected}
                                tabIndex={-1}
                                aria-hidden="true"
                              />
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Section 4: Notes */}
          <div className="space-y-1.5 pt-2 border-t border-slate-100">
            <label className="block text-xs font-semibold text-slate-700">
              Receptionist Notes <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add any special requests, preferred nail technician, or notes..."
            />
          </div>
        </form>

        {/* Footer */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-5 py-3.5 border-t border-slate-100 bg-slate-50/50 shrink-0">
          <div className="text-xs text-slate-500">
            {selectedServiceIds.length > 0 ? (
              <span className="font-semibold text-slate-800">
                {selectedServiceIds.length} service(s)
                {calculatedDuration > 0 && ` • ${calculatedDuration} mins`}
                {` • $${calculatedTotal.toFixed(2)}`}
              </span>
            ) : (
              <span className="text-slate-400">No services selected (can be added later)</span>
            )}
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onClose}
              disabled={isSubmitting}
              className="flex-1 sm:flex-initial"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="accent"
              size="sm"
              isLoading={isSubmitting}
              onClick={handleSubmit}
              disabled={isSubmitting}
              className="flex-1 sm:flex-initial"
            >
              {isSubmitting ? "Saving..." : "Create Appointment"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
