import React from 'react';
import { parseISO } from 'date-fns';
import { formatInTimeZone, toZonedTime } from 'date-fns-tz';
import { Clock } from 'lucide-react';

export type TimeSlotItem = {
  time: string;
  available: boolean;
};

type TimeSlotGridProps = {
  slots: Array<string | TimeSlotItem>;
  selectedSlotUtc: string | null;
  onSelectSlot: (slot: string) => void;
  timezone?: string;
};

export function TimeSlotGrid({
  slots,
  selectedSlotUtc,
  onSelectSlot,
  timezone = 'America/New_York',
}: TimeSlotGridProps) {
  const normalizedSlots: TimeSlotItem[] = React.useMemo(() => {
    return slots.map((s) => {
      if (typeof s === 'string') {
        return { time: s, available: true };
      }
      return { time: s.time, available: Boolean(s.available) };
    });
  }, [slots]);

  const grouped = React.useMemo(() => {
    return normalizedSlots.reduce(
      (acc, slotItem) => {
        const zonedDate = toZonedTime(parseISO(slotItem.time), timezone);
        const hour = zonedDate.getHours();
        if (hour < 12) acc.morning.push(slotItem);
        else if (hour < 17) acc.afternoon.push(slotItem);
        else acc.evening.push(slotItem);
        return acc;
      },
      {
        morning: [] as TimeSlotItem[],
        afternoon: [] as TimeSlotItem[],
        evening: [] as TimeSlotItem[],
      },
    );
  }, [normalizedSlots, timezone]);

  const renderGroup = (title: string, groupSlots: TimeSlotItem[]) => {
    if (groupSlots.length === 0) return null;
    return (
      <div className="mb-6 last:mb-0 w-full min-w-0">
        <h4 className="text-xs font-semibold text-[#786C65] uppercase tracking-wider mb-3 flex items-center gap-3">
          <span>{title}</span>
          <span className="flex-1 h-px bg-[#E6DDD2]"></span>
        </h4>
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2 w-full">
          {groupSlots.map((slotItem) => {
            const isSelected = selectedSlotUtc === slotItem.time;
            const isAvailable = slotItem.available;
            const timeLabel = formatInTimeZone(
              parseISO(slotItem.time),
              timezone,
              'h:mm a',
            );

            if (!isAvailable) {
              return (
                <div
                  key={slotItem.time}
                  aria-disabled="true"
                  title="This time slot is fully booked"
                  className="py-2 px-1.5 rounded-lg border border-stone-200/80 bg-stone-100/70 text-stone-400 text-center cursor-not-allowed select-none flex flex-col items-center justify-center min-h-[48px] transition-colors"
                >
                  <span className="text-xs sm:text-sm font-medium tabular-nums line-through opacity-60">
                    {timeLabel}
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                    Full
                  </span>
                </div>
              );
            }

            return (
              <button
                key={slotItem.time}
                type="button"
                onClick={() => onSelectSlot(slotItem.time)}
                className={`py-2 px-1.5 rounded-lg border text-xs sm:text-sm transition-all text-center cursor-pointer tabular-nums flex flex-col items-center justify-center min-h-[48px] ${
                  isSelected
                    ? 'bg-[#261C19] border-[#261C19] text-white font-semibold shadow-xs ring-2 ring-[#261C19]/20'
                    : 'bg-white border-[#E6DDD2] text-[#261C19] font-medium hover:border-[#382A25] hover:bg-stone-50'
                }`}
              >
                <span>{timeLabel}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="w-full min-w-0">
      <div className="flex items-center justify-between mb-4">
        <span className="text-xs font-medium text-[#786C65] inline-flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-[#8C7A70]" />
          <span>Salon time: {timezone.replace('_', ' ')}</span>
        </span>
      </div>
      {renderGroup('Morning', grouped.morning)}
      {renderGroup('Afternoon', grouped.afternoon)}
      {renderGroup('Evening', grouped.evening)}
    </div>
  );
}
