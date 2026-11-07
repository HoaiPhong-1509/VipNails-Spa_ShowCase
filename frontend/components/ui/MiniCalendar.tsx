"use client";

import * as React from "react";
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
  isAfter 
} from "date-fns";
import { ChevronLeft, ChevronRight, X, Calendar as CalendarIcon } from "lucide-react";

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
  className = ""
}: MiniCalendarProps) {
  const [currentMonth, setCurrentMonth] = React.useState(() => {
    try {
      return selectedDate ? parseISO(selectedDate) : (minDateStr ? parseISO(minDateStr) : new Date());
    } catch {
      return new Date();
    }
  });

  const minDate = minDateStr ? startOfDay(parseISO(minDateStr)) : new Date(1970, 0, 1);
  const maxDate = maxDateStr ? endOfDay(parseISO(maxDateStr)) : new Date(2099, 11, 31);

  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(currentMonth)),
    end: endOfWeek(endOfMonth(currentMonth)),
  });

  const nextMonth = () => setCurrentMonth(prev => addMonths(prev, 1));
  const prevMonth = () => setCurrentMonth(prev => subMonths(prev, 1));

  const isPrevDisabled = isBefore(endOfMonth(subMonths(currentMonth, 1)), minDate);
  const isNextDisabled = isAfter(startOfMonth(addMonths(currentMonth, 1)), maxDate);

  const today = new Date();

  return (
    <div className={`p-4 bg-white rounded-3xl w-full max-w-[340px] mx-auto select-none ${className}`}>
      {/* Month Navigation */}
      <div className="flex items-center justify-between mb-3 px-1">
        <span className="font-bold text-foreground text-sm sm:text-base">
          {format(currentMonth, "MMMM yyyy")}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={prevMonth}
            disabled={isPrevDisabled}
            aria-label="Previous month"
            className="w-8 h-8 rounded-full bg-m3-surface-container hover:bg-m3-surface-container-high text-muted hover:text-primary flex items-center justify-center text-sm font-bold transition-colors disabled:opacity-20 disabled:pointer-events-none"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            onClick={nextMonth}
            disabled={isNextDisabled}
            aria-label="Next month"
            className="w-8 h-8 rounded-full bg-m3-surface-container hover:bg-m3-surface-container-high text-muted hover:text-primary flex items-center justify-center text-sm font-bold transition-colors disabled:opacity-20 disabled:pointer-events-none"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {/* Day of Week Labels */}
      <div className="grid grid-cols-7 gap-1 mb-2 text-center text-[11px] font-bold text-muted/80 uppercase">
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
          <div key={d} className="py-0.5">{d}</div>
        ))}
      </div>

      {/* Days Grid */}
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {days.map((day, idx) => {
          const dateStr = format(day, 'yyyy-MM-dd');
          const isSelected = dateStr === selectedDate;
          const isToday = isSameDay(day, today);
          const isOutsideMonth = !isSameMonth(day, currentMonth);
          const isDisabled = isBefore(day, minDate) || isAfter(day, maxDate);

          return (
            <button
              key={idx}
              type="button"
              disabled={isDisabled}
              onClick={() => onChange(dateStr)}
              className={`
                w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-xs sm:text-sm font-semibold transition-all mx-auto active:scale-95
                ${isSelected
                  ? 'bg-primary text-white font-bold'
                  : isDisabled
                    ? 'opacity-20 cursor-not-allowed pointer-events-none text-muted'
                    : isOutsideMonth
                      ? 'text-muted/30 hover:bg-transparent'
                      : isToday
                        ? 'ring-2 ring-primary/40 text-primary font-bold hover:bg-m3-surface-container'
                        : 'text-foreground hover:bg-m3-surface-container hover:text-primary'}
              `}
            >
              {format(day, 'd')}
            </button>
          );
        })}
      </div>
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
};

export function MiniCalendarModal({
  isOpen,
  onClose,
  selectedDate,
  onChange,
  minDateStr,
  maxDateStr,
  title = "Select Date"
}: MiniCalendarModalProps) {
  const [currentMonth, setCurrentMonth] = React.useState(() => {
    try {
      return selectedDate ? parseISO(selectedDate) : (minDateStr ? parseISO(minDateStr) : new Date());
    } catch {
      return new Date();
    }
  });

  const [prevOpenState, setPrevOpenState] = React.useState({ isOpen, selectedDate });
  if (isOpen !== prevOpenState.isOpen || selectedDate !== prevOpenState.selectedDate) {
    setPrevOpenState({ isOpen, selectedDate });
    if (isOpen && selectedDate) {
      try {
        setCurrentMonth(parseISO(selectedDate));
      } catch {}
    }
  }

  // Handle ESC key and lock body scroll on mobile
  React.useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    
    // Prevent background scrolling
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const minDate = minDateStr ? startOfDay(parseISO(minDateStr)) : new Date(1970, 0, 1);
  const maxDate = maxDateStr ? endOfDay(parseISO(maxDateStr)) : new Date(2099, 11, 31);

  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(currentMonth)),
    end: endOfWeek(endOfMonth(currentMonth)),
  });

  const nextMonth = () => setCurrentMonth(prev => addMonths(prev, 1));
  const prevMonth = () => setCurrentMonth(prev => subMonths(prev, 1));

  const isPrevDisabled = isBefore(endOfMonth(subMonths(currentMonth, 1)), minDate);
  const isNextDisabled = isAfter(startOfMonth(addMonths(currentMonth, 1)), maxDate);

  const parsedSelected = selectedDate ? parseISO(selectedDate) : null;
  const today = new Date();

  const handleSelectDay = (dateStr: string) => {
    onChange(dateStr);
    onClose();
  };

  const handleTodayClick = () => {
    const todayStr = format(today, 'yyyy-MM-dd');
    if (!isBefore(today, minDate) && !isAfter(today, maxDate)) {
      handleSelectDay(todayStr);
    } else {
      setCurrentMonth(today);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden" role="dialog" aria-modal="true" aria-label={title}>
      {/* Backdrop */}
      <div 
        className="fixed inset-0 bg-black/45 backdrop-blur-xs animate-in fade-in duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Sheet on mobile, Dialog on desktop */}
      <div className="fixed z-50 inset-x-0 bottom-0 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 w-full sm:w-[380px] bg-white rounded-t-[32px] sm:rounded-[28px] p-5 sm:p-6 animate-in slide-in-from-bottom duration-300 sm:zoom-in-95 sm:fade-in max-h-[92vh] overflow-y-auto no-scrollbar shadow-none border-0 select-none">
        {/* Mobile drag handle */}
        <div className="sm:hidden w-12 h-1.5 bg-m3-surface-container-highest rounded-full mx-auto mb-4" />

        {/* Header */}
        <div className="flex items-center justify-between mb-1">
          <span className="text-[11px] font-bold text-muted uppercase tracking-wider">{title}</span>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-m3-surface-container hover:bg-m3-surface-container-high text-muted hover:text-primary flex items-center justify-center transition-colors text-xs font-bold"
            aria-label="Close calendar"
          >
            <X size={14} />
          </button>
        </div>

        {/* Selected Date Headline */}
        <div className="mb-4">
          <div className="text-xl sm:text-2xl font-sans font-bold text-primary tracking-tight">
            {parsedSelected ? format(parsedSelected, 'EEE, MMM d, yyyy') : 'Choose a date'}
          </div>
        </div>

        <div className="h-px bg-m3-surface-container mb-4" />

        {/* Month Navigation */}
        <div className="flex items-center justify-between mb-3 px-1">
          <span className="font-bold text-foreground text-sm sm:text-base">
            {format(currentMonth, 'MMMM yyyy')}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={prevMonth}
              disabled={isPrevDisabled}
              aria-label="Previous month"
              className="w-8 h-8 rounded-full bg-m3-surface-container hover:bg-m3-surface-container-high text-muted hover:text-primary flex items-center justify-center text-sm font-bold transition-colors disabled:opacity-20 disabled:pointer-events-none"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={nextMonth}
              disabled={isNextDisabled}
              aria-label="Next month"
              className="w-8 h-8 rounded-full bg-m3-surface-container hover:bg-m3-surface-container-high text-muted hover:text-primary flex items-center justify-center text-sm font-bold transition-colors disabled:opacity-20 disabled:pointer-events-none"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        {/* Day of Week Labels */}
        <div className="grid grid-cols-7 gap-1 mb-2 text-center text-[11px] font-bold text-muted/80 uppercase">
          {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
            <div key={d} className="py-0.5">{d}</div>
          ))}
        </div>

        {/* Days Grid */}
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5 mb-5">
          {days.map((day, idx) => {
            const dateStr = format(day, 'yyyy-MM-dd');
            const isSelected = dateStr === selectedDate;
            const isToday = isSameDay(day, today);
            const isOutsideMonth = !isSameMonth(day, currentMonth);
            const isDisabled = isBefore(day, minDate) || isAfter(day, maxDate);

            return (
              <button
                key={idx}
                type="button"
                disabled={isDisabled}
                onClick={() => handleSelectDay(dateStr)}
                className={`
                  w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-xs sm:text-sm font-semibold transition-all mx-auto active:scale-95
                  ${isSelected
                    ? 'bg-primary text-white font-bold'
                    : isDisabled
                      ? 'opacity-20 cursor-not-allowed pointer-events-none text-muted'
                      : isOutsideMonth
                        ? 'text-muted/30 hover:bg-transparent'
                        : isToday
                          ? 'ring-2 ring-primary/40 text-primary font-bold hover:bg-m3-surface-container'
                          : 'text-foreground hover:bg-m3-surface-container hover:text-primary'}
                `}
              >
                {format(day, 'd')}
              </button>
            );
          })}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-2 border-t border-m3-surface-container">
          <button
            type="button"
            onClick={handleTodayClick}
            className="text-xs font-bold text-primary hover:underline px-2 py-1 rounded-full transition-colors"
          >
            Today
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full font-bold text-xs sm:text-sm text-muted bg-m3-surface-container hover:bg-m3-surface-container-high transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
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
  title = "Select Date"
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
        className={`flex items-center justify-between gap-2 px-3.5 py-1.5 rounded-full bg-m3-surface-container hover:bg-m3-surface-container-high text-primary font-semibold text-xs sm:text-sm active:scale-[0.98] transition-all cursor-pointer select-none border-0 ${className}`}
        aria-label="Choose date"
      >
        <span>{displayDate}</span>
        <CalendarIcon size={15} className="text-primary/70 shrink-0" />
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
