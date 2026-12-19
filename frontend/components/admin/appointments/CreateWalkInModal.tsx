"use client";

import * as React from "react";
import { fetchApi } from "../../../lib/api-client";
import { Alert } from "../../ui/Alert";
import { Button } from "../../ui/Button";
import { Input } from "../../ui/Input";
import {
  X,
  Phone,
  User,
  Users,
  FileText,
} from "lucide-react";

interface CreateWalkInModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (newAppointment: Record<string, unknown>) => void;
}

export function CreateWalkInModal({
  isOpen,
  onClose,
  onSuccess,
}: CreateWalkInModalProps) {
  const [customerName, setCustomerName] = React.useState("");
  const [customerPhone, setCustomerPhone] = React.useState("");
  const [partySize, setPartySize] = React.useState(1);
  const [notes, setNotes] = React.useState("");

  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  if (!isOpen) return null;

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

    setIsSubmitting(true);
    setError(null);

    try {
      const result = await fetchApi<Record<string, unknown>>("/api/admin/appointments/walk-in", {
        method: "POST",
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          partySize: Number(partySize) || 1,
          notes: notes.trim() || undefined,
        }),
      });

      onSuccess(result);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to record walk-in check-in.");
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
        className="bg-white rounded-xl p-4 sm:p-6 max-w-md w-full shadow-2xl border border-slate-200/90 space-y-4 animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
          <h3 className="font-bold text-sm sm:text-base text-slate-900">
            New Walk-in Check-in
          </h3>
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

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                <User className="h-3 w-3 text-slate-400" />
                <span>Customer Name</span>
                <span className="text-rose-500">*</span>
              </label>
              <Input
                type="text"
                required
                placeholder="e.g. Sarah Jenkins"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                <Phone className="h-3 w-3 text-slate-400" />
                <span>Phone Number</span>
                <span className="text-rose-500">*</span>
              </label>
              <Input
                type="tel"
                required
                maxLength={14}
                placeholder="(555) 234-5678"
                value={customerPhone}
                onChange={handlePhoneChange}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                <Users className="h-3 w-3 text-slate-400" />
                <span>Party Size</span>
              </label>
              <Input
                type="number"
                min={1}
                max={10}
                value={partySize}
                onChange={(e) => setPartySize(Math.max(1, parseInt(e.target.value, 10) || 1))}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                <FileText className="h-3 w-3 text-slate-400" />
                <span>Receptionist Notes (Optional)</span>
              </label>
              <Input
                type="text"
                placeholder="e.g. VIP client, preferred technician request"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          {/* Submit Buttons */}
          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0">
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
              type="submit"
              variant="accent"
              size="sm"
              isLoading={isSubmitting}
            >
              Check In Client
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
