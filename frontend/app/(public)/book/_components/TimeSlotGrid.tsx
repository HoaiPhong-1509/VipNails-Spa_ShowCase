import React from 'react';
import { parseISO } from 'date-fns';
import { formatInTimeZone, toZonedTime } from 'date-fns-tz';

type TimeSlotGridProps = {
  slots: string[];
  selectedSlotUtc: string | null;
  onSelectSlot: (slot: string) => void;
  timezone?: string;
};

export function TimeSlotGrid({ slots, selectedSlotUtc, onSelectSlot, timezone = 'America/New_York' }: TimeSlotGridProps) {
  // Group slots into Morning (< 12), Afternoon (12-17), Evening (>= 17) in salon timezone
  const grouped = slots.reduce((acc, slot) => {
    const zonedDate = toZonedTime(parseISO(slot), timezone);
    const hour = zonedDate.getHours();
    if (hour < 12) acc.morning.push(slot);
    else if (hour < 17) acc.afternoon.push(slot);
    else acc.evening.push(slot);
    return acc;
  }, { morning: [] as string[], afternoon: [] as string[], evening: [] as string[] });

  const renderGroup = (title: string, groupSlots: string[]) => {
    if (groupSlots.length === 0) return null;
    return (
      <div className="mb-6 last:mb-0 w-full min-w-0">
        <h4 className="text-xs font-bold text-muted uppercase tracking-wider mb-3 flex items-center gap-2">
          <span>{title}</span>
          <span className="flex-1 h-1 rounded-full bg-m3-surface-container"></span>
        </h4>
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2 sm:gap-2.5 w-full">
          {groupSlots.map(slot => {
            const isSelected = selectedSlotUtc === slot;
            return (
              <button
                key={slot}
                type="button"
                onClick={() => onSelectSlot(slot)}
                className={`
                  py-3 px-2 rounded-2xl text-xs sm:text-sm font-semibold transition-all active:scale-[0.98] text-center
                  ${isSelected 
                    ? 'bg-primary text-white font-bold' 
                    : 'bg-m3-surface-container text-foreground hover:bg-m3-surface-container-high'}
                `}
              >
                {formatInTimeZone(parseISO(slot), timezone, 'h:mm a')}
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
        <span className="text-[11px] font-medium text-muted bg-m3-surface-container px-3 py-1 rounded-full flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-primary inline-block"></span>
          Salon time: {timezone.replace('_', ' ')}
        </span>
      </div>
      {renderGroup('Morning', grouped.morning)}
      {renderGroup('Afternoon', grouped.afternoon)}
      {renderGroup('Evening', grouped.evening)}
    </div>
  );
}
