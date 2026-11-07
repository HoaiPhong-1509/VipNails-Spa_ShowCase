import React from 'react';
import { format, addDays, isSameDay, differenceInCalendarDays, parseISO } from 'date-fns';
import { MaterialDatePicker } from '../../../../components/ui/MiniCalendar';

type DatePickerProps = {
  startDate: Date;
  selectedDateStr: string;
  onSelectDate: (dateStr: string) => void;
  maxAdvanceDays?: number;
};

export function DatePicker({ startDate, selectedDateStr, onSelectDate, maxAdvanceDays = 30 }: DatePickerProps) {
  const [weekOffset, setWeekOffset] = React.useState(0);

  const [prevSelected, setPrevSelected] = React.useState({ selectedDateStr, startDate });
  if (selectedDateStr !== prevSelected.selectedDateStr || startDate !== prevSelected.startDate) {
    setPrevSelected({ selectedDateStr, startDate });
    try {
      if (selectedDateStr) {
        const selectedDate = parseISO(selectedDateStr);
        const diff = differenceInCalendarDays(selectedDate, startDate);
        if (diff >= 0) {
          setWeekOffset(Math.floor(diff / 7));
        }
      }
    } catch {}
  }

  const maxWeekOffset = Math.floor(maxAdvanceDays / 7);
  const canGoPrev = weekOffset > 0;
  const canGoNext = weekOffset < maxWeekOffset;

  // Base date of the current 7-day window
  const baseDate = React.useMemo(() => {
    return addDays(startDate, weekOffset * 7);
  }, [startDate, weekOffset]);

  // Fixed 7 days
  const dates = React.useMemo(() => {
    return Array.from({ length: 7 }).map((_, i) => addDays(baseDate, i));
  }, [baseDate]);

  return (
    <div className="w-full max-w-full min-w-0 mb-8">
      <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
        <label className="text-xs font-bold text-muted uppercase tracking-wider">Choose a Date</label>
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Quick week navigation buttons */}
          <button
            type="button"
            onClick={() => setWeekOffset(prev => Math.max(0, prev - 1))}
            disabled={!canGoPrev}
            aria-label="Previous 7 days"
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-m3-surface-container hover:bg-m3-surface-container-high text-muted hover:text-primary disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center text-sm font-bold transition-colors"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => setWeekOffset(prev => prev + 1)}
            disabled={!canGoNext}
            aria-label="Next 7 days"
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-m3-surface-container hover:bg-m3-surface-container-high text-muted hover:text-primary disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center text-sm font-bold transition-colors"
          >
            ›
          </button>
          <MaterialDatePicker
            value={selectedDateStr}
            onChange={onSelectDate}
            minDateStr={format(startDate, 'yyyy-MM-dd')}
            maxDateStr={format(addDays(startDate, maxAdvanceDays), 'yyyy-MM-dd')}
            displayFormat="MM/dd/yyyy"
            title="Choose a Date"
          />
        </div>
      </div>
      
      {/* Fixed 7 days grid - No horizontal scroll */}
      <div className="w-full grid grid-cols-7 gap-1 sm:gap-2 md:gap-2.5">
        {dates.map((date) => {
          const dateStr = format(date, 'yyyy-MM-dd');
          const isSelected = selectedDateStr === dateStr;
          const isToday = isSameDay(date, startDate);
          const isBeyondMax = date > addDays(startDate, maxAdvanceDays);
          
          return (
            <button
              key={dateStr}
              type="button"
              disabled={isBeyondMax}
              onClick={() => onSelectDate(dateStr)}
              className={`
                flex flex-col items-center justify-center py-2 sm:py-3 px-0.5 sm:px-1 rounded-xl sm:rounded-2xl transition-all active:scale-[0.97]
                ${isBeyondMax ? 'opacity-30 pointer-events-none' : ''}
                ${isSelected 
                  ? 'bg-primary text-white font-bold' 
                  : 'bg-m3-surface-container hover:bg-m3-surface-container-high text-foreground'}
              `}
            >
              <span className={`text-[9px] sm:text-[11px] font-semibold uppercase tracking-tight truncate max-w-full ${isSelected ? 'text-white/80' : 'text-muted'}`}>
                {isToday ? 'Today' : format(date, 'EEE')}
              </span>
              <span className={`text-sm sm:text-lg md:text-xl font-bold mt-0.5 leading-tight ${isSelected ? 'text-white' : 'text-foreground'}`}>
                {format(date, 'd')}
              </span>
              <span className={`text-[8px] sm:text-[10px] mt-0.5 uppercase ${isSelected ? 'text-white/80' : 'text-muted'}`}>
                {format(date, 'MMM')}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
