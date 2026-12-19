import React from 'react';
import { format, addDays, isSameDay, differenceInCalendarDays, parseISO } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { MaterialDatePicker } from '../../../../components/ui/MiniCalendar';
import { Button } from '../../../../components/ui/Button';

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

  const baseDate = React.useMemo(() => {
    return addDays(startDate, weekOffset * 7);
  }, [startDate, weekOffset]);

  const dates = React.useMemo(() => {
    return Array.from({ length: 7 }).map((_, i) => addDays(baseDate, i));
  }, [baseDate]);

  return (
    <div className="w-full max-w-full min-w-0">
      <div className="flex flex-wrap justify-between items-center gap-2 mb-3.5">
        <span className="text-sm font-semibold text-foreground">Choose a date</span>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setWeekOffset((prev) => Math.max(0, prev - 1))}
            disabled={!canGoPrev}
            aria-label="Previous 7 days"
            className="w-8 px-0"
          >
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setWeekOffset((prev) => prev + 1)}
            disabled={!canGoNext}
            aria-label="Next 7 days"
            className="w-8 px-0"
          >
            <ChevronRight className="w-4 h-4" />
          </Button>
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

      {/* Fixed 7 days grid */}
      <div className="w-full grid grid-cols-7 gap-1 sm:gap-2">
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
              aria-pressed={isSelected}
              onClick={() => onSelectDate(dateStr)}
              className={`flex flex-col items-center justify-center py-2.5 sm:py-3 px-0.5 sm:px-1 rounded-lg border transition-colors cursor-pointer ${
                isBeyondMax ? 'opacity-30 pointer-events-none' : ''
              } ${
                isSelected
                  ? 'bg-primary border-primary text-background'
                  : isToday
                  ? 'bg-surface-tint/60 border-book text-foreground hover:border-primary'
                  : 'bg-surface border-default hover:border-primary text-foreground'
              }`}
            >
              <span
                className={`text-[9px] sm:text-[11px] font-semibold uppercase tracking-tight truncate max-w-full ${
                  isSelected ? 'text-book' : isToday ? 'text-accent' : 'text-subtle'
                }`}
              >
                {isToday ? 'Today' : format(date, 'EEE')}
              </span>
              <span
                className={`text-sm sm:text-lg font-bold mt-0.5 leading-tight tabular-nums ${
                  isSelected ? 'text-background' : 'text-foreground'
                }`}
              >
                {format(date, 'd')}
              </span>
              <span
                className={`text-[9px] sm:text-[10px] mt-0.5 uppercase ${
                  isSelected ? 'text-background/80' : 'text-subtle'
                }`}
              >
                {format(date, 'MMM')}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
