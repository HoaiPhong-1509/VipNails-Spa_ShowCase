"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Clock, X, ChevronDown } from "lucide-react";

export function formatTime24To12(time24: string): string {
  if (!time24) return "";
  try {
    const [hStr, mStr] = time24.split(":");
    const h = parseInt(hStr, 10);
    const m = parseInt(mStr, 10);
    if (isNaN(h) || isNaN(m)) return time24;
    const period = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    const padM = m.toString().padStart(2, "0");
    return `${h12}:${padM} ${period}`;
  } catch {
    return time24;
  }
}

export interface TimePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  value: string; // "HH:mm" in 24h
  onChange: (timeStr: string) => void;
  title?: string;
  onSetToNow?: () => void;
}

const DEFAULT_HOURS = [
  { h24: 8, label: "8 AM" },
  { h24: 9, label: "9 AM" },
  { h24: 10, label: "10 AM" },
  { h24: 11, label: "11 AM" },
  { h24: 12, label: "12 PM" },
  { h24: 13, label: "1 PM" },
  { h24: 14, label: "2 PM" },
  { h24: 15, label: "3 PM" },
  { h24: 16, label: "4 PM" },
  { h24: 17, label: "5 PM" },
  { h24: 18, label: "6 PM" },
  { h24: 19, label: "7 PM" },
  { h24: 20, label: "8 PM" },
];

const QUICK_PRESETS = [
  { h24: 9, m: 0, label: "9:00 AM" },
  { h24: 11, m: 0, label: "11:00 AM" },
  { h24: 13, m: 30, label: "1:30 PM" },
  { h24: 15, m: 0, label: "3:00 PM" },
  { h24: 17, m: 30, label: "5:30 PM" },
];

export function TimePickerModal({
  isOpen,
  onClose,
  value,
  onChange,
  title = "Select Time",
  onSetToNow,
}: TimePickerModalProps) {
  const isMounted = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  // Parse initial 24h hour and minute
  const parseVal = React.useCallback((v: string) => {
    try {
      const [hStr, mStr] = (v || "10:00").split(":");
      const h = parseInt(hStr, 10);
      const m = parseInt(mStr, 10);
      return {
        h24: isNaN(h) ? 10 : Math.min(23, Math.max(0, h)),
        m: isNaN(m) ? 0 : Math.min(59, Math.max(0, m)),
      };
    } catch {
      return { h24: 10, m: 0 };
    }
  }, []);

  const [selectedH24, setSelectedH24] = React.useState(() => parseVal(value).h24);
  const [selectedM, setSelectedM] = React.useState(() => parseVal(value).m);

  // Sync internal state when opened with new value
  const [prevVal, setPrevVal] = React.useState({ isOpen, value });
  if (isOpen !== prevVal.isOpen || value !== prevVal.value) {
    setPrevVal({ isOpen, value });
    if (isOpen) {
      const parsed = parseVal(value);
      setSelectedH24(parsed.h24);
      setSelectedM(parsed.m);
    }
  }

  // Keyboard navigation & body scroll lock
  React.useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Ensure current hour is in list even if early morning or late night
  const hoursList = (() => {
    const list = [...DEFAULT_HOURS];
    if (!list.some((h) => h.h24 === selectedH24)) {
      const period = selectedH24 >= 12 ? "PM" : "AM";
      const h12 = selectedH24 % 12 === 0 ? 12 : selectedH24 % 12;
      list.push({ h24: selectedH24, label: `${h12} ${period}` });
      list.sort((a, b) => a.h24 - b.h24);
    }
    return list;
  })();

  // Standard minutes (00, 15, 30, 45) plus current custom minute if needed
  const minutesList = (() => {
    const base = [0, 15, 30, 45];
    if (!base.includes(selectedM)) {
      base.push(selectedM);
      base.sort((a, b) => a - b);
    }
    return base;
  })();

  const currentDisplayTime = (() => {
    const period = selectedH24 >= 12 ? "PM" : "AM";
    const h12 = selectedH24 % 12 === 0 ? 12 : selectedH24 % 12;
    const padM = selectedM.toString().padStart(2, "0");
    return `${h12}:${padM} ${period}`;
  })();

  const handleApply = () => {
    const hh = selectedH24.toString().padStart(2, "0");
    const mm = selectedM.toString().padStart(2, "0");
    onChange(`${hh}:${mm}`);
    onClose();
  };

  const handlePresetClick = (h24: number, m: number) => {
    setSelectedH24(h24);
    setSelectedM(m);
  };

  const handleNowClick = () => {
    if (onSetToNow) {
      onSetToNow();
    } else {
      const now = new Date();
      setSelectedH24(now.getHours());
      setSelectedM(now.getMinutes());
    }
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[100] overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Sheet on mobile, Dialog on desktop */}
      <div className="fixed z-[100] inset-x-0 bottom-0 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 w-full sm:w-[420px] bg-white border border-slate-200/90 rounded-t-2xl sm:rounded-xl p-4 sm:p-5 animate-in slide-in-from-bottom duration-200 sm:zoom-in-95 sm:fade-in max-h-[92vh] overflow-y-auto no-scrollbar shadow-2xl select-none space-y-4">
        {/* Mobile Drag Handle */}
        <div className="flex items-center justify-center pt-0 pb-1 sm:hidden">
          <div className="w-10 h-1 bg-slate-300 rounded-full" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <span className="text-xs font-bold text-slate-900 block">{title}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Close time picker"
          >
            <X size={15} />
          </button>
        </div>

        {/* Selected Time Banner */}
        <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200/80">
          <div>
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
              Selected Slot
            </span>
            <span className="text-lg font-bold text-slate-900 tabular-nums">
              {currentDisplayTime}
            </span>
          </div>

          <button
            type="button"
            onClick={handleNowClick}
            className="px-2.5 py-1 text-xs font-semibold rounded-md bg-white border border-slate-200 hover:border-blue-400 text-blue-600 hover:bg-blue-50/50 transition-colors shadow-2xs flex items-center gap-1 cursor-pointer"
          >
            <Clock className="w-3 h-3" />
            <span>Set to Now</span>
          </button>
        </div>

        {/* 1. Hour Selection (Zero scroll, direct chips) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              1. Choose Hour
            </span>
            <span className="text-[11px] text-slate-400">8 AM – 8 PM</span>
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5">
            {hoursList.map((h) => {
              const isSelected = h.h24 === selectedH24;
              return (
                <button
                  key={h.h24}
                  type="button"
                  onClick={() => setSelectedH24(h.h24)}
                  className={`py-2 px-1.5 rounded-lg text-xs font-semibold border transition-all text-center cursor-pointer tabular-nums flex items-center justify-center ${
                    isSelected
                      ? "bg-blue-600 border-blue-600 text-white shadow-2xs"
                      : "bg-slate-50 border-slate-200/80 text-slate-700 hover:bg-white hover:border-slate-300"
                  }`}
                >
                  {h.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Minute Selection (Zero scroll, 15-min intervals) */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
            2. Choose Minute
          </span>
          <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5">
            {minutesList.map((m) => {
              const isSelected = m === selectedM;
              const isNonStandard = ![0, 15, 30, 45].includes(m);
              const label = `:${m.toString().padStart(2, "0")}`;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSelectedM(m)}
                  className={`py-2 px-1.5 rounded-lg text-xs font-semibold border transition-all text-center cursor-pointer tabular-nums flex items-center justify-center gap-1 ${
                    isSelected
                      ? "bg-blue-600 border-blue-600 text-white shadow-2xs"
                      : "bg-slate-50 border-slate-200/80 text-slate-700 hover:bg-white hover:border-slate-300"
                  }`}
                >
                  <span>{label}</span>
                  {isNonStandard && <span className="text-[9px] opacity-75">(Now)</span>}
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick Presets */}
        <div className="space-y-1.5 pt-1 border-t border-slate-100">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Popular Quick Times
          </span>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PRESETS.map((p) => {
              const isSelected = p.h24 === selectedH24 && p.m === selectedM;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => handlePresetClick(p.h24, p.m)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-blue-100 text-blue-800 border-blue-300 font-semibold"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition-colors cursor-pointer shadow-2xs"
          >
            <span>Apply Time</span>
          </button>
        </div>
      </div>
    </div>
  );

  return isMounted && typeof document !== "undefined"
    ? createPortal(modalContent, document.body)
    : modalContent;
}

export interface TimePickerInputProps {
  label?: string;
  required?: boolean;
  value: string; // "HH:mm"
  onChange: (timeStr: string) => void;
  className?: string;
  placeholder?: string;
  title?: string;
  error?: string;
  onSetToNow?: () => void;
}

export function TimePickerInput({
  label,
  required,
  value,
  onChange,
  className = "",
  placeholder = "Select time",
  title = "Select Appointment Time",
  error,
  onSetToNow,
}: TimePickerInputProps) {
  const [isOpen, setIsOpen] = React.useState(false);

  const displayTime = React.useMemo(() => {
    if (!value) return placeholder;
    return formatTime24To12(value);
  }, [value, placeholder]);

  return (
    <div className="flex flex-col gap-1 w-full">
      {label && (
        <label className="block text-xs font-semibold text-slate-700 select-none">
          {label} {required && <span className="text-rose-500">*</span>}
        </label>
      )}

      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={`w-full flex items-center justify-between px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-200/80 bg-slate-50/50 hover:bg-white focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 font-medium text-slate-900 transition-all cursor-pointer text-left ${className}`}
        aria-label={label || "Choose time"}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <span className="truncate">{displayTime}</span>
        </div>
        <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
      </button>

      {error && <span className="text-xs text-rose-500 font-medium mt-0.5">{error}</span>}

      <TimePickerModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        value={value}
        onChange={onChange}
        title={title}
        onSetToNow={onSetToNow}
      />
    </div>
  );
}

