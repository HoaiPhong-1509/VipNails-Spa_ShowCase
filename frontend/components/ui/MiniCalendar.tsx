"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  format,
  parseISO,
  startOfDay,
  endOfDay,
  eachDayOfInterval,
  startOfWeek,
  startOfMonth,
  endOfWeek,
  endOfMonth,
  addMonths,
  subMonths,
  isSameMonth,
  isSameDay,
  isBefore,
  isAfter,
} from "date-fns";
import { ChevronLeft, ChevronRight, X, Calendar as CalendarIcon } from "lucide-react";

const WEEKDAY_LABELS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function parseInitialMonth(selectedDate?: string, minDateStr?: string): Date {
  try {
    if (selectedDate) return parseISO(selectedDate);
    if (minDateStr) return parseISO(minDateStr);
  } catch {
    // Fallback to current date
  }
  return new Date();
}

type CalendarMonthGridProps = {
  currentMonth: Date;
  selectedDate: string;
  minDate: Date;
  maxDate: Date;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onSelectDay: (dateStr: string) => void;
};

function CalendarMonthGrid({
  currentMonth,
  selectedDate,
  minDate,
  maxDate,
  onPrevMonth,
  onNextMonth,
  onSelectDay,
}: CalendarMonthGridProps) {
  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(currentMonth)),
    end: endOfWeek(endOfMonth(currentMonth)),
  });

  const isPrevDisabled = isBefore(endOfMonth(subMonths(currentMonth, 1)), minDate);
  const isNextDisabled = isAfter(startOfMonth(addMonths(currentMonth, 1)), maxDate);
  const today = new Date();

  return (
    <>
      {/* Month Navigation */}
      <div className="flex items-center justify-between mb-3">
        <span className="font-semibold text-[#261C19] text-sm sm:text-base">
          {format(currentMonth, "MMMM yyyy")}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onPrevMonth}
            disabled={isPrevDisabled}
            aria-label="Previous month"
            className="w-8 h-8 rounded-md bg-white border border-[#E6DDD2] hover:border-[#261C19] text-[#382A25] flex items-center justify-center transition-colors disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
          >
            <ChevronLeft size={15} />
          </button>
          <button
            type="button"
            onClick={onNextMonth}
            disabled={isNextDisabled}
            aria-label="Next month"
            className="w-8 h-8 rounded-md bg-white border border-[#E6DDD2] hover:border-[#261C19] text-[#382A25] flex items-center justify-center transition-colors disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </div>

      {/* Day of Week Labels */}
      <div className="grid grid-cols-7 gap-1 mb-1.5 text-center text-[11px] font-semibold text-[#786C65] uppercase tracking-wider">
        {WEEKDAY_LABELS.map((d) => (
          <div key={d} className="py-1">
            {d}
          </div>
        ))}
      </div>

      {/* Days Grid */}
      <div className="grid grid-cols-7 gap-1">
        {days.map((day, idx) => {
          const dateStr = format(day, "yyyy-MM-dd");
          const isSelected = dateStr === selectedDate;
          const isToday = isSameDay(day, today);
          const isOutsideMonth = !isSameMonth(day, currentMonth);
          const isDisabled = isBefore(day, minDate) || isAfter(day, maxDate);

          return (
            <button
              key={idx}
              type="button"
              disabled={isDisabled}
              onClick={() => onSelectDay(dateStr)}
              className={`w-9 h-9 sm:w-10 sm:h-10 rounded-md flex items-center justify-center text-xs sm:text-sm font-medium transition-colors mx-auto tabular-nums ${
                isSelected
                  ? "bg-[#261C19] text-white font-semibold cursor-pointer"
                  : isDisabled
                  ? "opacity-25 cursor-not-allowed pointer-events-none text-[#8C7A70]"
                  : isOutsideMonth
                  ? "text-[#9A8E86]/45 hover:bg-[#FAF6F0]/60 cursor-pointer"
                  : isToday
                  ? "border border-[#261C19] text-[#261C19] font-semibold hover:bg-[#FAF6F0] cursor-pointer"
                  : "text-[#261C19] hover:bg-[#FAF6F0] cursor-pointer"
              }`}
            >
              {format(day, "d")}
            </button>
          );
        })}
      </div>
    </>
  );
}

export type MiniCalendarProps = {
  selectedDate: string;
  onChange: (date: string) => void;
  minDateStr?: string;
  maxDateStr?: string;
  className?: string;
};

export function MiniCalendar({
  selectedDate,
  onChange,
  minDateStr,
  maxDateStr,
  className = "",
}: MiniCalendarProps) {
  const [currentMonth, setCurrentMonth] = React.useState(() =>
    parseInitialMonth(selectedDate, minDateStr),
  );

  const minDate = minDateStr ? startOfDay(parseISO(minDateStr)) : new Date(1970, 0, 1);
  const maxDate = maxDateStr ? endOfDay(parseISO(maxDateStr)) : new Date(2099, 11, 31);

  return (
    <div
      className={`p-4 bg-white border border-[#E6DDD2] rounded-lg w-full max-w-[340px] mx-auto select-none ${className}`}
    >
      <CalendarMonthGrid
        currentMonth={currentMonth}
        selectedDate={selectedDate}
        minDate={minDate}
        maxDate={maxDate}
        onPrevMonth={() => setCurrentMonth((prev) => subMonths(prev, 1))}
        onNextMonth={() => setCurrentMonth((prev) => addMonths(prev, 1))}
        onSelectDay={onChange}
      />
    </div>
  );
}

export type MiniCalendarModalProps = {
  isOpen: boolean;
  onClose: () => void;
  selectedDate: string;
  onChange: (date: string) => void;
  minDateStr?: string;
  maxDateStr?: string;
  title?: string;
  todayDateStr?: string;
};

export function MiniCalendarModal({
  isOpen,
  onClose,
  selectedDate,
  onChange,
  minDateStr,
  maxDateStr,
  title = "Select Date",
  todayDateStr,
}: MiniCalendarModalProps) {
  const [currentMonth, setCurrentMonth] = React.useState(() =>
    parseInitialMonth(selectedDate, minDateStr),
  );

  const [prevOpenState, setPrevOpenState] = React.useState({ isOpen, selectedDate });
  if (isOpen !== prevOpenState.isOpen || selectedDate !== prevOpenState.selectedDate) {
    setPrevOpenState({ isOpen, selectedDate });
    if (isOpen && selectedDate) {
      try {
        setCurrentMonth(parseISO(selectedDate));
      } catch {}
    }
  }

  const isMounted = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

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

  const minDate = minDateStr ? startOfDay(parseISO(minDateStr)) : new Date(1970, 0, 1);
  const maxDate = maxDateStr ? endOfDay(parseISO(maxDateStr)) : new Date(2099, 11, 31);

  const parsedSelected = selectedDate ? parseISO(selectedDate) : null;
  const today = new Date();

  const handleSelectDay = (dateStr: string) => {
    onChange(dateStr);
    onClose();
  };

  const handleTodayClick = () => {
    const todayStr = todayDateStr || format(today, "yyyy-MM-dd");
    const todayDateObj = todayDateStr ? parseISO(todayDateStr) : today;
    if (!isBefore(todayDateObj, minDate) && !isAfter(todayDateObj, maxDate)) {
      handleSelectDay(todayStr);
    } else {
      setCurrentMonth(todayDateObj);
    }
  };

  const modalContent = (
    <div className="fixed inset-0 z-[100] overflow-hidden" role="dialog" aria-modal="true" aria-label={title}>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-xs animate-in fade-in duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Sheet on mobile, Dialog on desktop */}
      <div className="fixed z-[100] inset-x-0 bottom-0 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 w-full sm:w-[360px] bg-white border border-[#E6DDD2] rounded-t-xl sm:rounded-lg p-5 animate-in slide-in-from-bottom duration-200 sm:zoom-in-95 sm:fade-in max-h-[92vh] overflow-y-auto no-scrollbar shadow-xl select-none">
        {/* Mobile Drag Handle */}
        <div className="flex items-center justify-center pt-0 pb-3 sm:hidden">
          <div className="w-10 h-1 bg-[#E6DDD2] rounded-full" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3.5 mb-4 border-b border-[#EFEAE2]">
          <div>
            <span className="text-[11px] font-semibold text-[#B45309] uppercase tracking-wider block">
              {title}
            </span>
            <div className="text-lg sm:text-xl font-sans font-bold text-[#261C19] tracking-tight mt-0.5">
              {parsedSelected ? format(parsedSelected, "EEE, MMM d, yyyy") : "Choose a date"}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-md bg-white border border-[#E6DDD2] hover:border-[#261C19] text-[#786C65] hover:text-[#261C19] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            aria-label="Close calendar"
          >
            <X size={15} />
          </button>
        </div>

        {/* Calendar Grid */}
        <div className="mb-4">
          <CalendarMonthGrid
            currentMonth={currentMonth}
            selectedDate={selectedDate}
            minDate={minDate}
            maxDate={maxDate}
            onPrevMonth={() => setCurrentMonth((prev) => subMonths(prev, 1))}
            onNextMonth={() => setCurrentMonth((prev) => addMonths(prev, 1))}
            onSelectDay={handleSelectDay}
          />
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-3.5 border-t border-[#EFEAE2]">
          <button
            type="button"
            onClick={handleTodayClick}
            className="px-3 py-1.5 rounded-md border border-[#E6DDD2] bg-white hover:border-[#261C19] text-xs font-semibold text-[#261C19] transition-colors cursor-pointer"
          >
            Today
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-md border border-[#E6DDD2] bg-[#FAF6F0] hover:border-[#261C19] text-xs font-semibold text-[#382A25] transition-colors cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );

  return isMounted && typeof document !== "undefined"
    ? createPortal(modalContent, document.body)
    : modalContent;
}

export type MaterialDatePickerProps = {
  value: string;
  onChange: (date: string) => void;
  minDateStr?: string;
  maxDateStr?: string;
  className?: string;
  placeholder?: string;
  displayFormat?: string;
  title?: string;
};

export function MaterialDatePicker({
  value,
  onChange,
  minDateStr,
  maxDateStr,
  className = "",
  placeholder = "Select date",
  displayFormat = "MM/dd/yyyy",
  title = "Select Date",
}: MaterialDatePickerProps) {
  const [isOpen, setIsOpen] = React.useState(false);

  const displayDate = React.useMemo(() => {
    if (!value) return placeholder;
    try {
      return format(parseISO(value), displayFormat);
    } catch {
      return value;
    }
  }, [value, placeholder, displayFormat]);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={`flex items-center justify-between gap-2 px-3 py-1.5 h-8 rounded-md bg-white border border-[#E6DDD2] hover:border-[#261C19] text-[#261C19] font-medium text-xs transition-colors cursor-pointer select-none ${className}`}
        aria-label="Choose date"
      >
        <span>{displayDate}</span>
        <CalendarIcon size={14} className="text-[#786C65] shrink-0" />
      </button>

      <MiniCalendarModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        selectedDate={value}
        onChange={onChange}
        minDateStr={minDateStr}
        maxDateStr={maxDateStr}
        title={title}
      />
    </>
  );
}
